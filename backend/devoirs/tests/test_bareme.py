"""Lot 9 : questions à barème (exercices rédigés) — le prof donne un barème, corrige point par point, la note en découle."""
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from conftest import connecter
from devoirs.models import Devoir, Rendu

pytestmark = pytest.mark.django_db
BAREME = [{"intitule": "Question 1 — calcul du module", "points": 4}, {"intitule": "Question 2 — argument", "points": 6}]


@pytest.fixture
def prof(terminale, creer_eleve):
    return connecter(APIClient(), creer_eleve(terminale, role="prof"))


def test_un_devoir_avec_bareme(prof, terminale):
    r = prof.post(f"/api/groupes/{terminale.id}/devoirs/", {"type": "libre", "titre": "DS 1", "note_sur": 10,
                                                           "bareme": BAREME}, format="json")
    assert r.status_code == 201, r.data
    assert r.data["bareme"] == BAREME


@pytest.mark.parametrize("bareme,champ", [
    ([{"intitule": "", "points": 2}], "bareme"),
    ([{"intitule": "Q1", "points": 0}], "bareme"),
    ([{"intitule": "Q1", "points": 2.3}], "bareme"),
    ([{"intitule": "Q1", "points": 8}, {"intitule": "Q2", "points": 8}], "bareme"),   # plus que la note sur 10
    ([{"intitule": f"Q{i}", "points": 0.25} for i in range(31)], "bareme"),
])
def test_bareme_valide(prof, terminale, bareme, champ):
    r = prof.post(f"/api/groupes/{terminale.id}/devoirs/", {"type": "libre", "titre": "DS", "note_sur": 10, "bareme": bareme}, format="json")
    assert r.status_code == 400 and champ in r.data


def test_corriger_point_par_point_donne_la_note(prof, terminale, creer_eleve):
    eleve = creer_eleve(terminale)
    d = Devoir.objects.create(groupe=terminale, titre="DS 1", note_sur=10, bareme=BAREME,
                              date_limite=timezone.now() + timedelta(days=1))
    Rendu.objects.create(devoir=d, eleve=eleve, rendu_le=timezone.now())
    url = f"/api/devoirs/{d.id}/eleves/{eleve.id}/"
    assert prof.post(url, {"points_bareme": [5, 2]}, format="json").status_code == 400      # 5 > 4
    assert prof.post(url, {"points_bareme": [3]}, format="json").status_code == 400         # une ligne manque
    r = prof.post(url, {"points_bareme": [3.5, 4], "commentaire": "Bien", "rendre": True}, format="json")
    assert r.status_code == 200, r.data
    rendu = Rendu.objects.get(devoir=d, eleve=eleve)
    assert float(rendu.note) == 7.5 and rendu.points_bareme == [3.5, 4] and rendu.corrige_le
    vu = connecter(APIClient(), eleve).get(f"/api/devoirs/{d.id}/").data
    assert vu["bareme"] == BAREME and vu["rendu"]["points_bareme"] == [3.5, 4]
