"""Lot 5 : routes de la double authentification (voir comptes/totp.py pour les règles)."""
import time

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from . import totp
from .models import DoubleAuthentification, JournalAudit, Utilisateur


class _Code(serializers.Serializer):
    code = serializers.CharField(max_length=20)


class _MotDePasse(serializers.Serializer):
    mot_de_passe = serializers.CharField(max_length=128)


class _Desactivation(_Code, _MotDePasse):
    pass


def _mot_de_passe_juste(request, mdp):
    if not request.user.check_password(mdp):
        raise serializers.ValidationError({"mot_de_passe": ["Mot de passe incorrect."]})


@method_decorator(csrf_protect, name="post")
class CodeConnexion(APIView):
    """Deuxième temps de la connexion : le code de l'application d'authentification (ou un code de secours)."""

    permission_classes = [AllowAny]
    throttle_scope = "totp"

    def post(self, request):
        from .vues import _ouvrir_session, _reponse_session

        attente = request.session.get(totp.SESSION_ATTENTE)
        if not attente or time.time() - attente["depuis"] > totp.DUREE_ATTENTE or attente["essais"] >= totp.ESSAIS_MAX:
            request.session.pop(totp.SESSION_ATTENTE, None)
            return Response({"detail": "Reconnecte-toi avec ton mot de passe."}, status=status.HTTP_400_BAD_REQUEST)
        s = _Code(data=request.data)
        utilisateur = Utilisateur.objects.filter(pk=attente["id"]).first()
        double = DoubleAuthentification.objects.filter(utilisateur=utilisateur, active_le__isnull=False).first()
        if not (s.is_valid() and double and utilisateur.peut_utiliser and totp.verifier(double, s.validated_data["code"])):
            attente["essais"] += 1
            request.session[totp.SESSION_ATTENTE] = attente
            JournalAudit.noter(request, "totp_echec", attente["id"], essais=attente["essais"])
            return Response({"detail": "Code incorrect."}, status=status.HTTP_400_BAD_REQUEST)
        request.session.pop(totp.SESSION_ATTENTE, None)
        _ouvrir_session(request, utilisateur)
        request.session[totp.SESSION_OK] = True
        return _reponse_session(utilisateur)


class EtatTotp(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        u = request.user
        double = DoubleAuthentification.objects.filter(utilisateur=u).first()
        return Response({
            "active": bool(double and double.active_le), "concerne": totp.est_concerne(u),
            "obligatoire": totp.est_concerne(u) and settings.TOTP_OBLIGATOIRE,
            "codes_secours_restants": len(double.codes_secours) if double and double.active_le else 0,
        })


class Enrolement(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "totp"

    def post(self, request):
        s = _MotDePasse(data=request.data)
        s.is_valid(raise_exception=True)
        _mot_de_passe_juste(request, s.validated_data["mot_de_passe"])
        if totp.active(request.user):
            return Response({"detail": "La double authentification est déjà active."}, status=status.HTTP_400_BAD_REQUEST)
        secret = totp.nouveau_secret()
        DoubleAuthentification.objects.update_or_create(
            utilisateur=request.user, defaults={"secret": secret, "active_le": None, "dernier_pas": 0, "codes_secours": []})
        return Response({"secret": secret, "uri": totp.uri(request.user, secret)})


class Activer(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "totp"

    def post(self, request):
        s = _Code(data=request.data)
        s.is_valid(raise_exception=True)
        double = DoubleAuthentification.objects.filter(utilisateur=request.user, active_le__isnull=True).first()
        if not double or not totp.verifier(double, s.validated_data["code"]):
            return Response({"code": ["Code incorrect : vérifie l'heure du téléphone et recommence."]}, status=status.HTTP_400_BAD_REQUEST)
        codes, haches = totp.nouveaux_codes_secours()
        double.active_le, double.codes_secours = timezone.now(), haches
        double.save(update_fields=["active_le", "codes_secours"])
        request.session[totp.SESSION_OK] = True   # cette session reste ouverte ; les autres devront donner un code
        JournalAudit.noter(request, "totp_active", request.user.id)
        return Response({"codes_secours": codes})


class NouveauxCodesSecours(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "totp"

    def post(self, request):
        s = _Code(data=request.data)
        s.is_valid(raise_exception=True)
        double = DoubleAuthentification.objects.filter(utilisateur=request.user, active_le__isnull=False).first()
        if not double or not totp.verifier(double, s.validated_data["code"]):
            return Response({"code": ["Code incorrect."]}, status=status.HTTP_400_BAD_REQUEST)
        codes, haches = totp.nouveaux_codes_secours()
        double.codes_secours = haches
        double.save(update_fields=["codes_secours"])
        JournalAudit.noter(request, "totp_codes_renouveles", request.user.id)
        return Response({"codes_secours": codes})


class Desactiver(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "totp"

    def post(self, request):
        if settings.TOTP_OBLIGATOIRE and totp.est_concerne(request.user):
            raise PermissionDenied("La double authentification est obligatoire pour ton compte.")
        s = _Desactivation(data=request.data)
        s.is_valid(raise_exception=True)
        _mot_de_passe_juste(request, s.validated_data["mot_de_passe"])
        double = DoubleAuthentification.objects.filter(utilisateur=request.user, active_le__isnull=False).first()
        if not double or not totp.verifier(double, s.validated_data["code"]):
            return Response({"code": ["Code incorrect."]}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            double.delete()
            JournalAudit.noter(request, "totp_desactive", request.user.id)
        return Response(status=status.HTTP_204_NO_CONTENT)
