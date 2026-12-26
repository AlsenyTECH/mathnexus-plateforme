import hashlib
import hmac

from django.conf import settings
from rest_framework.permissions import BasePermission

from comptes.permissions import EstAdmin

PREFIXE = "Cle-Deploiement "


def empreintes_acceptees():
    """Empreintes SHA-256 des clés acceptées : une par dépôt de parcours, séparées par des virgules dans le réglage."""
    brut = getattr(settings, "CLE_DEPLOIEMENT_SHA256", "") or ""
    return [e.strip().lower() for e in brut.split(",") if e.strip()]


def cle_de_deploiement_valide(request):
    """Le moteur de parcours (GitHub Actions) s'authentifie par une clé dont seule l'empreinte est stockée."""
    attendues = empreintes_acceptees()
    entete = request.META.get("HTTP_AUTHORIZATION", "")
    if not attendues or not entete.startswith(PREFIXE):
        return False
    cle = entete[len(PREFIXE):].strip()
    if not cle:
        return False
    recu = hashlib.sha256(cle.encode()).hexdigest()
    # chaque empreinte est comparée (pas d'arrêt au premier écart), en temps constant
    return any([hmac.compare_digest(recu, attendue) for attendue in attendues])


class EstAdminOuCleDeploiement(BasePermission):
    message = "Réservé à l'administration ou au moteur de parcours."

    def has_permission(self, request, view):
        return cle_de_deploiement_valide(request) or EstAdmin().has_permission(request, view)
