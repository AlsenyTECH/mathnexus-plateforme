"""Lot 5 : double authentification TOTP (admin et profs), obligatoire seulement avec TOTP_OBLIGATOIRE=1."""
import time

import pyotp
import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from comptes.models import DoubleAuthentification, JournalAudit
from conftest import MDP, connecter

pytestmark = pytest.mark.django_db


def code(secret, decalage=0):
    return pyotp.TOTP(secret).at(time.time() + decalage)


def enroler(client):
    r = client.post("/api/moi/totp/enrolement/", {"mot_de_passe": MDP}, format="json")
    assert r.status_code == 200, r.data
    assert r.data["uri"].startswith("otpauth://totp/") and "MathNexus" in r.data["uri"]
    secret = r.data["secret"]
    r = client.post("/api/moi/totp/activer/", {"code": code(secret)}, format="json")
    assert r.status_code == 200, r.data
    assert len(r.data["codes_secours"]) == 8
    return secret, r.data["codes_secours"]


def se_connecter(telephone):
    c = APIClient()
    r = c.post("/api/auth/connexion/", {"telephone": telephone, "mot_de_passe": MDP}, format="json")
    return c, r


def test_enrolement_puis_connexion_en_deux_temps(admin):
    secret, _ = enroler(connecter(APIClient(), admin))
    assert JournalAudit.objects.filter(action="totp_active").exists()
    c, r = se_connecter("771000000")
    assert r.status_code == 200 and r.data == {"totp": True}
    assert c.get("/api/moi/").status_code == 403                 # pas encore connecté
    assert c.post("/api/auth/totp/", {"code": "000000"}, format="json").status_code == 400
    r = c.post("/api/auth/totp/", {"code": code(secret, 30)}, format="json")   # le code suivant (celui-ci a servi)
    assert r.status_code == 200 and r.data["utilisateur"]["totp_active"] is True
    assert c.get("/api/moi/").status_code == 200


def test_un_code_ne_sert_qu_une_fois(admin):
    secret, _ = enroler(connecter(APIClient(), admin))
    c, _ = se_connecter("771000000")
    # Le code de l'activation, pris dans la base : recalculé avec l'heure, il change si 30 s ont tourné entre les deux
    # appels (le test échouait alors de temps en temps, sans faille réelle).
    deja = pyotp.TOTP(secret).at(DoubleAuthentification.objects.get(utilisateur=admin).dernier_pas * 30)
    assert c.post("/api/auth/totp/", {"code": deja}, format="json").status_code == 400


def test_code_de_secours_a_usage_unique(admin):
    _, secours = enroler(connecter(APIClient(), admin))
    c, _ = se_connecter("771000000")
    assert c.post("/api/auth/totp/", {"code": secours[0]}, format="json").status_code == 200
    c2, _ = se_connecter("771000000")
    assert c2.post("/api/auth/totp/", {"code": secours[0]}, format="json").status_code == 400


def test_trop_d_essais_il_faut_recommencer(admin):
    secret, _ = enroler(connecter(APIClient(), admin))
    c, _ = se_connecter("771000000")
    for _ in range(5):
        c.post("/api/auth/totp/", {"code": "123456"}, format="json")
    r = c.post("/api/auth/totp/", {"code": code(secret, 30)}, format="json")
    assert r.status_code in (400, 429)
    assert JournalAudit.objects.filter(action="totp_echec").count() >= 1


def test_la_connexion_par_l_admin_django_ne_contourne_pas_le_totp(admin, client):
    enroler(connecter(APIClient(), admin))
    client.post("/gestion/login/", {"username": "771000000", "password": MDP})
    assert client.get("/gestion/").status_code == 302          # renvoyé vers la connexion : le code n'a pas été donné


def test_obligatoire_bloque_le_prof_sans_totp(settings, terminale, creer_eleve):
    settings.TOTP_OBLIGATOIRE = True
    prof = creer_eleve(terminale, role="prof")
    eleve = creer_eleve(terminale)
    c = connecter(APIClient(), prof)
    r = c.get("/api/groupes/")
    assert r.status_code == 403 and r.json()["code"] == "totp_requis"
    s = c.get("/api/auth/session/").data
    assert s["destination"] == {"type": "double_authentification"} and s["utilisateur"]["totp_requis"]
    assert connecter(APIClient(), eleve).get("/api/groupes/").status_code == 200      # les élèves ne sont pas concernés
    enroler(c)
    assert c.get("/api/groupes/").status_code == 200


def test_desactiver(settings, admin):
    client = connecter(APIClient(), admin)
    secret, _ = enroler(client)
    settings.TOTP_OBLIGATOIRE = True
    r = client.post("/api/moi/totp/desactiver/", {"mot_de_passe": MDP, "code": code(secret, 30)}, format="json")
    assert r.status_code == 403
    settings.TOTP_OBLIGATOIRE = False
    assert client.post("/api/moi/totp/desactiver/", {"mot_de_passe": "faux", "code": code(secret, 30)}, format="json").status_code == 400
    assert client.post("/api/moi/totp/desactiver/", {"mot_de_passe": MDP, "code": code(secret, 30)}, format="json").status_code == 204
    assert not DoubleAuthentification.objects.filter(utilisateur=admin, active_le__isnull=False).exists()


def test_reinitialiser_par_la_commande(admin):
    enroler(connecter(APIClient(), admin))
    call_command("reinitialiser_totp", "771000000", "--oui")
    assert not DoubleAuthentification.objects.filter(utilisateur=admin).exists()
    assert JournalAudit.objects.filter(action="totp_reinitialise").exists()


def test_le_secret_n_est_jamais_renvoye_apres_activation(admin):
    client = connecter(APIClient(), admin)
    secret, _ = enroler(client)
    r = client.get("/api/moi/totp/")
    assert r.data["active"] is True and secret not in str(r.data)
    assert client.post("/api/moi/totp/enrolement/", {"mot_de_passe": MDP}, format="json").status_code == 400
