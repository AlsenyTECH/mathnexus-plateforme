"""Vues du module systeme : santé (moniteur de disponibilité) et erreurs remontées par le navigateur."""
import logging

from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from . import sante

journal = logging.getLogger("mathnexus.client")


class Sante(APIView):
    authentication_classes = []  # ni session ni cookie : le moniteur n'a pas de compte
    permission_classes = [AllowAny]

    def get(self, request):
        e = sante.etat()
        r = Response(e, status=status.HTTP_200_OK if e["etat"] == "ok" else status.HTTP_503_SERVICE_UNAVAILABLE)
        r["Cache-Control"] = "no-store"
        return r


class _ErreurClient(serializers.Serializer):
    message = serializers.CharField(max_length=500)
    source = serializers.CharField(max_length=300, required=False, allow_blank=True)
    ligne = serializers.IntegerField(min_value=0, max_value=10_000_000, required=False)
    page = serializers.CharField(max_length=300, required=False, allow_blank=True)


class ErreursClient(APIView):
    """Une erreur JavaScript vue par un élève : journalisée (et envoyée à Sentry s'il est branché)."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_scope = "erreurs_client"

    def post(self, request):
        s = _ErreurClient(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        page = d.get("page", "").split("?", 1)[0].split("#", 1)[0]
        source = d.get("source", "").split("?", 1)[0]
        journal.warning("Erreur du navigateur : %s (%s:%s) sur %s", d["message"], source, d.get("ligne", "?"), page)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MesRappels(APIView):
    """Lot 6 : les rappels de l'élève (devoirs à rendre, révisions du jour), les 20 plus récents."""

    def get(self, request):
        from .models import Rappel

        return Response([{"id": str(r.id), "type": r.type, "texte": r.texte, "lien": r.lien, "cree_le": r.cree_le,
                          "lu": r.lu_le is not None} for r in Rappel.objects.filter(utilisateur=request.user)[:20]])


class RappelLu(APIView):
    def post(self, request, pk):
        from django.shortcuts import get_object_or_404
        from django.utils import timezone

        from .models import Rappel

        r = get_object_or_404(Rappel, pk=pk, utilisateur=request.user)
        if r.lu_le is None:
            r.lu_le = timezone.now()
            r.save(update_fields=["lu_le"])
        return Response({"lu": True})
