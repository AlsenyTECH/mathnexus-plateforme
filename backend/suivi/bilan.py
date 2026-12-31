"""Lot 52 : le message de bilan pour le parent, relu puis envoyé par le prof (WhatsApp).

Du texte simple, lisible sur un téléphone ; `*…*` met en gras dans WhatsApp. Le détail (leçons, tests, exercices,
savoir-faire) ne porte que sur les parcours travaillés pendant la période : les autres tiennent en une ligne, sinon le
message serait trop long. Rien n'est stocké. Seuls comptent les parcours de la classe, dans les matières du prof (lot 19).
"""
import unicodedata
from datetime import timedelta

from django.utils import timezone
from django.utils.formats import date_format

from contenus.acces import etat_etape, rattachements_lisibles
from evaluations.models import Evaluation, Tentative
from evaluations.savoirs import evaluations_echouees
from exercices.maitrise import maitrise_eleve
from exercices.models import ReponseExercice
from organisations.acces import matieres_enseignees
from progression.models import Progression

LECONS_CITEES = 5
SAVOIRS_CITES = 4


def pluriel(n, mot):
    return f"{n} {mot}{'s' if n > 1 else ''}"


def note(x):
    return f"{round(float(x), 1):g}".replace(".", ",")


def de(prenom):
    """« d'Awa », « de Moussa »."""
    initiale = unicodedata.normalize("NFD", prenom[:1]).lower()[:1]
    return f"d'{prenom}" if initiale and initiale in "aeiou" else f"de {prenom}"


def citer(titres, maximum=LECONS_CITEES):
    reste = len(titres) - maximum
    return " ; ".join(titres[:maximum]) + (f" ; et {pluriel(reste, 'autre')}" if reste > 0 else "")


class _Parcours:
    """Le travail d'un élève dans un parcours de la classe, sur la période."""

    def __init__(self, groupe, eleve, rattachement, debut):
        self.titre = rattachement.parcours.titre
        parcours = rattachement.parcours
        version = parcours.version_publiee()
        progres = {p.cle_etape: p for p in Progression.objects.filter(utilisateur=eleve, parcours=parcours)}
        echouees = evaluations_echouees(eleve, parcours)
        # Comme pour l'élève (lot 28) : un rattrapage ne compte que s'il est demandé ou déjà commencé.
        etapes = [e for e in version.etapes.order_by("ordre")
                  if not e.rattrapage_de or e.rattrapage_de in echouees or e.cle in progres]
        siennes = [(e, progres[e.cle]) for e in etapes if e.cle in progres]
        self.total = len(etapes)
        self.validees = sum(bool(p.validee_le) for _, p in siennes)
        self.terminees = [e.titre for e, p in siennes if p.validee_le and p.validee_le >= debut]
        self.en_cours = [e.titre for e, p in siennes if not p.validee_le and p.derniere_ouverture_le >= debut]

        # La dernière tentative de chaque test ; le test d'entrée est un diagnostic, pas une note à montrer.
        self.tests = {}
        miens = {"utilisateur": eleve, "groupe": groupe, "parcours": parcours}
        for t in Tentative.objects.filter(**miens, essai=False, terminee_le__gte=debut).exclude(
            evaluation__role=Evaluation.Role.ENTREE,
        ).select_related("evaluation").order_by("terminee_le"):
            essais = self.tests.get(t.cle_evaluation, (None, 0))[1]
            self.tests[t.cle_evaluation] = (t, essais + 1)
        # Un exercice refait compte une fois : sa dernière réponse.
        self.exercices = dict(ReponseExercice.objects.filter(**miens, cree_le__gte=debut).order_by("cree_le").values_list("cle_exercice", "juste"))

        relu = any(p.derniere_ouverture_le >= debut for p in progres.values())
        self.travaille = bool(self.terminees or self.en_cours or self.tests or self.exercices or relu)
        self.commence = bool(progres or self.travaille
                             or Tentative.objects.filter(**miens, essai=False).exists()
                             or ReponseExercice.objects.filter(**miens).exists())
        self.savoirs = maitrise_eleve(parcours, version, eleve) if self.travaille else []
        self.suivante = None
        if self.travaille:
            ouvertes = rattachement.cles_ouvertes()
            for e in etapes:
                p = progres.get(e.cle)
                if p is None and etat_etape(eleve, groupe, rattachement, e, privilegie=False, cles_ouvertes=ouvertes)[1]:
                    self.suivante = e.titre
                    break

    def lignes(self):
        lignes = [f"*{self.titre}* : {self.validees}/{self.total}"]
        if self.terminees:
            lignes.append(f"• Terminé : {citer(self.terminees)}")
        if self.en_cours:
            lignes.append(f"• En cours : {citer(self.en_cours)}")
        for t, essais in self.tests.values():
            if t.total:
                lignes.append(f"• Test « {t.evaluation.titre} » : {note(20 * (t.score or 0) / t.total)}/20" + (f" ({essais} essais)" if essais > 1 else ""))
        if self.exercices:
            reussis = sum(j is True for j in self.exercices.values())
            lignes.append(f"• Exercices : {pluriel(len(self.exercices), 'fait')}, {pluriel(reussis, 'réussi')}")
        for etat, debut in (("acquis", "Sait faire"), ("fragile", "À retravailler")):
            titres = [s["titre"] for s in self.savoirs if s["etat"] == etat]
            if titres:
                lignes.append(f"• {debut} : {citer(titres, SAVOIRS_CITES)}")
        if self.suivante:
            lignes.append(f"• À suivre : {self.suivante}")
        return lignes


def _parcours(prof, groupe, eleve, debut):
    matieres = matieres_enseignees(prof, groupe)
    lisibles = rattachements_lisibles(eleve, groupe)
    if matieres is not None:
        lisibles = lisibles.filter(parcours__matiere__in=matieres)
    return [_Parcours(groupe, eleve, r, debut) for r in lisibles.order_by("ordre")]


def _bloc_parcours(parcours, periode):
    if not parcours:
        return []
    validees, total = sum(p.validees for p in parcours), sum(p.total for p in parcours)
    recentes = sum(len(p.terminees) for p in parcours)
    if not validees:
        blocs = [[f"*Parcours* : aucune leçon terminée pour l'instant, sur {total}."]]
    else:
        debut = f"*Parcours* : {pluriel(validees, 'leçon')} {'terminées' if validees > 1 else 'terminée'} sur {total}"
        blocs = [[f"{debut}, dont {recentes} {periode}." if recentes else f"{debut}, aucune {periode}."]]
    blocs += [p.lignes() for p in parcours if p.travaille]
    en_pause = [f"*{p.titre}* : {p.validees}/{p.total}, pas travaillé {periode}" for p in parcours if p.commence and not p.travaille]
    if en_pause:
        blocs.append(en_pause)
    jamais = [p.titre for p in parcours if not p.commence]
    if jamais:
        blocs.append([f"*Pas encore commencé{'s' if len(jamais) > 1 else ''}* : {' ; '.join(jamais)}"])
    return blocs


def rediger(prof, groupe, eleve, jours, maintenant, *, travaux, faits, retards, notes, maitrisees, derniere_activite):
    """(le message, le nombre de leçons terminées pendant la période)."""
    periode = f"ces {jours} derniers jours" if jours > 1 else "ce dernier jour"
    parcours = _parcours(prof, groupe, eleve, maintenant - timedelta(days=jours))
    travail = ["Aucun travail à rendre sur cette période."] if not travaux else [
        f"*Travail donné* : {pluriel(faits, 'fait')} sur {travaux}"
        + (f", {len(retards)} en retard ({citer(retards)})" if retards else "") + "."]
    if notes:
        moyenne = f" (moyenne {note(sum(n for _, n in notes) / len(notes))}/20)" if len(notes) > 1 else ""
        travail.append("*Notes* : " + citer([f"{titre} : {note(n)}/20" for titre, n in notes], 6) + moyenne + ".")
    if maitrisees:
        travail.append(f"*Erreurs corrigées et maîtrisées* : {maitrisees}.")
    fin = (f"Dernière activité : {date_format(timezone.localtime(derniere_activite), 'l j F')}." if derniere_activite
           else "Pas encore d'activité sur la plateforme.")
    blocs = [
        [f"Bonjour, voici le bilan des {jours} derniers jours {de(eleve.prenom)} ({groupe.nom})."],
        travail, *_bloc_parcours(parcours, periode), [fin, "Mathnexus"],
    ]
    return "\n\n".join("\n".join(b) for b in blocs), sum(len(p.terminees) for p in parcours)
