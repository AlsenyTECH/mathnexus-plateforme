"""Lot 14 : tableaux de bord élève et prof, vue « Aujourd'hui » — tout calculé à partir des données enregistrées."""
from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from conftest import connecter
from contenus.exemple import paquet_exemple
from contenus.importation import importer_paquet
from contenus.models import Rattachement
from devoirs.models import Devoir, Rendu

pytestmark = pytest.mark.django_db


@pytest.fixture
def classe(admin, terminale, creer_eleve):
    v = importer_paquet(paquet_exemple(), par=admin)
    v.publier()
    Rattachement.objects.create(groupe=terminale, parcours=v.parcours, ouverture=Rattachement.Ouverture.TOUT)
    prof = creer_eleve(terminale, role="prof")
    e1, e2 = creer_eleve(terminale), creer_eleve(terminale)
    maintenant = timezone.now()
    for i, (n1, n2) in enumerate([(Decimal(12), Decimal(8)), (Decimal(16), None)]):
        d = Devoir.objects.create(groupe=terminale, titre=f"Devoir {i + 1}", note_sur=20, cree_par=prof,
                                  date_limite=maintenant - timedelta(days=5 - i))
        Rendu.objects.create(devoir=d, eleve=e1, rendu_le=d.date_limite - timedelta(hours=1), note=n1, corrige_le=maintenant)
        if n2 is not None:
            Rendu.objects.create(devoir=d, eleve=e2, rendu_le=d.date_limite + timedelta(hours=3), note=n2, corrige_le=maintenant)
    a_corriger = Devoir.objects.create(groupe=terminale, titre="Devoir 3", cree_par=prof, date_limite=maintenant + timedelta(days=2))
    Rendu.objects.create(devoir=a_corriger, eleve=e2, rendu_le=maintenant - timedelta(hours=2))
    return terminale, v, prof, e1, e2


def test_tableau_eleve(classe):
    groupe, v, prof, e1, e2 = classe
    c = connecter(APIClient(), e1)
    r = c.get(f"/api/tableau-eleve/?groupe={groupe.id}")
    assert r.status_code == 200
    t = r.data
    noms = [k["nom"] for k in t["indicateurs"]]
    assert noms == ["Leçons terminées", "Réussite aux évaluations", "Temps de travail cette semaine", "Révisions dues aujourd’hui"]
    assert [n["note"] for n in t["notes"]] == [12.0, 16.0]                       # sur 20, dans l'ordre
    assert t["moyenne_classe"] == pytest.approx((12 + 8 + 16) / 3, 0.01)
    assert t["travail"][0]["titre"] == "Devoir 3"
    assert t["chapitres"][0]["titre"] == v.parcours.titre
    assert t["points_faibles"] == []


def test_tableau_eleve_reserve_a_l_eleve_de_la_classe(classe, prepa, creer_eleve):
    groupe, *_ = classe
    autre = connecter(APIClient(), creer_eleve(prepa))
    assert autre.get(f"/api/tableau-eleve/?groupe={groupe.id}").status_code == 404


def test_tableau_prof(classe):
    groupe, v, prof, e1, e2 = classe
    c = connecter(APIClient(), prof)
    r = c.get(f"/api/groupes/{groupe.id}/tableau-prof/")
    assert r.status_code == 200
    t = r.data
    k = {x["nom"]: x for x in t["indicateurs"]}
    assert k["Copies à corriger"]["valeur"] == "1"
    assert k["Moyenne de la classe"]["valeur"] == "12/20"
    assert k["Devoirs rendus à temps"]["valeur"] == "67 %"                    # 2 à l'heure sur 3 rendus dus
    assert t["a_corriger"][0]["devoir"] == "Devoir 3"
    res = {x["titre"]: x for x in t["resultats"]}
    assert res["Devoir 1"]["rendus"] == "2/2" and res["Devoir 1"]["moyenne"] == 10 and res["Devoir 1"]["min"] == 8
    assert res["Devoir 2"]["rendus"] == "1/2"
    assert any(x["eleve"] == str(e2.id) for x in t["eleves_a_suivre"])        # en retard / non rendu


def test_tableau_prof_reserve_au_prof_de_la_classe(classe, creer_eleve, prepa):
    groupe, v, prof, e1, e2 = classe
    assert connecter(APIClient(), e1).get(f"/api/groupes/{groupe.id}/tableau-prof/").status_code == 404
    autre = connecter(APIClient(), creer_eleve(prepa, role="prof"))
    assert autre.get(f"/api/groupes/{groupe.id}/tableau-prof/").status_code == 404


def test_aujourdhui_du_prof(classe):
    groupe, v, prof, e1, e2 = classe
    t = connecter(APIClient(), prof).get("/api/aujourdhui/").data
    assert t["copies"] == 1 and t["classes"][0]["nom"] == groupe.nom
    assert "questions" in t and "decroches" in t
