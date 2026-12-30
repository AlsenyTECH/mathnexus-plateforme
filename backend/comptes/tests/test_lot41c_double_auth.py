"""Lot 41c : créer un compte sans téléphone ou redonner un mot de passe, avec et sans double authentification.

Pendant la phase de test, `TOTP_OBLIGATOIRE` est éteint (choix d'Alseny) : l'admin agit avec son seul mot de passe. Allumé,
ce réglage doit fermer ces actions partout, `/gestion/` compris : c'est ce que ces tests garantissent.
"""
import pytest
from django.test import Client
from rest_framework.test import APIClient

from comptes.models import DoubleAuthentification, Utilisateur
from conftest import MDP, connecter, connecter_avec_code

pytestmark = pytest.mark.django_db
NOUVEAU = "Baobab-geant-2026"


@pytest.fixture
def eleve(terminale, creer_eleve):
    return creer_eleve(terminale)


def reinitialiser(client, u):
    return client.post(f"/api/admin/comptes/{u.id}/reinitialiser-mot-de-passe/")


def creer(client, groupe):
    return client.post("/api/admin/eleves/", {"groupe": str(groupe.id), "eleves": [
        {"prenom": "Awa", "nom": "Essai", "mineur": False}]}, format="json")


def changer_par_gestion(client, u):
    return client.post(f"/gestion/comptes/utilisateur/{u.pk}/password/",
                       {"password1": NOUVEAU, "password2": NOUVEAU, "usable_password": "true"})


def test_reglage_eteint_l_admin_agit_sans_code(admin, eleve, terminale, settings):
    settings.TOTP_OBLIGATOIRE = False
    a = connecter(APIClient(), admin)
    assert reinitialiser(a, eleve).status_code == 200
    assert creer(a, terminale).status_code == 201


@pytest.mark.parametrize("commence", [False, True])      # un enrôlement pas confirmé ne suffit pas
def test_reglage_allume_rien_sans_double_authentification(admin, eleve, terminale, settings, commence):
    settings.TOTP_OBLIGATOIRE = True
    if commence:
        DoubleAuthentification.objects.create(utilisateur=admin, secret="JBSWY3DPEHPK3PXP")
    a = connecter(APIClient(), admin)
    for r in (reinitialiser(a, eleve), creer(a, terminale)):
        assert r.status_code == 403 and r.json()["code"] == "totp_requis"
    assert changer_par_gestion(connecter(Client(), admin), eleve).url == "/compte/securite"
    eleve.refresh_from_db()
    assert eleve.check_password(MDP) and not Utilisateur.objects.filter(prenom="Awa").exists()


def test_reglage_allume_tout_marche_avec_double_authentification(admin, eleve, terminale, settings):
    settings.TOTP_OBLIGATOIRE = True
    a = connecter_avec_code(APIClient(), admin)
    assert reinitialiser(a, eleve).status_code == 200
    assert creer(a, terminale).status_code == 201
    assert changer_par_gestion(connecter_avec_code(Client(), admin), eleve).status_code == 302
    eleve.refresh_from_db()
    assert eleve.check_password(NOUVEAU)


def test_activee_une_session_sans_code_est_fermee_meme_reglage_eteint(admin, eleve, settings):
    settings.TOTP_OBLIGATOIRE = False
    connecter_avec_code(APIClient(), admin)
    assert reinitialiser(connecter(APIClient(), admin), eleve).status_code == 403
    eleve.refresh_from_db()
    assert eleve.check_password(MDP)
