"""Lot 24 : durée des sessions selon le rôle (OWASP ASVS 3.3).

Avant ce lot, Django gardait la valeur par défaut : une session de 14 jours, sans condition, pour tout le monde.

- Admin et profs (les comptes de `totp.est_concerne`) : session fermée après 2 h sans activité (30 min jusqu'au 25/12/2026,
  allongé à la demande d'Alseny), et 12 h au plus après la connexion. ASVS 3.3.2 (niveau 2) conseille 30 min : écart
  accepté, noté dans docs/securite/REVUE_ASVS_N2.md. Ils gèrent des données d'élèves mineurs.
- Élèves : 7 jours sans activité, 30 jours au plus. Sur leur propre téléphone, retaper le mot de passe à chaque
  séance les découragerait ; un téléphone perdu ou prêté se règle par « Déconnecter mes autres appareils ».

Le middleware note dans la session l'heure de la connexion et de la dernière activité (réécrite au plus une fois par
minute, pour ne pas écrire dans la base à chaque requête), et repousse l'expiration du cookie à chaque fois. Une
session trop vieille est fermée : la requête continue sans compte et l'application montre « Ta session a expiré ».
Tous les réglages se changent par variables d'environnement (`SESSION_*` dans config/settings.py).
"""
import time

from django.conf import settings
from django.contrib.auth import logout
from django.http import JsonResponse

DEBUT = "session_debut"
ACTIVITE = "session_activite"
PRIVILEGIE = "session_privilegie"
EXPIREE = "session_expiree"
PAS_ACTIVITE = 60          # secondes entre deux écritures de « dernière activité »


def maintenant():
    """À part pour que les tests puissent avancer l'horloge."""
    return time.time()


def limites(privilegie):
    """(inactivité maximale, durée maximale) en secondes."""
    if privilegie:
        return settings.SESSION_INACTIVITE_PRIVILEGIE, settings.SESSION_DUREE_MAX_PRIVILEGIE
    return settings.SESSION_INACTIVITE_ELEVE, settings.SESSION_DUREE_MAX_ELEVE


def demarrer(request, utilisateur):
    """À la connexion (après `login`) : note l'heure et le rôle, règle l'expiration du cookie."""
    from .totp import est_concerne

    t = maintenant()
    privilegie = est_concerne(utilisateur)
    request.session[DEBUT] = t
    request.session[ACTIVITE] = t
    request.session[PRIVILEGIE] = privilegie
    request.session.set_expiry(limites(privilegie)[0])


def fermer_les_autres(request, utilisateur):
    """Déconnecte tous les appareils du compte sauf celui de la requête. Renvoie leur nombre."""
    from django.contrib.sessions.models import Session

    from .models import SessionAppareil

    cle = request.session.session_key
    autres = SessionAppareil.objects.filter(utilisateur=utilisateur).exclude(cle_session=cle)
    n = autres.count()
    Session.objects.filter(session_key__in=list(autres.values_list("cle_session", flat=True))).delete()
    autres.delete()
    return n


class Middleware:
    """Placé après l'authentification et avant celui de la double authentification."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        u = getattr(request, "user", None)
        if u is not None and u.is_authenticated:
            s, t = request.session, maintenant()
            if s.get(DEBUT) is None:
                # Session ouverte avant le lot 24, ou par l'admin Django (/gestion/) : elle commence maintenant.
                demarrer(request, u)
            else:
                inactivite, duree = limites(s.get(PRIVILEGIE, True))
                if t - s.get(ACTIVITE, 0) > inactivite or t - s[DEBUT] > duree:
                    return self._expirer(request, u)
                if t - s.get(ACTIVITE, 0) >= PAS_ACTIVITE:
                    s[ACTIVITE] = t
                    s.set_expiry(inactivite)
        return self.get_response(request)

    def _expirer(self, request, utilisateur):
        from .models import JournalAudit, SessionAppareil

        SessionAppareil.objects.filter(cle_session=request.session.session_key).delete()
        JournalAudit.noter(request, "session_expiree", utilisateur.id)
        logout(request)                       # vide la session et change sa clé
        request.session[EXPIREE] = True       # lu une fois par auth/session/ pour prévenir l'utilisateur
        if request.path.startswith("/api/") and not request.path.startswith("/api/auth/"):
            return JsonResponse({"detail": "Ta session a expiré : reconnecte-toi.", "code": "session_expiree"},
                                status=401)
        return self.get_response(request)
