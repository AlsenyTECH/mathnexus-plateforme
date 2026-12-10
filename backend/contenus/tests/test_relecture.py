"""Lot 21 : publication en quatre étapes (rédaction → brouillon → relecture → publié) et tableau de l'admin."""
import copy

import pytest
from rest_framework.test import APIClient

from comptes.models import JournalAudit
from conftest import connecter
from contenus.importation import importer_paquet
from contenus.paquet import construire_paquet
from contenus.tests.test_paquets_et_lecture import FICHIERS, manifeste

pytestmark = pytest.mark.django_db


@pytest.fixture
def deux_versions(admin):
    v1 = importer_paquet(construire_paquet(manifeste(), FICHIERS), par=admin)
    v1.publier()
    m = copy.deepcopy(manifeste())
    m["parties"][0]["etapes"].append({"cle": "nouvelle", "titre": "Nouvelle étape", "fichier": "etapes/nouvelle.html"})
    m["parties"][1]["etapes"] = [e for e in m["parties"][1]["etapes"] if e["cle"] != "racines"]
    fichiers = {**FICHIERS, "etapes/nouvelle.html": "<p>Neuf</p>", "etapes/calcul.html": "<p>Calcul revu</p>"}
    fichiers.pop("etapes/racines.html")
    v2 = importer_paquet(construire_paquet(m, fichiers), par=admin)
    return v1, v2


def test_ce_qui_change_et_la_relecture(client_api, admin, deux_versions):
    v1, v2 = deux_versions
    connecter(client_api, admin)
    d = client_api.get(f"/api/admin/contenus/versions/{v2.id}/").data
    c = d["changements"]
    assert c["depuis"] == 1
    assert [e["cle"] for e in c["ajoutees"]] == ["nouvelle"]
    assert [e["cle"] for e in c["retirees"]] == ["racines"]
    assert [e["cle"] for e in c["modifiees"]] == ["calcul"]
    assert d["relecture_le"] is None
    r = client_api.post(f"/api/admin/contenus/versions/{v2.id}/relecture/")
    assert r.status_code == 200 and r.data["relecture_le"]
    assert JournalAudit.objects.filter(action="relecture_commencee").count() == 1
    client_api.post(f"/api/admin/contenus/versions/{v2.id}/relecture/")  # deux fois : une seule trace
    assert JournalAudit.objects.filter(action="relecture_commencee").count() == 1
    # Une version publiée ne se relit pas.
    assert client_api.post(f"/api/admin/contenus/versions/{v1.id}/relecture/").status_code == 400
    assert client_api.get(f"/api/admin/contenus/versions/{v1.id}/").data["changements"] is None


def test_relecture_et_tableau_reserves_a_l_admin(deux_versions, terminale, creer_eleve):
    _, v2 = deux_versions
    prof = connecter(APIClient(), creer_eleve(terminale, role="prof"))
    assert prof.post(f"/api/admin/contenus/versions/{v2.id}/relecture/").status_code == 403
    assert prof.get("/api/admin/tableau/").status_code == 403


def test_tableau_de_l_admin(client_api, admin, deux_versions, terminale, creer_eleve):
    creer_eleve(terminale)
    creer_eleve(statut="en_attente")
    connecter(client_api, admin)
    t = client_api.get("/api/admin/tableau/").data
    assert t["comptes_en_attente"] == 1 and t["eleves"] == 1 and t["classes"] == 1
    assert t["parcours_publies"] == 1 and t["versions_a_relire"] == 1
    assert [x["nom"] for x in t["taches"]] == ["preparer_nuit", "menage", "creer_rappels"]


def test_les_404_parlent_francais_sans_nommer_de_table(client_api, terminale, creer_eleve):
    connecter(client_api, creer_eleve(terminale))
    r = client_api.get(f"/api/groupes/{terminale.id}/parcours/inexistant/")
    assert r.status_code == 404
    assert r.data["detail"] == "Cette page n'existe pas ou ne t'est pas ouverte."
