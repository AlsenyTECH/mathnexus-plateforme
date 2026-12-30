"""API des évaluations.

Sécurité :
- l'évaluation se trouve par le même chemin que la lecture d'une étape (groupe visible,
  parcours rattaché, version publiée, étape ouverte et accessible) : contenus.vues._contexte
  et contenus.acces.etat_etape ;
- une tentative n'est visible que de son auteur (404 sinon), tant qu'il est dans le groupe ;
- avant la fin : énoncés, choix, points, durée — jamais `bonnes`, `explication`, `juste` ni score.
"""
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from contenus.acces import etat_etape
from contenus.vues import _contexte, garde_trace
from organisations.acces import groupes_visibles

from . import carnet as regles_carnet
from . import tentatives as regles
from .models import EntreeCarnet, Evaluation, Tentative

MESSAGES_REFUS = {
    "pas_encore_ouverte": "Cette étape n'est pas encore ouverte par ton prof.",
    "premium": "Cette étape fait partie de l'offre Premium.",
}


def _nombre(decimal):
    return None if decimal is None else float(decimal)


def _resume_evaluation(e):
    return {
        "cle": e.cle, "titre": e.titre, "role": e.role, "consigne": e.consigne, "duree_min": e.duree_min,
        "seuil": _nombre(e.seuil), "total": _nombre(e.total), "nombre_questions": e.questions.count(),
    }


def _resume_tentative(t):
    return {
        "id": str(t.id), "commencee_le": t.commencee_le, "terminee_le": t.terminee_le, "fin": t.fin or None,
        "score": _nombre(t.score), "total": _nombre(t.total), "reussie": t.reussie,
    }


def etat_tentative(t, maintenant=None):
    """Ce que reçoit le navigateur. La correction n'y figure que si la tentative est terminée."""
    questions = list(t.evaluation.questions.all())
    reponses = {r.question_id: r for r in t.reponses.all()}
    etat = {
        **_resume_tentative(t),
        "evaluation": _resume_evaluation(t.evaluation),
        "echeance": t.echeance,
        "secondes_restantes": regles.secondes_restantes(t, maintenant),
        "terminee": t.terminee,
        "questions": [
            {"cle": q.cle, "type": q.type, "enonce": q.enonce, "choix": q.choix, "points": _nombre(q.points)}
            for q in questions
        ],
        "reponses": {
            q.cle: {"choix": reponses[q.id].choix, "temps_ms": reponses[q.id].temps_ms}
            for q in questions if q.id in reponses
        },
    }
    if t.terminee:
        etat["correction"] = [
            {
                "cle": q.cle, "bonnes": q.bonnes, "explication": q.explication,
                "juste": reponses[q.id].juste if q.id in reponses else False,
                "points_obtenus": _nombre(reponses[q.id].points) if q.id in reponses else 0.0,
            }
            for q in questions
        ]
    return etat


def _evaluation_accessible(request, pk, slug, cle):
    """L'évaluation publiée, si l'étape qui la contient est lisible par ce compte ; 404 ou 403 sinon.
    Renvoie aussi `essai` (lot 49) : vrai si ce que fait le compte ici n'est pas gardé."""
    groupe, rattachement, version = _contexte(request, pk, slug)
    evaluation = get_object_or_404(
        Evaluation.objects.select_related("etape", "version__parcours"), version=version, cle=cle
    )
    _, accessible, raison = etat_etape(request.user, groupe, rattachement, evaluation.etape)
    if not accessible:
        raise PermissionDenied({"detail": MESSAGES_REFUS[raison], "raison": raison})
    return groupe, evaluation, not garde_trace(request, groupe, rattachement.parcours)


def _ma_tentative(request, tentative_id):
    """Sa propre tentative, dans un groupe qu'il voit encore ; 404 pour toute autre."""
    tentative = get_object_or_404(
        Tentative.objects.select_related("evaluation"), pk=tentative_id, utilisateur=request.user
    )
    if not groupes_visibles(request.user).filter(pk=tentative.groupe_id).exists():
        raise Tentative.DoesNotExist  # transformé en 404 par la vue
    return regles.clore_si_echue(tentative)


class DetailEvaluation(APIView):
    """Présentation de l'évaluation (sans les questions) et les tentatives de l'élève."""

    def get(self, request, pk, slug, cle):
        groupe, evaluation, essai = _evaluation_accessible(request, pk, slug, cle)
        les_miennes = Tentative.objects.filter(
            utilisateur=request.user, groupe=groupe, parcours=evaluation.version.parcours, cle_evaluation=cle, essai=essai
        ).select_related("evaluation")
        for t in les_miennes.filter(terminee_le__isnull=True):
            regles.clore_si_echue(t)  # une tentative dont le temps est écoulé se termine ici
        les_miennes = list(les_miennes)
        en_cours = next((t for t in les_miennes if not t.terminee), None)
        return Response({
            **_resume_evaluation(evaluation),
            "en_cours": str(en_cours.id) if en_cours else None,
            "tentatives": [_resume_tentative(t) for t in les_miennes if t.terminee],
        })


class CommencerTentative(APIView):
    def post(self, request, pk, slug, cle):
        groupe, evaluation, essai = _evaluation_accessible(request, pk, slug, cle)
        tentative, creee = regles.commencer(request.user, groupe, evaluation, essai=essai)
        return Response(etat_tentative(tentative), status=status.HTTP_201_CREATED if creee else status.HTTP_200_OK)


class _VueTentative(APIView):
    def handle_exception(self, exc):
        if isinstance(exc, Tentative.DoesNotExist):
            return Response({"detail": "Tentative introuvable."}, status=status.HTTP_404_NOT_FOUND)
        if isinstance(exc, regles.TentativeClose):
            return Response({"detail": "Cette tentative est terminée.", "raison": "terminee"},
                            status=status.HTTP_409_CONFLICT)
        if isinstance(exc, regles.ReponseInvalide):
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return super().handle_exception(exc)


class DetailTentative(_VueTentative):
    """Reprendre une tentative (après un rechargement), ou relire sa correction."""

    def get(self, request, tentative_id):
        return Response(etat_tentative(_ma_tentative(request, tentative_id)))


class Repondre(_VueTentative):
    """PUT {"choix": [indices], "temps_ms": n} — enregistré à chaque choix, modifiable jusqu'à la fin."""

    def put(self, request, tentative_id, cle):
        tentative = _ma_tentative(request, tentative_id)
        maintenant = timezone.now()
        reponse = regles.repondre(
            tentative, cle, request.data.get("choix"), request.data.get("temps_ms"), maintenant=maintenant
        )
        return Response({
            "question": cle, "choix": reponse.choix, "temps_ms": reponse.temps_ms,
            "secondes_restantes": regles.secondes_restantes(tentative, maintenant),
        })


class Terminer(_VueTentative):
    """POST {"temps": {question: ms}} — clôt la tentative et renvoie la correction."""

    def post(self, request, tentative_id):
        tentative = _ma_tentative(request, tentative_id)
        tentative = regles.terminer(tentative, temps=request.data.get("temps"))
        return Response(etat_tentative(tentative))


# --- Le carnet d'erreurs ----------------------------------------------------------------------



def _entree(e, maintenant):
    q = e.question
    ev = q.evaluation
    return {
        "id": str(e.id), "groupe": str(e.groupe_id),
        "question": {"enonce": q.enonce, "choix": q.choix, "type": q.type, "multiple": q.type == q.Type.CHOIX_MULTIPLE},
        "evaluation": ev.titre, "parcours": ev.version.parcours.slug, "parcours_titre": ev.version.parcours.titre,
        "cle_etape": ev.etape.cle, "etape_titre": ev.etape.titre,
        "ajoutee_le": e.ajoutee_le, "a_revoir_le": e.a_revoir_le, "due": e.maitrisee_le is None and e.a_revoir_le <= maintenant,
        "revisions": e.revisions, "reussites_de_suite": e.reussites_de_suite, "maitrisee_le": e.maitrisee_le,
    }


class Carnet(APIView):
    """L'élève : son carnet d'erreurs (sans les bonnes réponses : il les retrouve en répondant)."""

    def get(self, request):
        regles_carnet.synchroniser(request.user)
        maintenant = timezone.now()
        entrees = EntreeCarnet.objects.filter(
            utilisateur=request.user, groupe__in=groupes_visibles(request.user)
        ).select_related("question__evaluation__version__parcours", "question__evaluation__etape")
        groupe = request.query_params.get("groupe")
        if groupe:
            entrees = entrees.filter(groupe_id=groupe)
        donnees = [_entree(e, maintenant) for e in entrees]
        donnees.sort(key=lambda x: (x["maitrisee_le"] is not None, not x["due"], x["a_revoir_le"]))
        return Response({
            "a_revoir": sum(d["due"] for d in donnees),
            "en_cours": sum(d["maitrisee_le"] is None for d in donnees),
            "maitrisees": sum(d["maitrisee_le"] is not None for d in donnees),
            "entrees": donnees,
        })


class RepondreCarnet(APIView):
    """L'élève : retravaille une question de son carnet ; la correction arrive avec la réponse."""

    def post(self, request, pk):
        entree = get_object_or_404(
            EntreeCarnet.objects.select_related("question__evaluation__version__parcours", "question__evaluation__etape"),
            pk=pk, utilisateur=request.user, groupe__in=groupes_visibles(request.user),
        )
        choix = request.data.get("choix")
        if not isinstance(choix, list) or not all(isinstance(c, int) for c in choix):
            return Response({"choix": "Liste des indices choisis attendue."}, status=status.HTTP_400_BAD_REQUEST)
        juste = sorted(set(choix)) == sorted(set(entree.question.bonnes))
        regles_carnet.enregistrer_revision(entree, juste)
        return Response({
            "juste": juste, "bonnes": entree.question.bonnes, "explication": entree.question.explication,
            "entree": _entree(entree, timezone.now()),
        })


class EvaluationsDuChapitre(APIView):
    """Lot 10 : les évaluations d'un parcours (onglet « Évaluations » de la page chapitre), avec, pour le compte
    connecté, le nombre de tentatives terminées et le meilleur score. Jamais les questions ni les réponses."""

    def get(self, request, pk, slug):
        from contenus.acces import est_prof_ou_admin, etat_etape

        groupe, rattachement, version = _contexte(request, pk, slug)
        if version is None:
            return Response([])
        privilegie = est_prof_ou_admin(request.user, groupe, rattachement.parcours)
        cles_ouvertes = rattachement.cles_ouvertes()
        tentatives = {}
        for t in Tentative.objects.filter(utilisateur=request.user, groupe=groupe, parcours=rattachement.parcours,
                                          essai=not garde_trace(request, groupe, rattachement.parcours),
                                          terminee_le__isnull=False):
            meilleur, n = tentatives.get(t.cle_evaluation, (None, 0))
            if meilleur is None or (t.score or 0) > (meilleur.score or 0):
                meilleur = t
            tentatives[t.cle_evaluation] = (meilleur, n + 1)
        resultat = []
        for ev in Evaluation.objects.filter(version=version).select_related("etape").order_by("etape__ordre", "cle"):
            _, accessible, _ = etat_etape(request.user, groupe, rattachement, ev.etape, privilegie=privilegie,
                                          cles_ouvertes=cles_ouvertes)
            meilleur, n = tentatives.get(ev.cle, (None, 0))
            resultat.append({
                "cle": ev.cle, "titre": ev.titre, "role": ev.role, "duree_min": ev.duree_min,
                "cle_etape": ev.etape.cle, "etape_titre": ev.etape.titre, "accessible": accessible,
                "tentatives": n,
                "meilleur": {"score": float(meilleur.score or 0), "total": float(meilleur.total),
                             "reussie": meilleur.reussie} if meilleur else None,
            })
        return Response(resultat)


class Diagnostic(APIView):
    """Lot 28 : après le test d'entrée, les savoir-faire à reprendre d'abord et les étapes qui les travaillent."""

    def get(self, request, pk, slug):
        from .savoirs import savoirs_rates_au_test_d_entree

        groupe, rattachement, version = _contexte(request, pk, slug)
        if version is None:
            return Response({"fait": False, "a_reprendre": []})
        rates, date = savoirs_rates_au_test_d_entree(request.user, rattachement.parcours)
        if rates is None:
            return Response({"fait": False, "a_reprendre": []})
        titres = dict(version.savoir_faire.values_list("cle", "titre"))
        etapes = list(version.etapes.all())
        a_reprendre = []
        for cle in rates:
            ou = []
            for e in etapes:
                _, accessible, _ = etat_etape(request.user, groupe, rattachement, e)
                if cle in e.savoir_faire and accessible:
                    ou.append({"cle": e.cle, "titre": e.titre})
            a_reprendre.append({"cle": cle, "titre": titres.get(cle, cle), "etapes": ou[:3]})
        return Response({"fait": True, "passe_le": date, "a_reprendre": a_reprendre})
