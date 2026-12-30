"""Lot 5 : double authentification TOTP (RFC 6238) pour l'admin et les profs.

- Enrôlement : le compte redonne son mot de passe, reçoit une clé (et un lien otpauth:// que le téléphone ouvre
  dans son application d'authentification), puis confirme avec un premier code : 8 codes de secours lui sont
  montrés une seule fois (stockés hachés, usage unique).
- Connexion : mot de passe, puis code. Le compte n'est connecté qu'après le code ; l'attente vit 5 minutes dans
  la session, 5 codes faux l'annulent. Un code déjà accepté est refusé (anti-rejeu par pas de temps).
- `TOTP_OBLIGATOIRE=1` : un admin ou un prof sans double authentification ne peut plus rien faire d'autre que
  l'activer (middleware). Désactivé par défaut : il faut d'abord enrôler l'admin.
- Le middleware déconnecte toute session d'un compte à double authentification qui n'a pas donné son code
  (connexion par /gestion/login/, session ouverte avant l'activation).
"""
import secrets
import time

import pyotp
from django.conf import settings
from django.contrib.auth import logout
from django.contrib.auth.hashers import check_password, make_password
from django.http import HttpResponseRedirect, JsonResponse

from .models import DoubleAuthentification

EMETTEUR = "MathNexus"
SESSION_ATTENTE = "totp_attente"
SESSION_OK = "totp_ok"
DUREE_ATTENTE = 5 * 60
ESSAIS_MAX = 5
A_ACTIVER = "Active d'abord la double authentification (Mon compte → Sécurité)."
# Lot 41a : le mot de passe provisoire se change avant d'activer la double authentification.
CHEMINS_LIBRES = ("/api/auth/", "/api/moi/totp/", "/api/moi/mot-de-passe/", "/api/sante/", "/api/erreurs-client/")


def est_concerne(utilisateur):
    from organisations.models import Inscription

    return utilisateur.est_admin or Inscription.objects.filter(
        utilisateur=utilisateur, role=Inscription.Role.PROF, statut=Inscription.Statut.VALIDEE).exists()


def active(utilisateur):
    return DoubleAuthentification.objects.filter(utilisateur=utilisateur, active_le__isnull=False).exists()


def requise(utilisateur):
    """Vrai quand TOTP_OBLIGATOIRE est mis et que le compte concerné ne l'a pas encore activée."""
    return bool(settings.TOTP_OBLIGATOIRE) and est_concerne(utilisateur) and not active(utilisateur)


def nouveau_secret():
    return pyotp.random_base32()


def uri(utilisateur, secret):
    return pyotp.TOTP(secret).provisioning_uri(name=utilisateur.nom_de_connexion, issuer_name=EMETTEUR)


def nouveaux_codes_secours():
    codes = [f"{secrets.token_hex(2)}-{secrets.token_hex(2)}" for _ in range(8)]
    return codes, [make_password(c) for c in codes]


def verifier(double, code):
    """Accepte un code du moment (±30 s) jamais utilisé, ou un code de secours (consommé)."""
    code = (code or "").strip().replace(" ", "").lower()
    if code.isdigit() and len(code) == 6:
        totp, pas = pyotp.TOTP(double.secret), int(time.time()) // 30
        for p in (pas - 1, pas, pas + 1):
            if p > double.dernier_pas and secrets.compare_digest(totp.at(p * 30), code):
                double.dernier_pas = p
                double.save(update_fields=["dernier_pas"])
                return True
        return False
    for i, h in enumerate(double.codes_secours):
        if check_password(code, h):
            double.codes_secours = double.codes_secours[:i] + double.codes_secours[i + 1:]
            double.save(update_fields=["codes_secours"])
            return True
    return False


class Middleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        u = getattr(request, "user", None)
        if u is not None and u.is_authenticated:
            if active(u):
                if not request.session.get(SESSION_OK):
                    logout(request)
            elif requise(u) and not request.path.startswith(CHEMINS_LIBRES):
                if request.path.startswith("/api/"):
                    return JsonResponse({"detail": A_ACTIVER,
                                         "code": "totp_requis"}, status=403)
                if request.path.startswith("/gestion/"):
                    return HttpResponseRedirect("/compte/securite")
        return self.get_response(request)
