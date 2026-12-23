"""Tableaux de bord (lot 14, maquette TableauEleve et TableauProf) et vue « Aujourd'hui » du prof.

Rien n'est stocké : tout se calcule à la demande à partir des devoirs, des rendus, des tentatives (sauf les
essais des profs), de la progression et du carnet d'erreurs. Accès : l'élève ne voit que lui-même dans sa
classe ; le prof, ses classes (hors périmètre : 404).
"""
import re
from datetime import timedelta
from statistics import mean

from django.db.models import Count, Q, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from devoirs.models import Devoir, Rendu
from devoirs.regles import groupes_comme_eleve
from evaluations import carnet as regles_carnet
from evaluations.models import EntreeCarnet, Reponse, Tentative
from organisations.acces import groupes_enseignes
from progression.models import Progression

from .vues import _derniere_activite, _eleves, _etats, _progression, _sur_20

SEMAINE = timedelta(days=7)


def texte_court(html, n=120):
    t = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html or "")).strip()
    return t if len(t) <= n else t[: n - 1] + "…"


def sur_20(valeur):
    """12.0 → « 12/20 », 12.35 → « 12,4/20 »."""
    v = round(valeur, 1)
    return (f"{v:.0f}" if v == int(v) else f"{v:.1f}".replace(".", ",")) + "/20"


def duree_lisible(secondes):
    h, m = divmod(int(secondes) // 60, 60)
    return f"{h} h {m:02d}" if h else f"{m} min"


def initiales(u):
    return f"{(u.prenom or ' ')[0]}{(u.nom or ' ')[0]}".upper()


# --- L'élève ------------------------------------------------------------------------------


class TableauEleve(APIView):
    def get(self, request):
        groupe = get_object_or_404(groupes_comme_eleve(request.user), pk=request.query_params.get("groupe"))
        eleve, maintenant = request.user, timezone.now()
        etats = _etats(groupe, eleve, maintenant)
        regles_carnet.synchroniser(eleve)

        notes = []
        for d, e in etats:
            n = _sur_20(d, e)
            if n is not None:
                notes.append({"devoir": str(d.id), "titre": d.titre, "chapitre": d.parcours.titre if d.parcours_id else "",
                              "date": e["rendu_le"] or d.date_limite, "note": round(n, 2)})
        notes.sort(key=lambda x: x["date"] or maintenant)
        devoirs_notes = [x["devoir"] for x in notes]
        notes_classe = [20 * float(r.note) / float(r.devoir.note_sur) for r in
                        Rendu.objects.filter(devoir_id__in=devoirs_notes, note__isnull=False).select_related("devoir")]

        progression = _progression(groupe, eleve)
        validees = sum(p["validees"] for p in progression)
        total = sum(p["total"] for p in progression)
        cette_semaine = Progression.objects.filter(utilisateur=eleve, validee_le__gte=maintenant - SEMAINE).count()
        tentatives = Tentative.objects.filter(utilisateur=eleve, groupe=groupe, essai=False, terminee_le__isnull=False,
                                              terminee_le__gte=maintenant - timedelta(days=30))
        taux = [float(t.score or 0) / float(t.total) for t in tentatives if t.total]
        temps_eval = (Reponse.objects.filter(tentative__utilisateur=eleve, tentative__groupe=groupe,
                                             derniere_reponse_le__gte=maintenant - SEMAINE)
                      .aggregate(s=Sum("temps_ms"))["s"] or 0) / 1000
        dues = regles_carnet.a_revoir(eleve, groupe, maintenant).count()

        from .outils import etat_objectif, felicitations

        objectif = etat_objectif(eleve, groupe)
        faibles = []
        for entree in (EntreeCarnet.objects.filter(utilisateur=eleve, groupe=groupe, maitrisee_le__isnull=True)
                       .select_related("question__evaluation").order_by("a_revoir_le")[:5]):
            faibles.append({"id": str(entree.id), "notion": texte_court(entree.question.enonce, 90),
                            "source": entree.question.evaluation.titre, "revisions": entree.revisions,
                            "a_revoir_le": entree.a_revoir_le})
        return Response({
            "indicateurs": [
                {"nom": "Leçons terminées", "valeur": f"{validees} / {total}", "note": f"+{cette_semaine} cette semaine"},
                {"nom": "Réussite aux évaluations", "valeur": f"{round(100 * mean(taux))} %" if taux else "—",
                 "note": f"sur {len(taux)} tentative{'s' if len(taux) > 1 else ''} en un mois" if taux else "Pas encore d'évaluation"},
                {"nom": "Temps de travail cette semaine", "valeur": duree_lisible(temps_eval), "note": "Temps passé sur les évaluations"},
                {"nom": "Révisions dues aujourd’hui", "valeur": str(dues), "note": "Questions de ton carnet"},
            ],
            "travail": [
                {"id": str(d.id), "titre": d.titre, "type": d.type, "duree_min": d.duree_min, "date_limite": d.date_limite,
                 "statut": e["statut"], "chapitre": d.parcours.titre if d.parcours_id else ""}
                for d, e in sorted(etats, key=lambda x: x[0].date_limite or maintenant) if e["statut"] in ("a_faire", "en_retard")
            ],
            "notes": notes[-8:],
            "moyenne_classe": round(mean(notes_classe), 2) if notes_classe else None,
            "chapitres": [{"slug": p["slug"], "titre": p["titre"], "pct": round(100 * p["validees"] / p["total"]) if p["total"] else 0}
                          for p in progression],
            "points_faibles": faibles,
            "objectif": objectif,
            "felicitations": felicitations(eleve, groupe, objectif, notes, maintenant),
        })


# --- Le prof -------------------------------------------------------------------------------


def eleves_a_suivre(groupe, eleves, maintenant):
    resultat = []
    for e in eleves:
        raisons = []
        etats = _etats(groupe, e, maintenant)
        retard = sum(x["statut"] == "en_retard" for _, x in etats)
        if retard:
            raisons.append(f"{retard} devoir{'s' if retard > 1 else ''} non rendu{'s' if retard > 1 else ''}")
        notes = [n for n in (_sur_20(d, x) for d, x in sorted(etats, key=lambda y: y[0].date_limite or maintenant)) if n is not None]
        if len(notes) >= 4:
            avant, apres = mean(notes[-6:-3] or notes[:-3]), mean(notes[-3:])
            if avant - apres >= 2:
                raisons.append(f"Moyenne passée de {avant:.1f} à {apres:.1f}".replace(".", ","))
        derniere = _derniere_activite(e)
        if derniere is None or maintenant - derniere > SEMAINE:
            raisons.append(f"Aucune activité depuis {(maintenant - derniere).days} jours" if derniere else "Aucune activité")
        dues = regles_carnet.a_revoir(e, groupe, maintenant).count()
        if dues >= 10:
            raisons.append(f"{dues} questions en attente dans son carnet")
        if raisons:
            resultat.append({"eleve": str(e.id), "nom": f"{e.prenom} {e.nom}", "initiales": initiales(e), "raisons": raisons})
    return resultat


class TableauProf(APIView):
    def get(self, request, pk):
        groupe = get_object_or_404(groupes_enseignes(request.user), pk=pk)
        maintenant = timezone.now()
        eleves = list(_eleves(groupe))
        ids = [e.id for e in eleves]
        rendus = Rendu.objects.filter(devoir__groupe=groupe, eleve_id__in=ids).select_related("devoir", "eleve")
        a_corriger = sorted((r for r in rendus if r.rendu_le and not r.corrige_le), key=lambda r: r.rendu_le)
        devoirs = Devoir.objects.filter(groupe=groupe).select_related("parcours").order_by("-date_limite")

        resultats, moyennes = [], []
        for d in devoirs:
            notes = [20 * float(r.note) / float(d.note_sur) for r in rendus if r.devoir_id == d.id and r.note is not None]
            if not notes:
                continue
            concernes = 1 if d.eleve_id else len(eleves)
            nb_rendus = sum(1 for r in rendus if r.devoir_id == d.id and r.rendu_le)
            resultats.append({"devoir": str(d.id), "titre": d.titre, "chapitre": d.parcours.titre if d.parcours_id else "",
                              "date": d.date_limite, "rendus": f"{nb_rendus}/{concernes}",
                              "moyenne": round(mean(notes), 2), "min": round(min(notes), 2), "max": round(max(notes), 2)})
            moyennes.extend(notes if len(resultats) <= 4 else [])
        dus = [r for r in rendus if r.rendu_le and r.devoir.date_limite and r.devoir.date_limite <= maintenant]
        a_temps = [r for r in dus if r.rendu_le <= r.devoir.date_limite]

        questions = (Reponse.objects.filter(tentative__groupe=groupe, tentative__utilisateur_id__in=ids, tentative__essai=False,
                                            tentative__terminee_le__isnull=False)
                     .values("question_id", "question__enonce", "question__evaluation__titre")
                     .annotate(total=Count("id"), ratees=Count("id", filter=Q(juste=False)))
                     .filter(total__gte=2, ratees__gt=0))
        questions = sorted(questions, key=lambda q: q["ratees"] / q["total"], reverse=True)[:5]
        suivre = eleves_a_suivre(groupe, eleves, maintenant)
        plus_ancienne = a_corriger[0].rendu_le if a_corriger else None
        return Response({
            "indicateurs": [
                {"nom": "Copies à corriger", "valeur": str(len(a_corriger)),
                 "note": f"La plus ancienne : {timezone.localtime(plus_ancienne):%d/%m à %H h %M}" if plus_ancienne else "Rien en attente"},
                {"nom": "Moyenne de la classe", "valeur": sur_20(mean(moyennes)) if moyennes else "—",
                 "note": "Sur les 4 derniers devoirs notés"},
                {"nom": "Devoirs rendus à temps", "valeur": f"{round(100 * len(a_temps) / len(dus))} %" if dus else "—",
                 "note": f"{len(a_temps)} rendus à l'heure sur {len(dus)}"},
                {"nom": "Élèves à suivre", "valeur": str(len(suivre)), "note": "Retards, moyenne en baisse, inactivité"},
            ],
            "a_corriger": [{"devoir_id": str(r.devoir_id), "devoir": r.devoir.titre, "eleve_id": str(r.eleve_id),
                            "eleve": f"{r.eleve.prenom} {r.eleve.nom}", "initiales": initiales(r.eleve), "rendu_le": r.rendu_le}
                           for r in a_corriger[:6]],
            "resultats": resultats[:10],
            "questions": [{"texte": texte_court(q["question__enonce"]), "source": q["question__evaluation__titre"],
                           "pct": round(100 * q["ratees"] / q["total"]), "reponses": q["total"]} for q in questions],
            "eleves_a_suivre": suivre,
        })


class Aujourdhui(APIView):
    """La vue « Aujourd'hui » du prof : copies à corriger, questions d'élèves, élèves décrochés, toutes classes."""

    def get(self, request):
        maintenant = timezone.now()
        classes, decroches, copies = [], [], 0
        for g in groupes_enseignes(request.user).order_by("nom"):
            eleves = list(_eleves(g))
            n = Rendu.objects.filter(devoir__groupe=g, eleve__in=eleves, rendu_le__isnull=False, corrige_le__isnull=True).count()
            copies += n
            classes.append({"id": str(g.id), "nom": g.nom, "copies": n, "eleves": len(eleves)})
            for e in eleves:
                derniere = _derniere_activite(e)
                if derniere is None or maintenant - derniere > SEMAINE:
                    decroches.append({"eleve": str(e.id), "nom": f"{e.prenom} {e.nom}", "classe": g.nom, "groupe": str(g.id),
                                      "derniere_activite": derniere})
        return Response({"copies": copies, "classes": classes, "decroches": decroches[:20], "questions": questions_ouvertes(request.user)})


def questions_ouvertes(utilisateur):
    """Les « Je ne comprends pas » sans réponse (lot 15) ; liste vide tant que le module n'existe pas."""
    try:
        from seances.questions import questions_ouvertes_pour
    except ImportError:
        return []
    return questions_ouvertes_pour(utilisateur)
