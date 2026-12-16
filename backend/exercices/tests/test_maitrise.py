"""Lot 27 : maîtrise par savoir-faire, séance du jour, couverture d'une version."""
import pytest
from django.utils import timezone

from conftest import connecter
from contenus.exemple import paquet_exemple4
from contenus.importation import importer_paquet
from contenus.models import Rattachement
from exercices.maitrise import etat
from exercices.models import ReponseExercice, Revision

pytestmark = pytest.mark.django_db


@pytest.fixture
def classe(terminale, prepa):
    version = importer_paquet(paquet_exemple4())
    version.publier()
    Rattachement.objects.create(groupe=terminale, parcours=version.parcours)
    return terminale


@pytest.mark.parametrize("resultats, attendu", [
    ([], "pas_commence"), ([True], "en_cours"), ([True, True], "en_cours"), ([True, True, True], "acquis"),
    ([False, False, True], "fragile"), ([True, False, True], "en_cours"), ([True, True, True, True, False], "acquis"),
    ([False] * 6 + [True] * 5, "acquis"),   # seules les 5 dernières comptent : un progrès récent se voit
])
def test_etat_d_un_savoir_faire(resultats, attendu):
    assert etat(resultats) == attendu


def test_maitrise_de_l_eleve_et_de_la_classe(client_api, classe, creer_eleve):
    base = f"/api/groupes/{classe.id}/parcours/demo-format-4"
    awa, autre = creer_eleve(classe), creer_eleve(classe)
    connecter(client_api, awa)
    for _ in range(3):
        client_api.post(f"{base}/exercices/demo-nombre/reponse/", {"nombre": "2,5"}, format="json")
    client_api.post(f"{base}/exercices/demo-choix/reponse/", {"choix": 2}, format="json")
    r = client_api.get(f"{base}/maitrise/")
    etats = {s["cle"]: (s["etat"], s["reponses"], s["exercices"]) for s in r.data["savoir_faire"]}
    assert etats == {"domaine-rationnelle": ("acquis", 3, 1), "domaine-racine": ("en_cours", 1, 2), "mediatrice": ("pas_commence", 0, 1)}
    # chacun sa maîtrise
    connecter(client_api, autre)
    assert {s["etat"] for s in client_api.get(f"{base}/maitrise/").data["savoir_faire"]} == {"pas_commence"}
    # la classe : réservée au prof de la matière
    assert client_api.get(f"{base}/maitrise-classe/").status_code == 404
    connecter(client_api, creer_eleve(classe, role="prof"))
    r = client_api.get(f"{base}/maitrise-classe/")
    ligne = next(s for s in r.data["savoir_faire"] if s["cle"] == "domaine-rationnelle")
    assert r.data["eleves"] == 2 and ligne["acquis"] == 1 and ligne["pas_commence"] == 1 and ligne["reussite"] == 100


def test_les_evaluations_comptent_aussi(client_api, classe, creer_eleve):
    base = f"/api/groupes/{classe.id}/parcours/demo-format-4"
    connecter(client_api, creer_eleve(classe))
    t = client_api.post(f"{base}/evaluations/demo-partie/tentatives/").data
    for question, choix in (("rationnelle", [0]), ("racine", [0]), ("melange", [1])):
        client_api.put(f"/api/tentatives/{t['id']}/reponses/{question}/", {"choix": choix, "temps_ms": 1000}, format="json")
    client_api.post(f"/api/tentatives/{t['id']}/terminer/", {"temps": {}}, format="json")
    etats = {s["cle"]: (s["reponses"], s["justes"]) for s in client_api.get(f"{base}/maitrise/").data["savoir_faire"]}
    assert etats["domaine-rationnelle"] == (1, 1) and etats["domaine-racine"] == (2, 1)


def test_hors_classe_404(client_api, classe, prepa, creer_eleve):
    connecter(client_api, creer_eleve(prepa))
    base = f"/api/groupes/{classe.id}/parcours/demo-format-4"
    assert client_api.get(f"{base}/maitrise/").status_code == 404
    assert client_api.get(f"{base}/maitrise-classe/").status_code == 404


def test_seance_du_jour_compte_les_exercices_a_refaire(client_api, classe, creer_eleve):
    eleve = creer_eleve(classe)
    connecter(client_api, eleve)
    assert client_api.get(f"/api/groupes/{classe.id}/seance/").data["exercices_a_revoir"] == 0
    parcours = classe.rattachements.get().parcours
    Revision.objects.create(utilisateur=eleve, groupe=classe, parcours=parcours, cle_exercice="demo-choix", a_revoir_le=timezone.now())
    assert client_api.get(f"/api/groupes/{classe.id}/seance/").data["exercices_a_revoir"] == 1


def test_sommaire_annonce_exercices_et_rattrapage(client_api, classe, creer_eleve):
    connecter(client_api, creer_eleve(classe, role="prof"))   # le prof voit aussi les rattrapages (lot 28)
    etapes = {e["cle"]: e for e in client_api.get(f"/api/groupes/{classe.id}/parcours/demo-format-4/").data["parties"][0]["etapes"]}
    assert etapes["domaine-types"]["exercices"] == 3 and etapes["domaine-rattrapage"]["rattrapage_de"] == "demo-partie"


def test_couverture_reservee_a_l_admin(client_api, classe, admin, creer_eleve):
    version = classe.rattachements.get().parcours.version_publiee()
    url = f"/api/admin/contenus/versions/{version.id}/couverture/"
    connecter(client_api, creer_eleve(classe, role="prof"))
    assert client_api.get(url).status_code == 403
    connecter(client_api, admin)
    r = client_api.get(url).data
    assert r["parties"][0] == {"cle": "domaine", "titre": "Domaine de définition", "etapes": 4, "exercices": 4, "type_examen": 1,
                               "figures": 2, "evaluations": 1, "videos": 0, "rattrapages": 1}
    assert {s["cle"]: s["exercices"] for s in r["savoir_faire"]} == {"domaine-rationnelle": 1, "domaine-racine": 2, "mediatrice": 1}
    assert not ReponseExercice.objects.exists()
