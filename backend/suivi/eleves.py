"""Lot 47 : le suivi de tous les élèves, toutes classes, et le journal d'un élève.

Rien n'est stocké : tout se lit dans ce qui est déjà enregistré (progression, tentatives, réponses aux exercices, rendus,
questions). Deux routes :
- `suivi-eleves/` : une ligne par élève (activité, avancement, moyenne, tendance), ceux qui décrochent en premier ;
- `suivi-eleves/<id>/` : son journal, du plus récent au plus ancien, et la courbe de ses notes.

Accès : l'admin et les profs, pour les élèves de leurs classes ; hors périmètre : 404. Un prof ne voit que le travail
fait dans les matières qu'il enseigne (lot 19). Les essais des profs (« voir comme un élève ») ne comptent jamais.

Les lectures se font par lots (une requête par sorte de données, pas par élève) : la page est relue chaque minute.
"""
from collections import defaultdict
from datetime import timedelta
from statistics import mean

from django.db.models import Max, Q
from django.http import Http404
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from contenus.models import Etape, Rattachement
from devoirs.models import Rendu
from evaluations.models import Tentative
from exercices.models import ReponseExercice
from organisations.acces import groupes_enseignes, matieres_enseignees
from organisations.models import Inscription
from progression.models import Progression
from seances.models import QuestionEleve

from .parcours import COMPTENT, _moyenne, _sur_20, _virgule

SEMAINE = timedelta(days=7)
MAX_EVENEMENTS = 500
ORDRE = {"jamais": 0, "inactif": 1, "semaine": 2, "aujourdhui": 3}


def _jours(request, defaut):
    try:
        return min(max(int(request.query_params.get("jours", defaut)), 1), 90)
    except ValueError:
        return defaut


def tendance(notes):
    """Les dernières notes (3 au plus) comparées à celles d'avant. Rien sous 4 notes ; 1 point d'écart compte."""
    if len(notes) < 4:
        return None
    n = 3 if len(notes) >= 6 else 2
    ecart = mean(notes[-n:]) - mean(notes[-2 * n:-n])
    return "hausse" if ecart >= 1 else "baisse" if ecart <= -1 else "stable"


class Perimetre:
    """Ce que le compte peut voir : ses classes, leurs élèves, et les parcours de ses matières."""

    def __init__(self, request):
        self.groupes = {g.id: g for g in groupes_enseignes(request.user).order_by("nom")}
        if not self.groupes:
            raise Http404
        self.classes = [{"id": str(g.id), "nom": g.nom} for g in self.groupes.values()]
        voulu = request.query_params.get("groupe")
        if voulu:
            self.groupes = {i: g for i, g in self.groupes.items() if str(i) == voulu}
            if not self.groupes:
                raise Http404
        matieres = {i: matieres_enseignees(request.user, g) for i, g in self.groupes.items()}
        self.rattachements = [
            r for r in Rattachement.objects.filter(groupe__in=self.groupes).select_related("parcours").order_by("ordre")
            if matieres[r.groupe_id] is None or r.parcours.matiere_id in matieres[r.groupe_id]
        ]
        self.choix = sorted({(r.parcours.titre, r.parcours.slug) for r in self.rattachements})
        slug = request.query_params.get("parcours")
        if slug:
            self.rattachements = [r for r in self.rattachements if r.parcours.slug == slug]
            if not self.rattachements:
                raise Http404
            self.groupes = {r.groupe_id: self.groupes[r.groupe_id] for r in self.rattachements}
        self.parcours = {r.parcours_id: r.parcours for r in self.rattachements}
        self.par_groupe = defaultdict(list)
        for r in self.rattachements:
            self.par_groupe[r.groupe_id].append(r.parcours)
        self.filtre_parcours = bool(slug)

        self.eleves, self.classes_de = {}, defaultdict(list)
        inscriptions = Inscription.objects.filter(
            groupe__in=self.groupes, role=Inscription.Role.ELEVE, statut=Inscription.Statut.VALIDEE,
        ).exclude(utilisateur=request.user).select_related("utilisateur").order_by("groupe__nom")
        for i in inscriptions:
            self.eleves[i.utilisateur_id] = i.utilisateur
            self.classes_de[i.utilisateur_id].append(i.groupe_id)

    def seulement(self, pk):
        if pk not in self.eleves:
            raise Http404
        self.eleves = {pk: self.eleves[pk]}

    def voit(self, eleve_id, parcours_id):
        """Le parcours est-il suivi dans une classe où l'élève est (et dans une matière du compte) ?"""
        return any(p.id == parcours_id for g in self.classes_de[eleve_id] for p in self.par_groupe[g])


class Travail:
    """Tout le travail des élèves du périmètre, lu une fois."""

    def __init__(self, perimetre):
        s, ids = perimetre, list(perimetre.eleves)
        self.progressions = [p for p in Progression.objects.filter(utilisateur__in=ids, parcours__in=s.parcours)
                             if s.voit(p.utilisateur_id, p.parcours_id)]
        dans_ses_classes = {"groupe__in": s.groupes, "parcours__in": s.parcours}
        self.tentatives = list(Tentative.objects.filter(utilisateur__in=ids, essai=False, **dans_ses_classes)
                               .select_related("evaluation").order_by("commencee_le"))
        self.reponses = list(ReponseExercice.objects.filter(utilisateur__in=ids, **dans_ses_classes)
                             .select_related("exercice__etape")
                             .only("utilisateur", "parcours", "juste", "cree_le", "exercice__etape__cle").order_by("cree_le"))
        rendus = Rendu.objects.filter(eleve__in=ids, devoir__groupe__in=s.groupes, rendu_le__isnull=False)
        # Un devoir libre (sans parcours) se voit dans la classe ; il sort de la page quand on filtre un parcours.
        permis = Q(devoir__parcours__in=s.parcours)
        if not s.filtre_parcours:
            permis |= Q(devoir__parcours__isnull=True)
        self.rendus = list(rendus.filter(permis).select_related("devoir").order_by("rendu_le"))
        self.questions = list(QuestionEleve.objects.filter(eleve__in=ids, **dans_ses_classes))
        # Le titre d'une étape vient de la version la plus récente qui la contient (clés stables). La version n'est
        # pas forcément publiée : une étape retirée depuis garde ainsi son titre dans le journal.
        self.titres, self.etapes = {}, defaultdict(set)
        for parcours, cle, titre, statut in (
            Etape.objects.filter(version__parcours__in=s.parcours).order_by("version__numero")
            .values_list("version__parcours", "cle", "titre", "version__statut")
        ):
            if statut != "brouillon":
                self.titres[(parcours, cle)] = titre
            if statut == "publiee":
                self.etapes[parcours].add(cle)

    def lecon(self, parcours_id, cle):
        titre = self.titres.get((parcours_id, cle))
        return f"la leçon « {titre} »" if titre else "une leçon"

    def courbes(self):
        """{élève : ses notes dans l'ordre}. Un test repassé compte une fois : la dernière tentative."""
        derniers = {}
        for t in self.tentatives:
            if t.terminee_le and t.evaluation.role in COMPTENT and t.total:
                derniers[(t.utilisateur_id, t.parcours_id, t.cle_evaluation)] = t
        points = defaultdict(list)
        for t in derniers.values():
            points[t.utilisateur_id].append({"le": t.terminee_le, "sur_20": _sur_20(t.score or 0, t.total), "source": t.evaluation.titre})
        for r in self.rendus:
            if r.note is not None and r.devoir.note_sur:
                points[r.eleve_id].append({"le": r.rendu_le, "sur_20": _sur_20(r.note, r.devoir.note_sur), "source": r.devoir.titre})
        for liste in points.values():
            liste.sort(key=lambda x: x["le"])
        return points


def _dernieres_activites(perimetre):
    """La dernière trace de chaque élève, quelle que soit la matière : une simple date."""
    dates = defaultdict(list)
    for u in perimetre.eleves.values():
        if u.last_login:
            dates[u.id].append(u.last_login)
    ids = list(perimetre.eleves)
    for modele, eleve, champ in (
        (Progression.objects, "utilisateur", "derniere_ouverture_le"), (Tentative.objects, "utilisateur", "commencee_le"),
        (Tentative.objects, "utilisateur", "terminee_le"), (ReponseExercice.objects, "utilisateur", "cree_le"),
        (Rendu.objects, "eleve", "rendu_le"),
    ):
        for pk, quand in modele.filter(**{f"{eleve}__in": ids}).order_by().values_list(eleve).annotate(m=Max(champ)):
            if quand:
                dates[pk].append(quand)
    return {pk: max(d) for pk, d in dates.items()}


def _etat(derniere, maintenant):
    if derniere is None:
        return "jamais"
    if timezone.localdate(derniere) == timezone.localdate(maintenant):
        return "aujourdhui"
    return "semaine" if maintenant - derniere <= SEMAINE else "inactif"


def _lignes(perimetre, travail, depuis, maintenant):
    activites = _dernieres_activites(perimetre)
    courbes = travail.courbes()
    validees = defaultdict(set)
    fait = defaultdict(lambda: {"lecons": 0, "tests": 0, "exercices": 0, "devoirs": 0})
    for p in travail.progressions:
        if p.validee_le:
            if p.cle_etape in travail.etapes[p.parcours_id]:
                validees[(p.utilisateur_id, p.parcours_id)].add(p.cle_etape)
            fait[p.utilisateur_id]["lecons"] += p.validee_le >= depuis
    for t in travail.tentatives:
        fait[t.utilisateur_id]["tests"] += bool(t.terminee_le and t.terminee_le >= depuis)
    for r in travail.reponses:
        fait[r.utilisateur_id]["exercices"] += r.cree_le >= depuis
    for r in travail.rendus:
        fait[r.eleve_id]["devoirs"] += r.rendu_le >= depuis

    lignes = []
    for e in perimetre.eleves.values():
        siens = {p.id: p for g in perimetre.classes_de[e.id] for p in perimetre.par_groupe[g]}
        notes = [x["sur_20"] for x in courbes[e.id]]
        derniere = activites.get(e.id)
        lignes.append({
            "id": str(e.id), "prenom": e.prenom, "nom": e.nom,
            "groupe": str(perimetre.classes_de[e.id][0]), "classes": [perimetre.groupes[g].nom for g in perimetre.classes_de[e.id]],
            "derniere_activite": derniere, "etat": _etat(derniere, maintenant),
            "parcours": [{"slug": p.slug, "titre": p.titre, "validees": len(validees[(e.id, p.id)]), "total": len(travail.etapes[p.id])}
                         for p in siens.values() if travail.etapes[p.id]],
            "fait": dict(fait[e.id]), "moyenne": _moyenne(notes), "tendance": tendance(notes),
        })
    # Ceux qui décrochent en premier, puis ceux dont les notes baissent, puis par nom.
    lignes.sort(key=lambda x: (ORDRE[x["etat"]], x["tendance"] != "baisse", x["nom"].casefold(), x["prenom"].casefold()))
    return lignes


class SuiviEleves(APIView):
    def get(self, request):
        maintenant = timezone.now()
        jours = _jours(request, 7)
        perimetre = Perimetre(request)
        lignes = _lignes(perimetre, Travail(perimetre), maintenant - timedelta(days=jours), maintenant)
        etats = [x["etat"] for x in lignes]
        return Response({
            "maintenant": maintenant, "jours": jours, "eleves": lignes,
            "chiffres": {
                "eleves": len(lignes), "aujourdhui": etats.count("aujourdhui"),
                "semaine": etats.count("aujourdhui") + etats.count("semaine"),
                "a_relancer": etats.count("inactif") + etats.count("jamais"),
            },
            "choix": {"classes": perimetre.classes, "parcours": [{"slug": s, "titre": t} for t, s in perimetre.choix]},
        })


def _pluriel(n, mot):
    return f"{n} {mot}{'s' if n > 1 else ''}"


def _evenements(perimetre, travail, depuis):
    """Le journal, du plus récent au plus ancien. Les exercices d'une même leçon et d'un même jour font une ligne."""
    lignes = []

    def noter(quand, genre, texte, parcours_id=None):
        if quand and quand >= depuis:
            p = perimetre.parcours.get(parcours_id)
            lignes.append({"quand": quand, "genre": genre, "texte": texte, "parcours": p.titre if p else ""})

    for p in travail.progressions:
        lecon = travail.lecon(p.parcours_id, p.cle_etape)
        noter(p.premiere_ouverture_le, "ouverture", f"A commencé {lecon}", p.parcours_id)
        noter(p.validee_le, "lecon", f"A terminé {lecon}", p.parcours_id)
        # Seule la dernière ouverture est enregistrée : on la montre si c'est un autre jour que les deux autres dates.
        connus = {timezone.localdate(d) for d in (p.premiere_ouverture_le, p.validee_le) if d}
        if timezone.localdate(p.derniere_ouverture_le) not in connus:
            noter(p.derniere_ouverture_le, "relecture", f"A rouvert {lecon}", p.parcours_id)
    for t in travail.tentatives:
        if t.terminee_le:
            note = f"{_virgule(_sur_20(t.score or 0, t.total))}/20" if t.total else "sans note"
            noter(t.terminee_le, "test", f"A fini le test « {t.evaluation.titre} » : {note}", t.parcours_id)
        else:
            noter(t.commencee_le, "test_en_cours", f"A commencé le test « {t.evaluation.titre} », pas encore fini", t.parcours_id)
    series = defaultdict(list)
    for r in travail.reponses:
        series[(r.parcours_id, r.exercice.etape.cle if r.exercice else None, timezone.localdate(r.cree_le))].append(r)
    for (parcours_id, cle, _), reponses in series.items():
        reussis = sum(r.juste is True for r in reponses)
        rates = sum(r.juste is False for r in reponses)
        detail = ", ".join(x for x in (_pluriel(reussis, "réussi") if reussis else "", _pluriel(rates, "raté") if rates else "") if x)
        noter(reponses[-1].cree_le, "exercices", f"A fait {_pluriel(len(reponses), 'exercice')}" + (f" de {travail.lecon(parcours_id, cle)}" if cle else "") + (f" : {detail}" if detail else ""), parcours_id)
    for r in travail.rendus:
        noter(r.rendu_le, "devoir", f"A rendu « {r.devoir.titre} »", r.devoir.parcours_id)
        if r.note is not None and r.devoir.note_sur:
            noter(r.corrige_le, "note", f"A reçu sa note de « {r.devoir.titre} » : {_virgule(_sur_20(r.note, r.devoir.note_sur))}/20", r.devoir.parcours_id)
    for q in travail.questions:
        noter(q.cree_le, "question", f"N’a pas compris {travail.lecon(q.parcours_id, q.cle_etape)}" + (f" : « {q.texte} »" if q.texte else ""), q.parcours_id)
    lignes.sort(key=lambda x: x["quand"], reverse=True)
    return lignes[:MAX_EVENEMENTS]


class JournalEleve(APIView):
    def get(self, request, pk):
        maintenant = timezone.now()
        jours = _jours(request, 30)
        perimetre = Perimetre(request)
        perimetre.seulement(pk)
        travail = Travail(perimetre)
        depuis = maintenant - timedelta(days=jours)
        siens = {p.slug for g in perimetre.classes_de[pk] for p in perimetre.par_groupe[g]}
        return Response({
            **_lignes(perimetre, travail, depuis, maintenant)[0], "jours": jours,
            "evenements": _evenements(perimetre, travail, depuis), "courbe": travail.courbes()[pk][-12:],
            "choix": {"parcours": [{"slug": s, "titre": t} for t, s in perimetre.choix if s in siens or perimetre.filtre_parcours]},
        })
