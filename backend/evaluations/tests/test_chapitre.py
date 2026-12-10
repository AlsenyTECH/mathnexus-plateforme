"""Lot 10 : onglet « Évaluations » de la page chapitre — les évaluations du parcours et le meilleur résultat de l'élève."""
import pytest
from rest_framework.test import APIClient

from conftest import connecter
from contenus.importation import importer_paquet
from contenus.models import Rattachement
from contenus.exemple import paquet_exemple

pytestmark = pytest.mark.django_db


@pytest.fixture
def classe(admin, terminale):
    v = importer_paquet(paquet_exemple(), par=admin)
    v.publier()
    Rattachement.objects.create(groupe=terminale, parcours=v.parcours, ouverture=Rattachement.Ouverture.TOUT)
    return terminale, v.parcours.slug


def test_evaluations_du_chapitre_avec_meilleur_resultat(classe, creer_eleve):
    groupe, slug = classe
    eleve = connecter(APIClient(), creer_eleve(groupe))
    url = f"/api/groupes/{groupe.id}/parcours/{slug}/evaluations-chapitre/"
    liste = eleve.get(url).data
    assert liste and all(e["meilleur"] is None and e["tentatives"] == 0 for e in liste)
    premiere = liste[0]
    base = f"/api/groupes/{groupe.id}/parcours/{slug}/evaluations/{premiere['cle']}/tentatives/"
    t = eleve.post(base).data
    eleve.post(f"/api/tentatives/{t['id']}/terminer/", {"temps": {}}, format="json")
    apres = next(e for e in eleve.get(url).data if e["cle"] == premiere["cle"])
    assert apres["tentatives"] == 1 and apres["meilleur"]["total"] > 0
    assert {"cle", "titre", "cle_etape", "etape_titre", "duree_min", "accessible"} <= set(apres)


def test_evaluations_du_chapitre_hors_classe(classe, prepa, creer_eleve):
    groupe, slug = classe
    autre = connecter(APIClient(), creer_eleve(prepa))
    assert autre.get(f"/api/groupes/{groupe.id}/parcours/{slug}/evaluations-chapitre/").status_code == 404
