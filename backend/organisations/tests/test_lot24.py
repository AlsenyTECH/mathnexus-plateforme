"""Lot 24 : niveaux de classe ; titre et champs de recherche des parcours pour l'admin."""
import pytest

from conftest import connecter
from contenus import exemple
from contenus.importation import importer_paquet
from organisations.models import Groupe


@pytest.mark.parametrize("niveau", ["elementaire", "college", "lycee", "prepa", "pro", "universite", "continue", "autre"])
def test_admin_cree_une_classe_de_chaque_niveau(client_api, admin, organisation, annee, niveau):
    connecter(client_api, admin)
    r = client_api.post("/api/admin/groupes/", {
        "nom": f"Classe {niveau}", "cycle": niveau, "organisation": str(organisation.id), "annee": annee.id,
    }, format="json")
    assert r.status_code == 201, r.data
    assert Groupe.objects.get(nom=f"Classe {niveau}").cycle == niveau


def test_un_niveau_inconnu_est_refuse(client_api, admin, organisation, annee):
    connecter(client_api, admin)
    r = client_api.post("/api/admin/groupes/", {
        "nom": "Classe X", "cycle": "maternelle", "organisation": str(organisation.id), "annee": annee.id,
    }, format="json")
    assert r.status_code == 400
    assert not Groupe.objects.filter(nom="Classe X").exists()


def test_le_catalogue_admin_donne_titre_theme_et_niveau(client_api, admin):
    importer_paquet(exemple.paquet_exemple(), par=admin)
    connecter(client_api, admin)
    p = client_api.get("/api/admin/contenus/parcours/").data[0]
    assert {"theme", "niveau"} <= set(p)
    assert p["versions"][0]["parcours_titre"] == p["titre"]
    r = client_api.get(f"/api/admin/contenus/versions/{p['versions'][0]['id']}/")
    assert r.data["parcours_titre"] == p["titre"]
