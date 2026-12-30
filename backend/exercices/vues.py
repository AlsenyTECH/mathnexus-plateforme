"""API des exercices suivis (format 4).

Sécurité :
- l'exercice se trouve par le même chemin que la lecture d'une étape (groupe visible, parcours rattaché,
  version publiée, étape ouverte et accessible) : contenus.vues._contexte et contenus.acces.etat_etape ;
- avant la réponse de l'élève : énoncé, choix, nombre d'indices — jamais la bonne réponse, les retours,
  le barème ni la correction (test_rien_de_la_correction_avant_la_reponse) ;
- un prof (ou l'admin) voit la correction sans rien enregistrer : il n'a ni réponses ni révisions, sauf dans une
  classe où il est lui-même élève (« Mes études », contenus.vues.garde_trace).
"""
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from contenus.acces import est_prof_ou_admin, etat_etape
from contenus.vues import _contexte, garde_trace, vue_privilegiee
from django.http import Http404
from organisations.acces import groupes_visibles

from . import maitrise, regles
from .models import Exercice, ReponseExercice, Revision

REFUS = {
    "pas_encore_ouverte": "Cette étape n'est pas encore ouverte par ton prof.",
    "premium": "Cette étape fait partie de l'offre Premium.",
}


def exercices_complets(etape):
    """Aperçu admin d'une version : tout, correction comprise."""
    return [{**regles.enonce_public(x), **regles.correction(x)} for x in etape.exercices.all()]


def _refus(request, groupe, rattachement, etape):
    privilegie = vue_privilegiee(request, groupe, rattachement.parcours)
    _, accessible, raison = etat_etape(request.user, groupe, rattachement, etape, privilegie=privilegie)
    if accessible:
        return None
    return Response({"detail": REFUS[raison], "raison": raison}, status=status.HTTP_403_FORBIDDEN)


def _exercice(request, pk, slug, cle):
    groupe, rattachement, version = _contexte(request, pk, slug)
    exercice = get_object_or_404(Exercice.objects.select_related("etape"), version=version, cle=cle)
    return groupe, rattachement, exercice, _refus(request, groupe, rattachement, exercice.etape)


def _etat(x, reponse):
    etat = regles.enonce_public(x)
    etat["repondu"] = reponse is not None
    if reponse is not None:
        etat.update(regles.correction(x, reponse))
    return etat


class ExercicesEtape(APIView):
    """Les exercices d'une étape, avec ce que l'élève a déjà répondu (et alors seulement leur correction)."""

    def get(self, request, pk, slug, cle):
        groupe, rattachement, version = _contexte(request, pk, slug)
        etape = get_object_or_404(version.etapes, cle=cle)
        refus = _refus(request, groupe, rattachement, etape)
        if refus:
            return refus
        exercices = list(etape.exercices.all())
        dernieres = {}
        for r in ReponseExercice.objects.filter(
            utilisateur=request.user, parcours=rattachement.parcours, cle_exercice__in=[x.cle for x in exercices]
        ).order_by("cree_le"):
            dernieres[r.cle_exercice] = r
        return Response({"exercices": [_etat(x, dernieres.get(x.cle)) for x in exercices]})


class RepondreExercice(APIView):
    def post(self, request, pk, slug, cle):
        groupe, rattachement, x, refus = _exercice(request, pk, slug, cle)
        if refus:
            return refus
        try:
            donnee, juste = regles.corriger(x, request.data if isinstance(request.data, dict) else {})
        except regles.ReponseInvalide as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        if not garde_trace(request, groupe, rattachement.parcours):
            # Le prof essaie l'exercice : il reçoit la correction, rien n'est gardé.
            return Response({**regles.enonce_public(x), "repondu": True, **regles.correction(x),
                             "donnee": donnee, "juste": juste, "auto": None, "essai": True})
        vus = request.data.get("indices_vus", 0)
        vus = min(vus, len(x.indices)) if isinstance(vus, int) and not isinstance(vus, bool) and vus > 0 else 0
        reponse = ReponseExercice.objects.create(
            utilisateur=request.user, groupe=groupe, parcours=rattachement.parcours, cle_exercice=x.cle, exercice=x,
            savoir_faire=x.savoir_faire, niveau=x.niveau, donnee=donnee, juste=juste, indices_vus=vus,
        )
        if juste is not None:
            regles.noter_revision(request.user, groupe, rattachement.parcours, x.cle, juste)
        return Response(_etat(x, reponse), status=status.HTTP_201_CREATED)


class IndiceExercice(APIView):
    """Un indice à la fois, dans l'ordre : l'élève demande le n-ième."""

    def post(self, request, pk, slug, cle):
        _, _, x, refus = _exercice(request, pk, slug, cle)
        if refus:
            return refus
        numero = request.data.get("numero") if isinstance(request.data, dict) else None
        if isinstance(numero, bool) or not isinstance(numero, int) or not 1 <= numero <= len(x.indices):
            return Response({"detail": "Il n'y a pas d'autre indice."}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"numero": numero, "indice": x.indices[numero - 1], "reste": len(x.indices) - numero})


class AutoEvaluation(APIView):
    """Rédaction : après avoir lu la correction et le barème, l'élève dit ce qu'il a réussi."""

    def post(self, request, pk, slug, cle):
        groupe, rattachement, x, refus = _exercice(request, pk, slug, cle)
        if refus:
            return refus
        niveau = request.data.get("niveau") if isinstance(request.data, dict) else None
        if x.type != Exercice.Type.REDACTION or niveau not in ReponseExercice.Auto.values:
            return Response({"detail": "Choisis : tout, une partie ou rien."}, status=status.HTTP_400_BAD_REQUEST)
        reponse = regles.derniere_reponse(request.user, rattachement.parcours, x.cle)
        if reponse is None:
            return Response({"detail": "Réponds d'abord à l'exercice."}, status=status.HTTP_409_CONFLICT)
        if reponse.auto:
            return Response({"detail": "Tu t'es déjà évalué pour cet essai."}, status=status.HTTP_409_CONFLICT)
        reponse.auto, reponse.juste = niveau, niveau == ReponseExercice.Auto.TOUT
        reponse.save(update_fields=["auto", "juste"])
        regles.noter_revision(request.user, groupe, rattachement.parcours, x.cle, reponse.juste)
        return Response(_etat(x, reponse))


class ExercicesARevoir(APIView):
    """Les exercices à refaire aujourd'hui dans une classe (raté hier, ou réussi il y a 3, 7, 30 jours)."""

    def get(self, request, pk):
        groupe = get_object_or_404(groupes_visibles(request.user), pk=pk)
        dues = Revision.objects.filter(
            utilisateur=request.user, groupe=groupe, maitrisee_le__isnull=True, a_revoir_le__lte=timezone.now()
        ).select_related("parcours")
        resultat = []
        for r in dues[:50]:
            version = r.parcours.version_publiee()
            x = version and Exercice.objects.filter(version=version, cle=r.cle_exercice).select_related("etape").first()
            if x:
                resultat.append({"parcours": r.parcours.slug, "parcours_titre": r.parcours.titre, "etape": x.etape.cle,
                                 "etape_titre": x.etape.titre, "cle": x.cle, "titre": x.titre or x.etape.titre,
                                 "reussites_de_suite": r.reussites_de_suite})
        return Response({"a_revoir": resultat, "total": dues.count()})


class MaitriseEleve(APIView):
    """Lot 27 : « ce que je sais faire » dans un parcours, savoir-faire par savoir-faire."""

    def get(self, request, pk, slug):
        groupe, rattachement, version = _contexte(request, pk, slug)
        if version is None:
            raise Http404
        return Response({"savoir_faire": maitrise.maitrise_eleve(rattachement.parcours, version, request.user)})


class MaitriseClasse(APIView):
    """Lot 27 : la maîtrise de la classe, pour le prof de la matière (404 sinon : on ne révèle rien)."""

    def get(self, request, pk, slug):
        groupe, rattachement, version = _contexte(request, pk, slug)
        if version is None or not est_prof_ou_admin(request.user, groupe, rattachement.parcours):
            raise Http404
        from organisations.models import Inscription

        eleves = [i.utilisateur for i in Inscription.objects.filter(
            groupe=groupe, role="eleve", statut=Inscription.Statut.VALIDEE).select_related("utilisateur")]
        return Response({"eleves": len(eleves), "savoir_faire": maitrise.maitrise_classe(rattachement.parcours, version, eleves)})
