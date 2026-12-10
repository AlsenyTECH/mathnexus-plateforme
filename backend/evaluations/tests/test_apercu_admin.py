"""Lot 9 : aperçu admin d'une évaluation (brouillon compris), avec les bonnes réponses — admin seulement."""
import pytest
from rest_framework.test import APIClient

from conftest import connecter
from contenus.exemple import paquet_exemple
from contenus.importation import importer_paquet

pytestmark = pytest.mark.django_db


def test_apercu_admin_d_une_evaluation(admin, terminale, creer_eleve):
    v = importer_paquet(paquet_exemple(), par=admin)          # brouillon
    ev = v.evaluations.first()
    url = f"/api/admin/contenus/versions/{v.id}/evaluations/{ev.cle}/"
    r = connecter(APIClient(), admin).get(url)
    assert r.status_code == 200
    q = r.data["questions"][0]
    assert {"enonce", "choix", "bonnes", "points"} <= set(q) and r.data["titre"] == ev.titre
    for compte in (creer_eleve(terminale), creer_eleve(terminale, role="prof")):
        assert connecter(APIClient(), compte).get(url).status_code == 403
