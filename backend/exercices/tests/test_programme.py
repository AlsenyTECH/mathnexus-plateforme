"""Lot 48 : l'atelier Python. Le serveur garde le programme et le verdict du navigateur, il n'exécute rien."""
import json

import pytest

from conftest import connecter
from contenus.exemple import paquet_exemple5
from contenus.importation import importer_paquet
from contenus.models import Rattachement
from exercices.models import ReponseExercice, Revision

pytestmark = pytest.mark.django_db


@pytest.fixture
def base(terminale):
    version = importer_paquet(paquet_exemple5())
    version.publier()
    Rattachement.objects.create(groupe=terminale, parcours=version.parcours)
    return f"/api/groupes/{terminale.id}/parcours/demo-python"


def test_les_essais_partent_avec_l_enonce_mais_pas_le_corrige(client_api, base, terminale, creer_eleve):
    connecter(client_api, creer_eleve(terminale))
    r = client_api.get(f"{base}/etapes/atelier-python/exercices/")
    x = r.data["exercices"][0]
    assert set(x["reponse"]) == {"type", "depart", "entrees", "cas", "exige", "interdit"} and len(x["reponse"]["cas"]) == 3
    assert "correction" not in x and "total += float" not in json.dumps(r.data, default=str)


def test_un_programme_reussi_est_garde(client_api, base, terminale, creer_eleve):
    connecter(client_api, creer_eleve(terminale))
    code = "n = int(input())\nraise SystemExit('jamais lancé ici')"
    r = client_api.post(f"{base}/exercices/demo-programme/reponse/", {"reussie": True, "code": code, "essais": 4}, format="json")
    assert r.status_code == 201 and r.data["juste"] is True and "total += float" in r.data["correction"]
    assert ReponseExercice.objects.get().donnee == {"code": code, "essais": 4} and not Revision.objects.exists()
    x = client_api.get(f"{base}/etapes/atelier-python/exercices/").data["exercices"][0]
    assert x["repondu"] is True and x["donnee"]["code"] == code   # retrouvé sur un autre appareil


def test_voir_le_corrige_sans_reussir_programme_une_revision(client_api, base, terminale, creer_eleve):
    connecter(client_api, creer_eleve(terminale))
    r = client_api.post(f"{base}/exercices/demo-programme/reponse/", {"reussie": False, "code": "", "essais": "x"}, format="json")
    assert r.status_code == 201 and r.data["juste"] is False and r.data["donnee"]["essais"] == 1
    assert Revision.objects.get().cle_exercice == "demo-programme"


@pytest.mark.parametrize("corps", [{}, {"reussie": True}, {"reussie": "oui", "code": "x"}, {"reussie": True, "code": 3},
                                   {"reussie": True, "code": "x" * 20_001}, {"reussie": True, "code": "a\0b"}])
def test_reponses_invalides(client_api, base, terminale, creer_eleve, corps):
    connecter(client_api, creer_eleve(terminale))
    assert client_api.post(f"{base}/exercices/demo-programme/reponse/", corps, format="json").status_code == 400
    assert not ReponseExercice.objects.exists()


def test_hors_de_la_classe_404(client_api, base, prepa, creer_eleve):
    connecter(client_api, creer_eleve(prepa))
    assert client_api.post(f"{base}/exercices/demo-programme/reponse/", {"reussie": True, "code": "x"}, format="json").status_code == 404


def test_un_caractere_impossible_est_refuse_sans_erreur_500(client_api, base, terminale, creer_eleve):
    connecter(client_api, creer_eleve(terminale))
    r = client_api.post(f"{base}/exercices/demo-programme/reponse/", '{"reussie": true, "code": "\\ud800"}', content_type="application/json")
    assert r.status_code == 400 and not ReponseExercice.objects.exists()
