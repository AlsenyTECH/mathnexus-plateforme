"""Lot 27 : ce que les évaluations terminées disent de chaque savoir-faire (questions du format 4)."""
from .models import Reponse


def reponses_par_savoir_faire(parcours, utilisateurs=None):
    """[(utilisateur_id, clé du savoir-faire, juste, date)] des tentatives terminées (hors essais des profs)."""
    lignes = Reponse.objects.filter(
        tentative__parcours=parcours, tentative__terminee_le__isnull=False, tentative__essai=False,
    ).exclude(question__savoir_faire="")
    if utilisateurs is not None:
        lignes = lignes.filter(tentative__utilisateur__in=utilisateurs)
    return [
        (u, cle, bool(juste), date)
        for u, cle, juste, date in lignes.values_list(
            "tentative__utilisateur_id", "question__savoir_faire", "juste", "tentative__terminee_le")
    ]


def evaluations_echouees(utilisateur, parcours):
    """Lot 28 : les clés des évaluations à seuil dont la DERNIÈRE tentative terminée de l'élève est sous le seuil.
    Une tentative réussie ensuite efface l'échec : le rattrapage n'est plus proposé."""
    from .models import Tentative

    dernieres = {}
    for cle, reussie in Tentative.objects.filter(
        utilisateur=utilisateur, parcours=parcours, terminee_le__isnull=False, essai=False, reussie__isnull=False,
    ).order_by("terminee_le").values_list("cle_evaluation", "reussie"):
        dernieres[cle] = reussie
    return {cle for cle, reussie in dernieres.items() if not reussie}


def savoirs_rates_au_test_d_entree(utilisateur, parcours):
    """Lot 28 : (clés des savoir-faire ratés, date) à la dernière tentative terminée d'un test d'entrée, ou (None, None)."""
    from .models import Evaluation, Tentative

    tentative = Tentative.objects.filter(
        utilisateur=utilisateur, parcours=parcours, terminee_le__isnull=False, essai=False,
        evaluation__role=Evaluation.Role.ENTREE,
    ).order_by("-terminee_le").first()
    if tentative is None:
        return None, None
    rates = []
    reponses = {r.question_id: r for r in tentative.reponses.all()}
    for q in tentative.evaluation.questions.exclude(savoir_faire=""):
        r = reponses.get(q.id)
        if (r is None or not r.juste) and q.savoir_faire not in rates:
            rates.append(q.savoir_faire)
    return rates, tentative.terminee_le
