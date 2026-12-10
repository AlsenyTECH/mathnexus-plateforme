"""Lot 16 : la banque d'exercices par notion.

Accès : un prof voit les exercices des organisations où il enseigne (une classe validée suffit), l'admin tout ;
les élèves n'y ont pas accès (403 : la banque n'est pas une ressource de classe). Seul l'auteur (ou l'admin)
modifie ou supprime un exercice ; hors organisation, 404. « Donner en devoir » passe par la route des devoirs
(type libre, consigne = énoncé) : ce module n'écrit pas dans les tables des devoirs.
"""
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from comptes.models import JournalAudit
from organisations.acces import groupes_enseignes
from organisations.models import Organisation

from .models import Exercice


def organisations_du_prof(utilisateur):
    if utilisateur.est_admin:
        return Organisation.objects.all()
    return Organisation.objects.filter(groupes__in=groupes_enseignes(utilisateur)).distinct()


class EstProf(BasePermission):
    message = "La banque d'exercices est réservée aux profs."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and organisations_du_prof(request.user).exists())


class ExerciceSerializer(serializers.ModelSerializer):
    organisation = serializers.PrimaryKeyRelatedField(queryset=Organisation.objects.all(), required=False)
    auteur = serializers.SerializerMethodField()
    modifiable = serializers.SerializerMethodField()
    enonce = serializers.CharField(max_length=20000)
    corrige = serializers.CharField(max_length=20000, allow_blank=True, required=False)
    difficulte = serializers.IntegerField(min_value=1, max_value=3, required=False)

    class Meta:
        model = Exercice
        fields = ["id", "organisation", "notion", "titre", "difficulte", "enonce", "corrige", "auteur", "modifiable",
                  "modifie_le"]
        read_only_fields = ["id", "auteur", "modifiable", "modifie_le"]

    def validate_notion(self, v):
        v = " ".join(v.split())
        if not v:
            raise serializers.ValidationError("Indique la notion.")
        return v

    def validate_organisation(self, org):
        if not organisations_du_prof(self.context["request"].user).filter(pk=org.pk).exists():
            raise serializers.ValidationError("Organisation hors de ton périmètre.")
        return org

    def get_auteur(self, e):
        return f"{e.cree_par.prenom} {e.cree_par.nom}" if e.cree_par_id else ""

    def get_modifiable(self, e):
        u = self.context["request"].user
        return u.est_admin or e.cree_par_id == u.id


def visibles(utilisateur):
    return Exercice.objects.filter(organisation__in=organisations_du_prof(utilisateur)).select_related("cree_par")


class Banque(APIView):
    permission_classes = [EstProf]

    def get(self, request):
        qs = visibles(request.user)
        if notion := request.query_params.get("notion"):
            qs = qs.filter(notion=notion)
        if q := request.query_params.get("q", "").strip()[:100]:
            qs = qs.filter(Q(titre__icontains=q) | Q(notion__icontains=q) | Q(enonce__icontains=q))
        return Response(ExerciceSerializer(qs[:200], many=True, context={"request": request}).data)

    def post(self, request):
        s = ExerciceSerializer(data=request.data, context={"request": request})
        s.is_valid(raise_exception=True)
        org = s.validated_data.pop("organisation", None) or organisations_du_prof(request.user).first()
        exercice = s.save(organisation=org, cree_par=request.user)
        return Response(ExerciceSerializer(exercice, context={"request": request}).data, status=status.HTTP_201_CREATED)


class NotionsBanque(APIView):
    permission_classes = [EstProf]

    def get(self, request):
        lignes = visibles(request.user).values("notion").annotate(nombre=Count("id")).order_by("notion")
        return Response(list(lignes))


class DetailExercice(APIView):
    permission_classes = [EstProf]

    def _exercice(self, request, pk, modifier=False):
        e = get_object_or_404(visibles(request.user), pk=pk)
        if modifier and not (request.user.est_admin or e.cree_par_id == request.user.id):
            raise PermissionDenied("Seul l'auteur de l'exercice peut le modifier.")
        return e

    def get(self, request, pk):
        return Response(ExerciceSerializer(self._exercice(request, pk), context={"request": request}).data)

    def patch(self, request, pk):
        e = self._exercice(request, pk, modifier=True)
        s = ExerciceSerializer(e, data=request.data, partial=True, context={"request": request})
        s.is_valid(raise_exception=True)
        s.save()
        return Response(s.data)

    def delete(self, request, pk):
        e = self._exercice(request, pk, modifier=True)
        JournalAudit.noter(request, "exercice_supprime", e.id, titre=e.titre)
        e.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
