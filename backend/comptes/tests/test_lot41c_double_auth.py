"""Lot 41c : créer un compte sans téléphone ou redonner un mot de passe exige la double authentification de l'admin.

Avec le seul mot de passe de l'admin (volé, deviné), on pourrait sinon prendre le compte de n'importe quel élève.
"""
import pytest
from django.test import Client
from rest_framework.test import APIClient

from comptes.models import DoubleAuthentification, JournalAudit, Utilisateur
from conftest import MDP, connecter, connecter_avec_code

pytestmark = pytest.mark.django_db


@pytest.fixture
def eleve(terminale, creer_eleve):
    return creer_eleve(terminale)


def reinitialiser(client, u):
    return client.post(f"/api/admin/comptes/{u.id}/reinitialiser-mot-de-passe/")


def test_sans_double_authentification_l_admin_ne_redonne_pas_de_mot_de_passe(admin, eleve):
    r = reinitialiser(connecter(APIClient(), admin), eleve)
    assert r.status_code == 403
    assert r.data["code"] == "totp_requis" and "double authentification" in r.data["detail"]
    eleve.refresh_from_db()
    assert eleve.check_password(MDP) and not eleve.doit_changer_mot_de_passe
    assert not JournalAudit.objects.filter(action="mot_de_passe_reinitialise").exists()


def test_un_enrolement_commence_mais_pas_confirme_ne_suffit_pas(admin, eleve):
    DoubleAuthentification.objects.create(utilisateur=admin, secret="JBSWY3DPEHPK3PXP")
    assert reinitialiser(connecter(APIClient(), admin), eleve).status_code == 403


def test_avec_la_double_authentification_c_est_permis(admin, eleve):
    r = reinitialiser(connecter_avec_code(APIClient(), admin), eleve)
    assert r.status_code == 200
    eleve.refresh_from_db()
    assert eleve.check_password(r.data["mot_de_passe_provisoire"])


def test_une_session_qui_n_a_pas_donne_son_code_est_fermee(admin, eleve):
    connecter_avec_code(APIClient(), admin)
    assert reinitialiser(connecter(APIClient(), admin), eleve).status_code == 403
    eleve.refresh_from_db()
    assert eleve.check_password(MDP)


def test_un_prof_ou_un_eleve_avec_double_authentification_reste_refuse(terminale, creer_eleve, eleve):
    for qui in (creer_eleve(terminale, role="prof"), creer_eleve(terminale)):
        r = reinitialiser(connecter_avec_code(APIClient(), qui), eleve)
        assert r.status_code == 403 and r.data.get("code") != "totp_requis"      # il n'est pas admin : rien à activer


def test_le_reste_de_l_administration_ne_change_pas(admin, eleve):
    a = connecter(APIClient(), admin)
    assert a.get("/api/admin/eleves/").status_code == 200
    assert a.patch(f"/api/admin/eleves/{eleve.id}/", {"nom": "Sow"}, format="json").status_code == 200


# --- /gestion/ (admin Django) : la même règle, sinon on la contournerait par là ---------------------------------

NOUVEAU = "Baobab-geant-2026"


def test_gestion_refuse_sans_double_authentification(admin, eleve):
    c = connecter(Client(), admin)
    url = f"/gestion/comptes/utilisateur/{eleve.pk}/password/"
    assert c.get(url).status_code == 403
    assert c.post(url, {"password1": NOUVEAU, "password2": NOUVEAU, "usable_password": "true"}).status_code == 403
    assert c.post("/gestion/comptes/utilisateur/add/", {
        "identifiant": "awa-k7m4", "prenom": "Awa", "nom": "Essai", "password1": NOUVEAU, "password2": NOUVEAU,
        "usable_password": "true"}).status_code == 403
    eleve.refresh_from_db()
    assert eleve.check_password(MDP) and not Utilisateur.objects.filter(identifiant="awa-k7m4").exists()
    assert c.get(f"/gestion/comptes/utilisateur/{eleve.pk}/change/").status_code == 200      # consulter reste permis


def test_gestion_permet_avec_double_authentification(admin, eleve):
    c = connecter_avec_code(Client(), admin)
    url = f"/gestion/comptes/utilisateur/{eleve.pk}/password/"
    assert c.post(url, {"password1": NOUVEAU, "password2": NOUVEAU, "usable_password": "true"}).status_code == 302
    eleve.refresh_from_db()
    assert eleve.check_password(NOUVEAU)
    assert c.get("/gestion/comptes/utilisateur/add/").status_code == 200
