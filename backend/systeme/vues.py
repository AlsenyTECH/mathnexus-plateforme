"""Vues du module systeme : santé (moniteur de disponibilité) et erreurs remontées par le navigateur."""
import logging

from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from comptes.permissions import EstAdmin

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


class TableauAdmin(APIView):
    """Lot 21 : l'accueil de l'administration — quelques chiffres et l'état des tâches de nuit (rien de stocké)."""

    permission_classes = [EstAdmin]

    def get(self, request):
        from datetime import timedelta

        from django.utils import timezone

        from comptes.models import DemandeMotDePasse, Utilisateur
        from contenus.models import VersionParcours
        from organisations.models import Groupe, Inscription

        from .models import JournalTache

        semaine = timezone.now() - timedelta(days=7)
        eleves = Utilisateur.objects.filter(inscriptions__role=Inscription.Role.ELEVE, inscriptions__statut="validee",
                                            statut=Utilisateur.Statut.ACTIF).distinct()
        taches = []
        for nom in ("preparer_nuit", "menage", "creer_rappels"):
            j = JournalTache.objects.filter(nom=nom).first()
            taches.append({"nom": nom, "debut": j.debut if j else None, "statut": j.statut if j else None})
        return Response({
            "comptes_en_attente": Utilisateur.objects.filter(statut=Utilisateur.Statut.EN_ATTENTE).count(),
            # Lot 25 : « Mot de passe oublié ? » en attente de l'admin.
            "demandes_mot_de_passe": DemandeMotDePasse.objects.filter(traitee_le__isnull=True).count(),
            "eleves": eleves.count(),
            "eleves_actifs_7j": eleves.filter(last_login__gte=semaine).count(),
            "profs": Utilisateur.objects.filter(inscriptions__role=Inscription.Role.PROF, is_superuser=False).distinct().count(),
            "classes": Groupe.objects.filter(archive=False).count(),
            "parcours_publies": VersionParcours.objects.filter(statut="publiee").count(),
            "versions_a_relire": VersionParcours.objects.filter(statut="brouillon").count(),
            "taches": taches,
        })
