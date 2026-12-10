"""Lot 16 : export des notes (CSV, Excel), objectif de la semaine et félicitations."""
import csv
import io
from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from openpyxl import load_workbook
from rest_framework.test import APIClient

from comptes.models import JournalAudit
from conftest import connecter
from contenus.exemple import paquet_exemple
from contenus.importation import importer_paquet
from contenus.models import Rattachement
from devoirs.models import Devoir, Rendu
from progression.models import Progression

pytestmark = pytest.mark.django_db


@pytest.fixture
def classe(admin, terminale, creer_eleve):
    v = importer_paquet(paquet_exemple(), par=admin)
    v.publier()
    Rattachement.objects.create(groupe=terminale, parcours=v.parcours, ouverture=Rattachement.Ouverture.TOUT)
    prof = creer_eleve(terminale, role="prof")
    e1, e2 = creer_eleve(terminale), creer_eleve(terminale)
    e2.prenom = "=HYPERLINK(\"http://x\")"   # un nom piégé ne doit jamais devenir une formule
    e2.save()
    maintenant = timezone.now()
    for i, (n1, n2) in enumerate([(Decimal(12), Decimal(8)), (Decimal(16), None)]):
        d = Devoir.objects.create(groupe=terminale, titre=f"Devoir {i + 1}", note_sur=20, cree_par=prof,
                                  date_limite=maintenant - timedelta(days=5 - i))
        Rendu.objects.create(devoir=d, eleve=e1, rendu_le=d.date_limite, note=n1, corrige_le=maintenant)
        if n2 is not None:
            Rendu.objects.create(devoir=d, eleve=e2, rendu_le=d.date_limite, note=n2, corrige_le=maintenant)
    return terminale, v, prof, e1, e2


def test_export_csv(classe):
    groupe, _, prof, e1, e2 = classe
    r = connecter(APIClient(), prof).get(f"/api/groupes/{groupe.id}/notes/csv/")
    assert r.status_code == 200 and r["Content-Type"].startswith("text/csv")
    assert "attachment" in r["Content-Disposition"]
    texte = r.content.decode("utf-8-sig")
    lignes = list(csv.reader(io.StringIO(texte), delimiter=";"))
    assert lignes[0][:2] == ["Nom", "Prénom"] and lignes[0][-1] == "Moyenne (sur 20)"
    par_prenom = {l[1]: l for l in lignes[1:]}
    assert par_prenom[e1.prenom][-1] == "14"                      # (12 + 16) / 2
    assert "'=HYPERLINK" in texte and ";=HYPERLINK" not in texte   # injection de formule neutralisée
    assert JournalAudit.objects.filter(action="notes_exportees").count() == 1


def test_export_excel(classe):
    groupe, _, prof, e1, _ = classe
    r = connecter(APIClient(), prof).get(f"/api/groupes/{groupe.id}/notes/xlsx/")
    assert r.status_code == 200
    feuille = load_workbook(io.BytesIO(r.content)).active
    valeurs = [[c.value for c in ligne] for ligne in feuille.iter_rows()]
    assert valeurs[0][0] == "Nom"
    ligne = next(v for v in valeurs if v[1] == e1.prenom)
    assert ligne[2:4] == [12, 16] and ligne[-1] == 14
    assert not any(isinstance(c.value, str) and c.value.startswith("=") for l in feuille.iter_rows() for c in l)


def test_export_reserve_au_prof_de_la_classe(classe, prepa, creer_eleve):
    groupe, _, _, e1, _ = classe
    assert connecter(APIClient(), e1).get(f"/api/groupes/{groupe.id}/notes/csv/").status_code == 404
    autre_prof = creer_eleve(prepa, role="prof")
    assert connecter(APIClient(), autre_prof).get(f"/api/groupes/{groupe.id}/notes/csv/").status_code == 404
    prof = classe[2]
    assert connecter(APIClient(), prof).get(f"/api/groupes/{groupe.id}/notes/pdf/").status_code == 404


def test_objectif_de_la_semaine(classe):
    groupe, v, _, e1, e2 = classe
    client = connecter(APIClient(), e1)
    url = f"/api/groupes/{groupe.id}/objectif/"
    assert client.get(url).data["etapes"] is None
    assert client.put(url, {"etapes": 0}, format="json").status_code == 400
    assert client.put(url, {"etapes": 51}, format="json").status_code == 400
    r = client.put(url, {"etapes": 2}, format="json")
    assert r.status_code == 200 and r.data["etapes"] == 2 and r.data["faites"] == 0 and not r.data["atteint"]
    cles = list(v.etapes.values_list("cle", flat=True))[:2]
    for cle in cles:
        Progression.objects.create(utilisateur=e1, parcours=v.parcours, cle_etape=cle, validee_le=timezone.now())
    r = client.get(url)
    assert r.data["faites"] == 2 and r.data["atteint"]
    t = client.get(f"/api/tableau-eleve/?groupe={groupe.id}").data
    assert t["objectif"]["atteint"] and any("objectif" in f["texte"].lower() for f in t["felicitations"])
    assert connecter(APIClient(), e2).get(url).data["etapes"] is None   # chacun le sien


def test_objectif_reserve_aux_eleves_de_la_classe(classe, prepa, creer_eleve):
    groupe, _, prof, _, _ = classe
    assert connecter(APIClient(), prof).put(f"/api/groupes/{groupe.id}/objectif/", {"etapes": 3}, format="json").status_code == 404
    autre = creer_eleve(prepa)
    assert connecter(APIClient(), autre).get(f"/api/groupes/{groupe.id}/objectif/").status_code == 404


def test_felicitations_meilleure_note(classe):
    groupe, _, _, e1, _ = classe
    t = connecter(APIClient(), e1).get(f"/api/tableau-eleve/?groupe={groupe.id}").data
    assert any("meilleure note" in f["texte"].lower() for f in t["felicitations"])   # 16 après 12
