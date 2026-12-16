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
