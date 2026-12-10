"""Lot 7 : routes des vidéos (gestion par l'admin, lecture par les comptes qui voient le parcours)."""
from datetime import datetime
from datetime import timezone as dt_timezone

from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from comptes.models import JournalAudit
from comptes.permissions import EstAdmin

from . import bunny
from .models import Parcours, Video
from .vues import _contexte

NON_CONFIGURE = {"detail": "Les vidéos ne sont pas encore configurées (réglages Bunny Stream du serveur)."}


def _resume(v):
    return {
        "id": str(v.id), "titre": v.titre, "parcours": v.parcours.slug if v.parcours_id else None,
        "bunny_id": v.bunny_id, "statut": v.statut, "duree_s": v.duree_s, "cree_le": v.cree_le,
        "fragment": f'<div data-composant="video" data-video="{v.bunny_id}"></div>',
    }


class _NouvelleVideo(serializers.Serializer):
    titre = serializers.CharField(max_length=200)
    parcours = serializers.SlugRelatedField(slug_field="slug", queryset=Parcours.objects.all(), required=False, allow_null=True)


class VideosAdmin(APIView):
    permission_classes = [EstAdmin]

    def get(self, request):
        return Response({"configure": bunny.configure(),
                         "videos": [_resume(v) for v in Video.objects.select_related("parcours")[:200]]})

    def post(self, request):
        if not bunny.configure():
            return Response(NON_CONFIGURE, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        s = _NouvelleVideo(data=request.data)
        s.is_valid(raise_exception=True)
        guid = bunny.creer_video(s.validated_data["titre"])
        video = Video.objects.create(titre=s.validated_data["titre"], parcours=s.validated_data.get("parcours"),
                                     bunny_id=guid, cree_par=request.user)
        JournalAudit.noter(request, "video_creee", video.id, titre=video.titre)
        return Response({**_resume(video), "envoi": bunny.autorisation_envoi(guid)}, status=status.HTTP_201_CREATED)


class VideoEnvoyee(APIView):
    """Le navigateur a fini d'envoyer le fichier à Bunny : on suit l'encodage."""

    permission_classes = [EstAdmin]

    def post(self, request, pk):
        from .taches import suivre_encodage

        video = get_object_or_404(Video, pk=pk, statut=Video.Statut.ENVOI)
        video.statut = Video.Statut.ENCODAGE
        video.save(update_fields=["statut"])
        suivre_encodage.delay(str(video.id))
        video.refresh_from_db()
        return Response(_resume(video))


class DetailVideoAdmin(APIView):
    permission_classes = [EstAdmin]

    def delete(self, request, pk):
        video = get_object_or_404(Video, pk=pk)
        if bunny.configure():
            try:
                bunny.supprimer_video(video.bunny_id)
            except OSError:
                pass   # déjà supprimée chez Bunny, ou Bunny injoignable : on retire quand même la fiche
        JournalAudit.noter(request, "video_supprimee", video.id, titre=video.titre)
        video.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class LectureVideo(APIView):
    """Adresse du lecteur Bunny avec un jeton signé à durée limitée, pour un compte qui voit le parcours."""

    def get(self, request, pk, slug, guid):
        _, rattachement, _ = _contexte(request, pk, slug)
        if not bunny.configure():
            return Response(status=status.HTTP_404_NOT_FOUND)
        video = get_object_or_404(Video, bunny_id=guid, parcours=rattachement.parcours, statut=Video.Statut.PRETE)
        url, expire = bunny.url_lecture(video.bunny_id)
        return Response({"url": url, "titre": video.titre, "expire_le": datetime.fromtimestamp(expire, tz=dt_timezone.utc)})
