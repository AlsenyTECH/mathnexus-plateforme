"""API des séries d'exercices (lot 10). Droits : organisations.acces / contenus.acces, hors périmètre → 404."""
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from comptes.models import JournalAudit
from contenus.acces import est_prof_ou_admin, rattachements_lisibles
from contenus.vues import _contexte
from devoirs import fichiers
from devoirs.models import Devoir
from organisations.acces import groupes_visibles

from .models import Document, Serie

TAILLE_MAX = 10 * 1024 * 1024


def verifier_pdf(fichier, nom):
    if fichier is None:
        raise serializers.ValidationError({nom: "Fichier PDF attendu."})
    if fichier.size > TAILLE_MAX:
        raise serializers.ValidationError({nom: "PDF trop lourd (10 Mo au plus)."})
    donnees = fichier.read()
    if not donnees.startswith(b"%PDF-"):
        raise serializers.ValidationError({nom: "Seuls les PDF sont acceptés."})
    return donnees


def _document(donnees):
    return fichiers.creer(Document, donnees, type_mime="application/pdf")


def resume(serie, prof, devoir=None):
    d = {
        "id": str(serie.id), "titre": serie.titre, "description": serie.description, "cree_le": serie.cree_le,
        "enonce": f"/api/series/{serie.id}/enonce/", "corrige_disponible": serie.corrige_disponible,
        "corrige": f"/api/series/{serie.id}/corrige/" if (serie.corrige_disponible or (prof and serie.corrige_id)) else None,
        "devoir": {"id": str(devoir.id), "date_limite": devoir.date_limite} if devoir else None,
    }
    if prof:  # la date de publication prévue n'est connue que du prof
        d.update(a_corrige=bool(serie.corrige_id), corrige_publie_le=serie.corrige_publie_le)
    return d


class _Depot(serializers.Serializer):
    titre = serializers.CharField(max_length=200)
    description = serializers.CharField(max_length=500, required=False, allow_blank=True)
    corrige_publie_le = serializers.DateTimeField(required=False, allow_null=True)


class SeriesDuParcours(APIView):
    def get(self, request, pk, slug):
        groupe, rattachement, _ = _contexte(request, pk, slug)
        prof = est_prof_ou_admin(request.user, groupe, rattachement.parcours)
        series = Serie.objects.filter(groupe=groupe, parcours=rattachement.parcours)
        devoirs = {d.serie_id: d for d in Devoir.objects.filter(groupe=groupe, serie__in=series).order_by("cree_le")}
        return Response([resume(s, prof, devoirs.get(s.id)) for s in series])

    def post(self, request, pk, slug):
        groupe, rattachement, _ = _contexte(request, pk, slug)
        if not est_prof_ou_admin(request.user, groupe, rattachement.parcours):
            return Response({"detail": "Réservé au prof de la classe pour cette matière."}, status=status.HTTP_403_FORBIDDEN)
        s = _Depot(data=request.data)
        s.is_valid(raise_exception=True)
        enonce = verifier_pdf(request.FILES.get("enonce"), "enonce")
        corrige = verifier_pdf(request.FILES["corrige"], "corrige") if request.FILES.get("corrige") else None
        serie = Serie.objects.create(
            groupe=groupe, parcours=rattachement.parcours, titre=s.validated_data["titre"].strip(),
            description=s.validated_data.get("description", "").strip(), enonce=_document(enonce),
            corrige=_document(corrige) if corrige else None,
            corrige_publie_le=s.validated_data.get("corrige_publie_le"), cree_par=request.user,
        )
        JournalAudit.noter(request, "serie_deposee", serie.id, groupe=str(groupe.id), parcours=rattachement.parcours.slug)
        return Response(resume(serie, True), status=status.HTTP_201_CREATED)


def serie_visible(request, pk):
    """La série et « est prof », ou 404 si elle n'est pas dans une classe visible (parcours toujours rattaché)."""
    serie = get_object_or_404(Serie.objects.select_related("groupe", "parcours"), pk=pk,
                              groupe__in=groupes_visibles(request.user))
    if not rattachements_lisibles(request.user, serie.groupe).filter(parcours=serie.parcours).exists():
        from django.http import Http404
        raise Http404
    return serie, est_prof_ou_admin(request.user, serie.groupe, serie.parcours)


class _Modif(serializers.Serializer):
    titre = serializers.CharField(max_length=200, required=False)
    description = serializers.CharField(max_length=500, required=False, allow_blank=True)
    corrige_publie_le = serializers.DateTimeField(required=False, allow_null=True)
    publier_corrige = serializers.BooleanField(required=False)


class DetailSerie(APIView):
    def patch(self, request, pk):
        serie, prof = serie_visible(request, pk)
        if not prof:
            return Response({"detail": "Réservé au prof de la classe."}, status=status.HTTP_403_FORBIDDEN)
        s = _Modif(data=request.data)
        s.is_valid(raise_exception=True)
        v = s.validated_data
        for champ in ("titre", "description", "corrige_publie_le"):
            if champ in v:
                setattr(serie, champ, v[champ])
        if v.get("publier_corrige"):
            serie.corrige_publie_le = timezone.now()
        serie.save()
        JournalAudit.noter(request, "serie_modifiee", serie.id, champs=sorted(v))
        return Response(resume(serie, True))

    def delete(self, request, pk):
        serie, prof = serie_visible(request, pk)
        if not prof:
            return Response({"detail": "Réservé au prof de la classe."}, status=status.HTTP_403_FORBIDDEN)
        JournalAudit.noter(request, "serie_supprimee", serie.id, titre=serie.titre)
        serie.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class EnonceSerie(APIView):
    def get(self, request, pk):
        serie, _ = serie_visible(request, pk)
        return fichiers.reponse(serie.enonce)


class CorrigeSerie(APIView):
    def get(self, request, pk):
        serie, prof = serie_visible(request, pk)
        if not serie.corrige_id:
            return Response(status=status.HTTP_404_NOT_FOUND)
        if not (prof or serie.corrige_disponible):
            return Response({"detail": "Le corrigé n'est pas encore publié."}, status=status.HTTP_403_FORBIDDEN)
        return fichiers.reponse(serie.corrige)

    def post(self, request, pk):
        """Le prof ajoute (ou remplace) le corrigé."""
        serie, prof = serie_visible(request, pk)
        if not prof:
            return Response({"detail": "Réservé au prof de la classe."}, status=status.HTTP_403_FORBIDDEN)
        donnees = verifier_pdf(request.FILES.get("corrige"), "corrige")
        ancien = serie.corrige
        serie.corrige = _document(donnees)
        serie.save(update_fields=["corrige"])
        if ancien:
            ancien.delete()
        return Response(resume(serie, True), status=status.HTTP_201_CREATED)
