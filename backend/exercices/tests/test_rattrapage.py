"""Lot 28 : seuil et rattrapage, diagnostic après le test d'entrée."""
import json

import pytest

from conftest import connecter
from contenus.exemple import fichiers4, manifeste4, paquet_exemple4
from contenus.importation import importer_paquet
from contenus.models import Rattachement
from contenus.paquet import construire_paquet

pytestmark = pytest.mark.django_db
JUSTES = {"rationnelle": [0], "racine": [1], "melange": [1]}


def installer(groupe, paquet=None):
    version = importer_paquet(paquet or paquet_exemple4())
    version.publier()
    Rattachement.objects.create(groupe=groupe, parcours=version.parcours)
    return f"/api/groupes/{groupe.id}/parcours/demo-format-4"


def passer(client, base, justes):
    """Passe l'évaluation de la partie en répondant juste aux questions données."""
    t = client.post(f"{base}/evaluations/demo-partie/tentatives/").data
    for question, bonnes in JUSTES.items():
        choix = bonnes if question in justes else [2]
        client.put(f"/api/tentatives/{t['id']}/reponses/{question}/", {"choix": choix, "temps_ms": 500}, format="json")
    return client.post(f"/api/tentatives/{t['id']}/terminer/", {"temps": {}}, format="json").data


def cles(client, base):
    return [e["cle"] for e in client.get(f"{base}/").data["parties"][0]["etapes"]]


def test_le_rattrapage_n_apparait_qu_apres_un_echec(client_api, terminale, creer_eleve):
    base = installer(terminale)
    connecter(client_api, creer_eleve(terminale))
    assert "domaine-rattrapage" not in cles(client_api, base)
    assert client_api.get(f"{base}/").data["avancement"]["total"] == 3
    assert client_api.get(f"{base}/etapes/domaine-evaluation/").data["suivante"] == "mediatrice"   # on saute le rattrapage
    assert passer(client_api, base, ["rationnelle"])["reussie"] is False   # 1 point, seuil 2
    sommaire = client_api.get(f"{base}/").data
    etape = next(e for e in sommaire["parties"][0]["etapes"] if e["cle"] == "domaine-rattrapage")
    assert etape["rattrapage_conseille"] is True and sommaire["avancement"]["total"] == 4
    assert client_api.get(f"{base}/etapes/domaine-evaluation/").data["suivante"] == "domaine-rattrapage"
    # la séance du jour envoie d'abord au rattrapage
    seance = client_api.get(f"/api/groupes/{terminale.id}/seance/").data
    assert seance["etapes"][0]["cle"] == "domaine-rattrapage" and seance["etapes"][0]["rattrapage"] is True
    # il l'ouvre, puis réussit l'évaluation : le rattrapage reste visible (commencé) mais n'est plus conseillé
    assert client_api.get(f"{base}/etapes/domaine-rattrapage/").data["rattrapage_de"] == "demo-partie"
    assert passer(client_api, base, ["rationnelle", "racine"])["reussie"] is True
    etape = next(e for e in client_api.get(f"{base}/").data["parties"][0]["etapes"] if e["cle"] == "domaine-rattrapage")
    assert etape["rattrapage_conseille"] is False
    assert client_api.get(f"/api/groupes/{terminale.id}/seance/").data["etapes"][0]["cle"] != "domaine-rattrapage"


def test_reussir_du_premier_coup_ne_montre_jamais_le_rattrapage(client_api, terminale, creer_eleve):
    base = installer(terminale)
    connecter(client_api, creer_eleve(terminale))
    assert passer(client_api, base, list(JUSTES))["reussie"] is True
    assert "domaine-rattrapage" not in cles(client_api, base)


def test_l_echec_d_un_autre_ne_me_concerne_pas_et_le_prof_voit_tout(client_api, terminale, creer_eleve):
    base = installer(terminale)
    connecter(client_api, creer_eleve(terminale))
    passer(client_api, base, [])
    connecter(client_api, creer_eleve(terminale))
    assert "domaine-rattrapage" not in cles(client_api, base)
    connecter(client_api, creer_eleve(terminale, role="prof"))
    assert "domaine-rattrapage" in cles(client_api, base)
    assert "domaine-rattrapage" not in [e["cle"] for e in client_api.get(f"{base}/?vue=eleve").data["parties"][0]["etapes"]]


def test_diagnostic_apres_le_test_d_entree(client_api, terminale, prepa, creer_eleve):
    fichiers = fichiers4()
    evaluation = json.loads(fichiers["evaluations/demo-partie.json"])
    evaluation.update(role="entree", titre="Test d'entrée")
    fichiers["evaluations/demo-partie.json"] = json.dumps(evaluation)
    base = installer(terminale, construire_paquet(manifeste4(), fichiers))
    connecter(client_api, creer_eleve(terminale))
    assert client_api.get(f"{base}/diagnostic/").data == {"fait": False, "a_reprendre": []}
    passer(client_api, base, ["rationnelle"])
    r = client_api.get(f"{base}/diagnostic/").data
    assert r["fait"] is True and [s["cle"] for s in r["a_reprendre"]] == ["domaine-racine"]
    assert r["a_reprendre"][0]["titre"].startswith("Trouver le domaine") and r["a_reprendre"][0]["etapes"][0]["cle"] == "domaine-types"
    passer(client_api, base, list(JUSTES))   # le dernier test compte
    assert client_api.get(f"{base}/diagnostic/").data["a_reprendre"] == []
    connecter(client_api, creer_eleve(prepa))
    assert client_api.get(f"{base}/diagnostic/").status_code == 404
