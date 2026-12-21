"""Lot 38 : le suivi d'un parcours dans une classe, pour le prof de la matière (et l'admin).

Une seule route, relue toutes les 15 s par la page tant qu'elle est ouverte (même méthode que la séance en direct du
lot 15 : pas de WebSocket). Rien n'est stocké : tout se calcule à partir de la progression, des tentatives (jamais les
essais des profs), des rendus corrigés et des réponses aux exercices. Hors périmètre : 404.

Ce que la page montre :
- la grille élèves × étapes : état de chaque étape et notes de ses tests (sur 20) ;
- par élève : moyennes des tests et des devoirs, maîtrise des savoir-faire, courbe de ses notes, présence ;
- la classe : moyenne et avancement semaine par semaine (8 semaines) ;
- « en ce moment » : ce qui s'est passé dans la classe depuis 24 h.
"""
from collections import defaultdict
from datetime import timedelta
from statistics import mean

from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from contenus.acces import est_prof_ou_admin
from contenus.vues import _contexte
from devoirs.models import Rendu
from evaluations.models import Evaluation, Tentative
from evaluations.savoirs import evaluations_echouees
from exercices.maitrise import maitrise_par_eleve
from organisations.acces import groupes_enseignes
from progression.models import Progression

from .vues import _eleves

EN_LIGNE = timedelta(minutes=5)
FIL = timedelta(hours=24)
SEMAINES = 8
COMPTENT = (Evaluation.Role.SORTIE, Evaluation.Role.EVALUATION)   # le test d'entrée est un diagnostic : hors moyennes


def _sur_20(score, total):
    return round(20 * float(score) / float(total), 2) if total else None


def _virgule(x):
    return f"{round(x, 1):g}".replace(".", ",")


def _moyenne(valeurs):
    valeurs = [v for v in valeurs if v is not None]
    return round(mean(valeurs), 2) if valeurs else None


class SuiviParcours(APIView):
    def get(self, request, pk, slug):
        groupe = get_object_or_404(groupes_enseignes(request.user), pk=pk)
        _, rattachement, version = _contexte(request, pk, slug)
        parcours = rattachement.parcours
        if version is None or not est_prof_ou_admin(request.user, groupe, parcours):
            raise Http404
        maintenant = timezone.now()
        eleves = list(_eleves(groupe))
        ids = [e.id for e in eleves]

        etapes = list(version.etapes.select_related("partie").order_by("ordre"))
        evaluations = defaultdict(list)
        titres = {}
        for ev in Evaluation.objects.filter(version=version).order_by("cle"):
            evaluations[ev.etape_id].append(ev)
            titres[ev.cle] = ev.titre

        progressions = defaultdict(dict)
        for p in Progression.objects.filter(parcours=parcours, utilisateur_id__in=ids):
            progressions[p.utilisateur_id][p.cle_etape] = p
        tentatives = list(Tentative.objects.filter(
            groupe=groupe, parcours=parcours, utilisateur_id__in=ids, essai=False,
        ).select_related("evaluation").order_by("commencee_le"))
        terminees = [t for t in tentatives if t.terminee_le]
        rendus = list(Rendu.objects.filter(
            devoir__groupe=groupe, devoir__parcours=parcours, eleve_id__in=ids, note__isnull=False,
        ).select_related("devoir"))
        maitrise = maitrise_par_eleve(parcours, version, eleves)

        # Notes : la dernière tentative terminée de chaque élève à chaque évaluation (clé stable).
        derniere = {}
        nombre = defaultdict(int)
        for t in terminees:
            derniere[(t.utilisateur_id, t.cle_evaluation)] = t
            nombre[(t.utilisateur_id, t.cle_evaluation)] += 1

        lignes = []
        for e in eleves:
            progres = progressions.get(e.id, {})
            echouees = evaluations_echouees(e, parcours)
            cases = {}
            for et in etapes:
                p = progres.get(et.cle)
                etat = "validee" if p and p.validee_le else "en_cours" if p else "pas_commencee"
                if etat != "validee" and et.rattrapage_de and et.rattrapage_de in echouees:
                    etat = "rattrapage"
                notes = []
                for ev in evaluations.get(et.id, []):
                    t = derniere.get((e.id, ev.cle))
                    if t:
                        notes.append({"cle": ev.cle, "titre": ev.titre, "role": ev.role, "sur_20": _sur_20(t.score, t.total),
                                      "reussie": t.reussie, "tentatives": nombre[(e.id, ev.cle)], "le": t.terminee_le})
                cases[et.cle] = {"etat": etat, "notes": notes}
            tests = [n["sur_20"] for c in cases.values() for n in c["notes"] if n["role"] in COMPTENT]
            devoirs = [_sur_20(r.note, r.devoir.note_sur) for r in rendus if r.eleve_id == e.id]
            courbe = sorted(
                [{"le": t.terminee_le, "sur_20": _sur_20(t.score, t.total), "source": t.evaluation.titre}
                 for t in terminees if t.utilisateur_id == e.id and t.evaluation.role in COMPTENT]
                + [{"le": r.rendu_le or r.corrige_le, "sur_20": _sur_20(r.note, r.devoir.note_sur), "source": r.devoir.titre}
                   for r in rendus if r.eleve_id == e.id],
                key=lambda x: x["le"],
            )[-12:]
            activites = [p.derniere_ouverture_le for p in progres.values()] + [
                t.terminee_le or t.commencee_le for t in tentatives if t.utilisateur_id == e.id]
            activite = max(activites, default=None)
            lignes.append({
                "id": str(e.id), "prenom": e.prenom, "nom": e.nom, "derniere_activite": activite,
                "en_ligne": bool(activite and maintenant - activite <= EN_LIGNE),
                "validees": sum(1 for c in cases.values() if c["etat"] == "validee"),
                "cases": cases, "moyenne_tests": _moyenne(tests), "moyenne_devoirs": _moyenne(devoirs),
                "maitrise": maitrise.get(e.id, {}), "courbe": courbe,
            })

        colonnes = []
        for et in etapes:
            notes = [n["sur_20"] for ligne in lignes for n in ligne["cases"][et.cle]["notes"] if n["role"] in COMPTENT]
            colonnes.append({
                "cle": et.cle, "titre": et.titre, "partie": et.partie.titre, "rattrapage": bool(et.rattrapage_de),
                "evaluations": [{"cle": ev.cle, "titre": ev.titre, "role": ev.role} for ev in evaluations.get(et.id, [])],
                "validees": sum(1 for ligne in lignes if ligne["cases"][et.cle]["etat"] == "validee"),
                "moyenne": _moyenne(notes),
            })

        return Response({
            "maintenant": maintenant, "etapes": colonnes, "eleves": lignes,
            "classe": _evolution(maintenant, lignes, progressions, len(eleves)),
            "en_ce_moment": _fil(maintenant, eleves, progressions, tentatives, rendus, {et.cle: et.titre for et in etapes}),
        })


def _evolution(maintenant, lignes, progressions, effectif):
    """Semaine par semaine (lundi → dimanche, la dernière est la semaine en cours) : moyenne des notes du parcours
    et nombre moyen d'étapes validées par élève à la fin de la semaine."""
    lundi = timezone.localtime(maintenant).replace(hour=0, minute=0, second=0, microsecond=0)
    lundi -= timedelta(days=lundi.weekday())
    validations = [p.validee_le for par_eleve in progressions.values() for p in par_eleve.values() if p.validee_le]
    points = [x for ligne in lignes for x in ligne["courbe"]]
    semaines = []
    for i in range(SEMAINES - 1, -1, -1):
        debut = lundi - timedelta(weeks=i)
        fin = debut + timedelta(weeks=1)
        semaines.append({
            "debut": debut.date(),
            "moyenne": _moyenne([x["sur_20"] for x in points if debut <= x["le"] < fin]),
            "etapes_validees": round(sum(1 for v in validations if v < fin) / effectif, 2) if effectif else 0,
        })
    return {"semaines": semaines, "moyenne": _moyenne([x["sur_20"] for x in points])}


def _fil(maintenant, eleves, progressions, tentatives, rendus, etapes):
    """Ce qui s'est passé depuis 24 h, du plus récent au plus ancien (20 au plus)."""
    depuis = maintenant - FIL
    noms = {e.id: f"{e.prenom} {e.nom}" for e in eleves}
    fil = []
    for u, par_cle in progressions.items():
        for cle, p in par_cle.items():
            titre = etapes.get(cle)
            if not titre:
                continue
            if p.validee_le and p.validee_le >= depuis:
                fil.append((p.validee_le, u, "validation", f"a validé « {titre} »"))
            if p.premiere_ouverture_le >= depuis:
                fil.append((p.premiere_ouverture_le, u, "ouverture", f"a commencé « {titre} »"))
    for t in tentatives:
        if t.terminee_le and t.terminee_le >= depuis:
            fil.append((t.terminee_le, t.utilisateur_id, "test",
                        f"a fini « {t.evaluation.titre} » : {_virgule(_sur_20(t.score, t.total))}/20"))
        elif not t.terminee_le and t.commencee_le >= depuis:
            fil.append((t.commencee_le, t.utilisateur_id, "test_en_cours", f"passe « {t.evaluation.titre} »"))
    for r in rendus:
        if r.corrige_le and r.corrige_le >= depuis:
            fil.append((r.corrige_le, r.eleve_id, "devoir",
                        f"a reçu sa note de « {r.devoir.titre} » : {_virgule(_sur_20(r.note, r.devoir.note_sur))}/20"))
    fil.sort(key=lambda x: x[0], reverse=True)
    return [{"quand": q, "eleve": noms.get(u, ""), "type": genre, "texte": texte} for q, u, genre, texte in fil[:20]]
