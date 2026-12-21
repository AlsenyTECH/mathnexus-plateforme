"""Lot 27 : la maîtrise par savoir-faire, calculée à la demande (rien de stocké).

On regarde les 5 dernières réponses de l'élève sur un savoir-faire (exercices suivis et questions d'évaluation) :
- « acquis »      : au moins 3 réponses et 80 % de justes ;
- « fragile »     : au moins 3 réponses et moins de 50 % de justes ;
- « en_cours »    : il a commencé ;
- « pas_commence ».
Cinq réponses : assez pour ne pas juger sur un coup de chance, assez peu pour suivre un progrès récent.
"""
from collections import defaultdict

from evaluations.savoirs import reponses_par_savoir_faire

from .models import Exercice, ReponseExercice

FENETRE, MINIMUM, SEUIL_ACQUIS, SEUIL_FRAGILE = 5, 3, 0.8, 0.5
ETATS = ("pas_commence", "en_cours", "fragile", "acquis")


def etat(resultats):
    """L'état pour une liste de vrais/faux rangés du plus ancien au plus récent."""
    derniers = resultats[-FENETRE:]
    if not derniers:
        return "pas_commence"
    if len(derniers) >= MINIMUM:
        taux = sum(derniers) / len(derniers)
        if taux >= SEUIL_ACQUIS:
            return "acquis"
        if taux < SEUIL_FRAGILE:
            return "fragile"
    return "en_cours"


def _resultats(parcours, utilisateurs=None):
    """{utilisateur_id: {clé: [juste…]}} dans l'ordre du temps."""
    lignes = ReponseExercice.objects.filter(parcours=parcours, juste__isnull=False).exclude(savoir_faire="")
    if utilisateurs is not None:
        lignes = lignes.filter(utilisateur__in=utilisateurs)
    tout = [(u, cle, juste, date) for u, cle, juste, date in lignes.values_list("utilisateur_id", "savoir_faire", "juste", "cree_le")]
    tout += reponses_par_savoir_faire(parcours, utilisateurs)
    par_eleve = defaultdict(lambda: defaultdict(list))
    for u, cle, juste, _ in sorted(tout, key=lambda ligne: ligne[3]):
        par_eleve[u][cle].append(juste)
    return par_eleve


def _exercices_par_savoir(version):
    nombres = defaultdict(int)
    for cle in Exercice.objects.filter(version=version).exclude(savoir_faire="").values_list("savoir_faire", flat=True):
        nombres[cle] += 1
    return nombres


def maitrise_eleve(parcours, version, utilisateur):
    resultats = _resultats(parcours, [utilisateur]).get(utilisateur.id, {})
    nombres = _exercices_par_savoir(version)
    return [
        {"cle": s.cle, "titre": s.titre, "etat": etat(resultats.get(s.cle, [])), "reponses": len(resultats.get(s.cle, [])),
         "justes": sum(resultats.get(s.cle, [])), "exercices": nombres.get(s.cle, 0)}
        for s in version.savoir_faire.all()
    ]


def maitrise_classe(parcours, version, eleves):
    """Par savoir-faire : combien d'élèves dans chaque état, et la réussite de la classe."""
    eleves = list(eleves)
    par_eleve = _resultats(parcours, eleves)
    lignes = []
    for s in version.savoir_faire.all():
        compte = dict.fromkeys(ETATS, 0)
        justes = reponses = 0
        for e in eleves:
            r = par_eleve.get(e.id, {}).get(s.cle, [])
            compte[etat(r)] += 1
            justes += sum(r)
            reponses += len(r)
        lignes.append({"cle": s.cle, "titre": s.titre, **compte, "reponses": reponses,
                       "reussite": round(100 * justes / reponses) if reponses else None})
    return lignes


def maitrise_par_eleve(parcours, version, eleves):
    """Lot 38 : {élève_id: {état: nombre de savoir-faire}} pour la grille de suivi du prof."""
    eleves = list(eleves)
    par_eleve = _resultats(parcours, eleves)
    cles = list(version.savoir_faire.values_list("cle", flat=True))
    resultat = {}
    for e in eleves:
        compte = dict.fromkeys(ETATS, 0)
        for cle in cles:
            compte[etat(par_eleve.get(e.id, {}).get(cle, []))] += 1
        resultat[e.id] = compte
    return resultat
