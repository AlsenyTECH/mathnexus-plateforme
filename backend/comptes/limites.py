"""Lot 41a : limites de connexion (OWASP ASVS 2.2.1), les mêmes pour l'application et pour l'admin Django.

- **Par compte** : 5 essais par minute, d'où qu'ils viennent. C'est ce qui protège un mot de passe.
- **Par adresse** : 60 essais par minute. Une classe entière sort par la même adresse (le Wi-Fi de l'école) : la
  limite est large, elle ne sert qu'à freiner quelqu'un qui essaie beaucoup de numéros.
- **Pause** : après 10 échecs sur un compte, 15 minutes sans aucun essai, même avec le bon mot de passe (sinon la
  réponse dirait qu'on l'a trouvé). Une connexion réussie ou un nouveau mot de passe provisoire remet à zéro.

Un numéro sans compte suit exactement les mêmes règles : la réponse ne dit jamais s'il est inscrit.

Les compteurs vivent dans le cache (Redis en production), partagé par les trois workers gunicorn. `incr` y est une
seule opération : deux essais envoyés en même temps comptent bien pour deux (la limite de DRF lit puis réécrit une
liste, et pourrait en laisser passer quelques-uns de plus).
"""
import math
import time

from django.conf import settings
from django.core.cache import cache
from django.core.exceptions import ValidationError

from .adresse import adresse_client
from .models import JournalAudit, Utilisateur
from .telephone import normaliser_telephone

MINUTE = 60


class TropDEssais(Exception):
    def __init__(self, secondes):
        self.secondes = max(1, math.ceil(secondes))
        minutes = math.ceil(self.secondes / 60)
        super().__init__(f"Trop d’essais. Réessaie dans {minutes} minute{'s' if minutes > 1 else ''}.")


def _compter(cle, duree):
    """Ajoute 1 au compteur et renvoie sa valeur. Il s'efface `duree` secondes après le premier essai."""
    cache.add(cle, 0, duree)
    try:
        return cache.incr(cle)
    except ValueError:            # le compteur a expiré entre les deux lignes : c'est le premier d'une nouvelle période
        cache.set(cle, 1, duree)
        return 1


class Essai:
    """Un essai de connexion : `verifier()` avant de regarder le mot de passe, puis `echec()` ou `reussite()`."""

    def __init__(self, request, saisie):
        self.request = request
        try:
            telephone = normaliser_telephone(str(saisie))
        except ValidationError:
            telephone = None      # ne peut être le numéro d'aucun compte : seule la limite par adresse compte
        self.compte = Utilisateur.objects.filter(telephone=telephone).first() if telephone else None
        self.cle = _cle(self.compte.pk if self.compte else telephone) if telephone else None

    def verifier(self):
        if _compter(f"connexion:adresse:{adresse_client(self.request)}", MINUTE) > settings.CONNEXION_PAR_ADRESSE:
            raise TropDEssais(MINUTE)
        if not self.cle:
            return
        fin = cache.get(f"{self.cle}:pause")
        if fin:
            raise TropDEssais(fin - time.time())
        if _compter(f"{self.cle}:minute", MINUTE) > settings.CONNEXION_PAR_COMPTE:
            raise TropDEssais(MINUTE)

    def echec(self):
        if not self.cle or _compter(f"{self.cle}:echecs", 3600) < settings.CONNEXION_ECHECS_MAX:
            return
        cache.set(f"{self.cle}:pause", time.time() + settings.CONNEXION_PAUSE, settings.CONNEXION_PAUSE)
        cache.delete(f"{self.cle}:echecs")
        if self.compte:
            JournalAudit.noter(self.request, "connexion_en_pause", self.compte.pk)

    def reussite(self):
        cache.delete(f"{self.cle}:echecs")


def _cle(identite):
    return f"connexion:compte:{identite}"


def liberer(compte):
    """L'admin vient de donner un nouveau mot de passe : l'élève peut l'essayer tout de suite."""
    cle = _cle(compte.pk)
    cache.delete_many([f"{cle}:pause", f"{cle}:echecs", f"{cle}:minute"])
