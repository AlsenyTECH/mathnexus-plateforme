"""Lot 16 : export des notes d'une classe (CSV, Excel) et objectif de la semaine de l'élève.

Export : prof de la classe ou admin (hors périmètre : 404), noté au journal d'audit (données d'élèves qui
sortent de la plateforme). Toute cellule de texte qui commencerait par = + - @ (ou une tabulation) est
précédée d'une apostrophe : un nom piégé ne devient jamais une formule dans le tableur (injection CSV).
"""
import csv
import io
import unicodedata
from datetime import timedelta
from statistics import mean

from django.http import Http404, HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from comptes.models import JournalAudit
from contenus.acces import rattachements_lisibles
from devoirs.models import Devoir
from devoirs.regles import groupes_comme_eleve
from organisations.acces import groupes_enseignes
from progression.models import Progression

from .models import Objectif
from .vues import _eleves, _etats, _sur_20

DANGEREUX = ("=", "+", "-", "@", "\t", "\r")


def neutraliser(texte):
    texte = str(texte)
    return "'" + texte if texte.startswith(DANGEREUX) else texte


def arrondi(n):
    if n is None:
        return None
    n = round(n, 2)
    return int(n) if n == int(n) else n


def tableau_des_notes(groupe):
    """Lignes [nom, prénom, note sur 20 par devoir…, moyenne] ; l'en-tête d'abord."""
    maintenant = timezone.now()
    devoirs = list(Devoir.objects.filter(groupe=groupe).order_by("date_limite", "cree_le"))
    lignes = []
    for eleve in _eleves(groupe):
        notes = {d.id: _sur_20(d, e) for d, e in _etats(groupe, eleve, maintenant)}
        valeurs = [notes.get(d.id) for d in devoirs]
        presentes = [v for v in valeurs if v is not None]
        lignes.append([eleve.nom, eleve.prenom, *[arrondi(v) for v in valeurs], arrondi(mean(presentes)) if presentes else None])
    # On ne garde que les devoirs qui ont au moins une note.
    garder = [i for i in range(len(devoirs)) if any(l[2 + i] is not None for l in lignes)]
    entete = ["Nom", "Prénom", *[f"{devoirs[i].titre} ({timezone.localtime(devoirs[i].date_limite):%d/%m})" if devoirs[i].date_limite
                                  else devoirs[i].titre for i in garder], "Moyenne (sur 20)"]
    return [entete] + [[l[0], l[1], *[l[2 + i] for i in garder], l[-1]] for l in lignes]


def nom_de_fichier(groupe, extension):
    base = unicodedata.normalize("NFKD", groupe.nom).encode("ascii", "ignore").decode()
    base = "-".join("".join(c if c.isalnum() else " " for c in base).split()).lower() or "classe"
    return f"notes-{base}-{timezone.localdate():%Y-%m-%d}.{extension}"


class ExporterNotes(APIView):
    def get(self, request, pk, type):
        groupe = get_object_or_404(groupes_enseignes(request.user), pk=pk)
        if type not in ("csv", "xlsx"):
            raise Http404
        lignes = tableau_des_notes(groupe)
        if type == "csv":
            tampon = io.StringIO()
            ecrivain = csv.writer(tampon, delimiter=";")   # le point-virgule : ce qu'attend un Excel réglé en français
            for ligne in lignes:
                ecrivain.writerow(["" if v is None else str(v).replace(".", ",") if isinstance(v, float)
                                   else neutraliser(v) if isinstance(v, str) else v for v in ligne])
            reponse = HttpResponse("﻿" + tampon.getvalue(), content_type="text/csv; charset=utf-8")
        else:
            from openpyxl import Workbook
            from openpyxl.styles import Font

            classeur = Workbook()
            feuille = classeur.active
            feuille.title = "Notes"
            for ligne in lignes:
                feuille.append([neutraliser(v) if isinstance(v, str) else v for v in ligne])
            for cellule in feuille[1]:
                cellule.font = Font(bold=True)
            feuille.freeze_panes = "C2"
            tampon = io.BytesIO()
            classeur.save(tampon)
            reponse = HttpResponse(tampon.getvalue(),
                                   content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        reponse["Content-Disposition"] = f'attachment; filename="{nom_de_fichier(groupe, type)}"'
        JournalAudit.noter(request, "notes_exportees", groupe.id, format=type, eleves=len(lignes) - 1)
        return reponse


# --- Objectif de la semaine --------------------------------------------------------------------


def debut_de_semaine(maintenant=None):
    jour = timezone.localdate(maintenant)
    return jour - timedelta(days=jour.weekday())


def etat_objectif(eleve, groupe):
    lundi = debut_de_semaine()
    objectif = Objectif.objects.filter(eleve=eleve, groupe=groupe, semaine=lundi).first()
    parcours = [r.parcours_id for r in rattachements_lisibles(eleve, groupe)]
    depuis = timezone.make_aware(timezone.datetime.combine(lundi, timezone.datetime.min.time()))
    faites = Progression.objects.filter(utilisateur=eleve, parcours_id__in=parcours, validee_le__gte=depuis).count()
    etapes = objectif.etapes if objectif else None
    return {"semaine": lundi, "etapes": etapes, "faites": faites, "atteint": bool(etapes and faites >= etapes)}


class _Objectif(serializers.Serializer):
    etapes = serializers.IntegerField(min_value=1, max_value=50)


class ObjectifSemaine(APIView):
    """L'élève (et lui seul) se fixe un nombre d'étapes à valider cette semaine dans sa classe."""

    def _groupe(self, request, pk):
        return get_object_or_404(groupes_comme_eleve(request.user), pk=pk)

    def get(self, request, pk):
        return Response(etat_objectif(request.user, self._groupe(request, pk)))

    def put(self, request, pk):
        groupe = self._groupe(request, pk)
        s = _Objectif(data=request.data)
        s.is_valid(raise_exception=True)
        Objectif.objects.update_or_create(eleve=request.user, groupe=groupe, semaine=debut_de_semaine(),
                                          defaults={"etapes": s.validated_data["etapes"]})
        return Response(etat_objectif(request.user, groupe))


def felicitations(eleve, groupe, objectif, notes, maintenant):
    """Quelques encouragements simples, calculés à partir de ce qui est déjà enregistré."""
    messages = []
    if objectif["atteint"]:
        messages.append({"type": "objectif", "texte": f"Objectif de la semaine atteint : {objectif['faites']} leçons terminées. Bravo !"})
    if len(notes) >= 2 and notes[-1]["note"] > max(n["note"] for n in notes[:-1]):
        messages.append({"type": "note", "texte": f"Ta meilleure note jusqu'ici : {arrondi(notes[-1]['note'])}/20 en « {notes[-1]['titre']} »."})
    jours = set()
    for p in Progression.objects.filter(utilisateur=eleve, derniere_ouverture_le__gte=maintenant - timedelta(days=14)):
        jours.add(timezone.localdate(p.derniere_ouverture_le))
        if p.validee_le:
            jours.add(timezone.localdate(p.validee_le))
    suite, jour = 0, timezone.localdate(maintenant)
    while jour in jours:
        suite, jour = suite + 1, jour - timedelta(days=1)
    if suite >= 3:
        messages.append({"type": "regularite", "texte": f"{suite} jours de travail d'affilée : continue comme ça !"})
    return messages
