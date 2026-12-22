"""Exercices suivis : rien de la correction avant la réponse, droits, révisions espacées."""
import json
from datetime import timedelta

import pytest
from django.utils import timezone

from conftest import connecter
from contenus.exemple import paquet_exemple4
from contenus.importation import importer_paquet
from contenus.models import Rattachement
from exercices import regles
from exercices.models import ReponseExercice, Revision

pytestmark = pytest.mark.django_db
SECRETS = ("juste", "retour", "retours", "bonne", "valeur", "bareme", "correction", "tolerance", "indices")


@pytest.fixture
def classe(terminale, prepa):
    version = importer_paquet(paquet_exemple4())
    version.publier()
    Rattachement.objects.create(groupe=terminale, parcours=version.parcours)
    return terminale


@pytest.fixture
def base(classe):
    return f"/api/groupes/{classe.id}/parcours/demo-format-4"


def test_rien_de_la_correction_avant_la_reponse(client_api, classe, base, creer_eleve):
    connecter(client_api, creer_eleve(classe))
    r = client_api.get(f"{base}/etapes/domaine-types/exercices/")
    assert r.status_code == 200 and [x["cle"] for x in r.data["exercices"]] == ["demo-choix", "demo-nombre", "demo-redaction"]
    texte = json.dumps(r.data, default=str)
    for x in r.data["exercices"]:
        assert x["repondu"] is False and not set(x) & set(SECRETS) and not set(x["reponse"]) & set(SECRETS)
    assert "oublié le dénominateur" not in texte and "2.5" not in texte and "si et seulement si" not in texte
    assert r.data["exercices"][0]["reponse"]["choix"][0].startswith("\\(") and r.data["exercices"][0]["nombre_indices"] == 2
    # la lecture de l'étape donne le graphique (un dessin, rien de secret), pas les exercices
    etape = client_api.get(f"{base}/etapes/domaine-types/").data
    assert etape["figures"]["demo-domaine"]["genre"] == "graphique" and "exercices" not in etape


def test_repondre_a_un_choix_donne_le_retour_et_cree_une_revision(client_api, classe, base, creer_eleve):
    connecter(client_api, creer_eleve(classe))
    r = client_api.post(f"{base}/exercices/demo-choix/reponse/", {"choix": 1, "indices_vus": 9}, format="json")
    assert r.status_code == 201 and r.data["juste"] is False and r.data["bonne"] == 0
    assert "oublié le dénominateur" in r.data["retours"][1] and "si et seulement si" in r.data["correction"]
    reponse = ReponseExercice.objects.get()
    assert reponse.indices_vus == 2 and reponse.savoir_faire == "domaine-racine"
    revision = Revision.objects.get()
    assert timedelta(hours=23) < revision.a_revoir_le - timezone.now() < timedelta(hours=25)
    # la correction reste visible à la relecture de l'étape
    liste = client_api.get(f"{base}/etapes/domaine-types/exercices/").data["exercices"]
    assert liste[0]["repondu"] is True and liste[0]["juste"] is False and liste[1]["repondu"] is False


@pytest.mark.parametrize("corps, statut", [({"choix": 7}, 400), ({"choix": True}, 400), ({}, 400), ({"choix": "0"}, 400)])
def test_choix_invalides(client_api, classe, base, creer_eleve, corps, statut):
    connecter(client_api, creer_eleve(classe))
    assert client_api.post(f"{base}/exercices/demo-choix/reponse/", corps, format="json").status_code == statut
    assert not ReponseExercice.objects.exists()


@pytest.mark.parametrize("saisie, juste", [("2,5", True), (2.5, True), (" 2.5005 ", True), ("2,6", False), ("−2,5", False)])
def test_nombre_avec_virgule_et_tolerance(client_api, classe, base, creer_eleve, saisie, juste):
    connecter(client_api, creer_eleve(classe))
    r = client_api.post(f"{base}/exercices/demo-nombre/reponse/", {"nombre": saisie}, format="json")
    assert r.status_code == 201 and r.data["juste"] is juste and r.data["valeur"] == 2.5
    assert Revision.objects.exists() is (not juste)


@pytest.mark.parametrize("saisie", ["deux", "", None, "nan", "1e999", True])
def test_nombre_illisible(client_api, classe, base, creer_eleve, saisie):
    connecter(client_api, creer_eleve(classe))
    assert client_api.post(f"{base}/exercices/demo-nombre/reponse/", {"nombre": saisie}, format="json").status_code == 400


def test_redaction_puis_auto_evaluation(client_api, classe, base, creer_eleve):
    connecter(client_api, creer_eleve(classe))
    auto = f"{base}/exercices/demo-redaction/auto-evaluation/"
    assert client_api.post(auto, {"niveau": "tout"}, format="json").status_code == 409   # pas avant d'avoir fini
    assert client_api.post(f"{base}/exercices/demo-redaction/reponse/", {}, format="json").status_code == 400
    r = client_api.post(f"{base}/exercices/demo-redaction/reponse/", {"fait": True}, format="json")
    assert r.status_code == 201 and r.data["juste"] is None and len(r.data["bareme"]) == 3 and not Revision.objects.exists()
    assert client_api.post(auto, {"niveau": "bof"}, format="json").status_code == 400
    r = client_api.post(auto, {"niveau": "partie"}, format="json")
    assert r.status_code == 200 and r.data["juste"] is False and r.data["auto"] == "partie" and Revision.objects.count() == 1
    assert client_api.post(auto, {"niveau": "tout"}, format="json").status_code == 409   # une seule fois par essai
    assert client_api.post(f"{base}/exercices/demo-choix/auto-evaluation/", {"niveau": "tout"}, format="json").status_code == 400


def test_indices_un_par_un(client_api, classe, base, creer_eleve):
    connecter(client_api, creer_eleve(classe))
    r = client_api.post(f"{base}/exercices/demo-choix/indice/", {"numero": 1}, format="json")
    assert r.status_code == 200 and "Deux conditions" in r.data["indice"] and r.data["reste"] == 1
    assert client_api.post(f"{base}/exercices/demo-choix/indice/", {"numero": 3}, format="json").status_code == 400
    assert client_api.post(f"{base}/exercices/demo-nombre/indice/", {"numero": 1}, format="json").status_code == 400


def test_construction_verifiee_par_le_navigateur(client_api, classe, base, creer_eleve):
    connecter(client_api, creer_eleve(classe))
    url = f"{base}/exercices/demo-construction/reponse/"
    assert client_api.post(url, {}, format="json").status_code == 400
    r = client_api.post(url, {"reussie": True}, format="json")
    assert r.status_code == 201 and r.data["juste"] is True and r.data["reponse"]["construction"] == "demo-mediatrice"
    assert client_api.get(f"{base}/etapes/mediatrice/").data["figures"]["demo-mediatrice"]["genre"] == "construction"


def test_hors_de_la_classe_404_et_etape_fermee_403(client_api, classe, base, prepa, creer_eleve):
    connecter(client_api, creer_eleve(prepa))
    assert client_api.get(f"{base}/etapes/domaine-types/exercices/").status_code == 404
    assert client_api.post(f"{base}/exercices/demo-choix/reponse/", {"choix": 0}, format="json").status_code == 404
    assert client_api.post(f"{base}/exercices/demo-choix/indice/", {"numero": 1}, format="json").status_code == 404
    assert client_api.get(f"/api/groupes/{classe.id}/exercices-a-revoir/").status_code == 404
    Rattachement.objects.update(ouverture=Rattachement.Ouverture.PROGRESSIVE)
    connecter(client_api, creer_eleve(classe))
    assert client_api.get(f"{base}/etapes/domaine-types/exercices/").status_code == 403
    assert client_api.post(f"{base}/exercices/demo-choix/reponse/", {"choix": 0}, format="json").status_code == 403
    assert client_api.post(f"{base}/exercices/demo-choix/indice/", {"numero": 1}, format="json").status_code == 403
    assert not ReponseExercice.objects.exists()


def test_sans_compte_rien(client_api, classe, base):
    assert client_api.get(f"{base}/etapes/domaine-types/exercices/").status_code == 403
    assert client_api.post(f"{base}/exercices/demo-choix/reponse/", {"choix": 0}, format="json").status_code == 403


def test_le_prof_essaie_sans_laisser_de_trace(client_api, classe, base, creer_eleve):
    connecter(client_api, creer_eleve(classe, role="prof"))
    r = client_api.post(f"{base}/exercices/demo-choix/reponse/", {"choix": 0}, format="json")
    assert r.status_code == 200 and r.data["juste"] is True and r.data["essai"] is True
    assert not ReponseExercice.objects.exists() and not Revision.objects.exists()


def test_revisions_a_1_3_7_30_jours(classe, creer_eleve):
    eleve, parcours = creer_eleve(classe), classe.rattachements.get().parcours
    t0 = timezone.now()
    assert regles.noter_revision(eleve, classe, parcours, "demo-choix", True, t0) is None   # réussi du premier coup : rien
    r = regles.noter_revision(eleve, classe, parcours, "demo-choix", False, t0)
    assert r.a_revoir_le == t0 + timedelta(days=1)
    for jours in (3, 7, 30):
        r = regles.noter_revision(eleve, classe, parcours, "demo-choix", True, t0)
        assert r.a_revoir_le == t0 + timedelta(days=jours) and r.maitrisee_le is None
    assert regles.noter_revision(eleve, classe, parcours, "demo-choix", True, t0).maitrisee_le == t0
    r = regles.noter_revision(eleve, classe, parcours, "demo-choix", False, t0)   # raté de nouveau : il revient
    assert r.reussites_de_suite == 0 and r.maitrisee_le is None and Revision.objects.count() == 1


def test_exercices_a_revoir(client_api, classe, base, creer_eleve):
    eleve = creer_eleve(classe)
    connecter(client_api, eleve)
    client_api.post(f"{base}/exercices/demo-choix/reponse/", {"choix": 3}, format="json")
    url = f"/api/groupes/{classe.id}/exercices-a-revoir/"
    assert client_api.get(url).data == {"a_revoir": [], "total": 0}   # demain seulement
    Revision.objects.update(a_revoir_le=timezone.now() - timedelta(minutes=1))
    r = client_api.get(url).data
    assert r["total"] == 1 and r["a_revoir"][0]["cle"] == "demo-choix" and r["a_revoir"][0]["etape"] == "domaine-types"
    connecter(client_api, creer_eleve(classe))
    assert client_api.get(url).data["total"] == 0   # chacun ses révisions


def test_apercu_admin_complet(client_api, classe, admin):
    connecter(client_api, admin)
    version = classe.rattachements.get().parcours.version_publiee()
    r = client_api.get(f"/api/admin/contenus/versions/{version.id}/etapes/domaine-types/")
    assert r.status_code == 200 and r.data["exercices"][0]["bonne"] == 0 and "demo-domaine" in r.data["figures"]


@pytest.mark.parametrize("saisie,valeur", [("5/2", 2.5), ("-3/4", -0.75), (" 7 / 2 ", 3.5), ("−1/2", -0.5), ("1,5/3", 0.5), ("4", 4.0)])
def test_lot40_une_fraction_est_un_nombre(saisie, valeur):
    assert regles.lire_nombre(saisie) == pytest.approx(valeur)


@pytest.mark.parametrize("saisie", ["1/0", "1/2/3", "/2", "3/", "a/b", "1/nan", "inf/2"])
def test_lot40_fraction_illisible(saisie):
    with pytest.raises(regles.ReponseInvalide):
        regles.lire_nombre(saisie)
