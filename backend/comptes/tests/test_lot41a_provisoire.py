"""Lot 41a : le mot de passe provisoire vaut 7 jours et n'ouvre qu'une chose, le changement de mot de passe."""
import datetime

import pytest
from django.urls import URLPattern, URLResolver, get_resolver
from django.utils import timezone
from rest_framework.test import APIClient

from comptes.models import Utilisateur
from conftest import MDP, connecter, connecter_avec_code

pytestmark = pytest.mark.django_db

TEL, NOUVEAU = "772223344", "Nouveau-cahier-2027"


@pytest.fixture
def eleve(creer_eleve, terminale):
    """Un élève qui vient de recevoir un mot de passe provisoire (MDP)."""
    u = creer_eleve(terminale, telephone=TEL)
    u.donner_mot_de_passe_provisoire(MDP)
    u.save()
    return u


def vieillir(u, **duree):
    Utilisateur.objects.filter(pk=u.pk).update(mot_de_passe_provisoire_le=timezone.now() - datetime.timedelta(**duree))


def se_connecter(mdp=MDP):
    c = APIClient()
    return c, c.post("/api/auth/connexion/", {"telephone": TEL, "mot_de_passe": mdp}, format="json")


def changer(client, actuel=MDP, nouveau=NOUVEAU):
    return client.post("/api/moi/mot-de-passe/", {"actuel": actuel, "nouveau": nouveau}, format="json")


# --- 7 jours ------------------------------------------------------------------------------------------------

def test_valable_sept_jours(eleve):
    vieillir(eleve, days=6, hours=23)
    _, r = se_connecter()
    assert r.status_code == 200 and r.data["destination"] == {"type": "changer_mot_de_passe"}


def test_refuse_apres_sept_jours(eleve):
    vieillir(eleve, days=7, minutes=1)
    c, r = se_connecter()
    assert r.status_code == 403 and "plus valable" in r.data["detail"]
    assert c.get("/api/auth/session/").data["utilisateur"] is None


def test_perime_ne_se_voit_qu_avec_le_bon_mot_de_passe(eleve):
    vieillir(eleve, days=8)
    _, r = se_connecter("faux")
    assert r.status_code == 400 and r.data == {"detail": "Identifiants incorrects."}


def test_une_session_restee_ouverte_ne_contourne_pas_les_sept_jours(eleve):
    c, _ = se_connecter()
    vieillir(eleve, days=8)
    r = changer(c)
    assert r.status_code == 403 and "plus valable" in r.data["detail"]
    eleve.refresh_from_db()
    assert eleve.check_password(MDP)


def test_un_mot_de_passe_choisi_n_expire_pas(eleve):
    c, _ = se_connecter()
    assert changer(c).status_code == 200
    eleve.refresh_from_db()
    assert eleve.mot_de_passe_provisoire_le is None and not eleve.doit_changer_mot_de_passe
    assert se_connecter(NOUVEAU)[1].status_code == 200


def test_chaque_mot_de_passe_donne_par_l_admin_porte_sa_date(admin, eleve, terminale):
    a = connecter_avec_code(APIClient(), admin)
    vieillir(eleve, days=30)
    r = a.post(f"/api/admin/comptes/{eleve.id}/reinitialiser-mot-de-passe/")
    assert se_connecter(r.data["mot_de_passe_provisoire"])[1].status_code == 200

    r = a.post(f"/api/admin/groupes/{terminale.id}/importer/",
               {"eleves": [{"prenom": "Élève", "nom": "Essai", "telephone": "773334455"}]}, format="json")
    assert r.status_code == 201, r.data
    importe = Utilisateur.objects.get(telephone="+221773334455")
    assert importe.doit_changer_mot_de_passe and importe.mot_de_passe_provisoire_le is not None


# --- Le serveur refuse tout le reste ----------------------------------------------------------------------------

def adresses(motifs=None, prefixe="/"):
    """Toutes les routes de l'API, avec une valeur plausible à la place de chaque paramètre."""
    for m in motifs if motifs is not None else get_resolver().url_patterns:
        chemin = prefixe + str(m.pattern)
        if isinstance(m, URLResolver):
            yield from adresses(m.url_patterns, chemin)
        elif isinstance(m, URLPattern):
            for nom, conv in m.pattern.converters.items():
                valeur = {"UUIDConverter": "00000000-0000-4000-8000-000000000000", "IntConverter": "1"}
                chemin = chemin.replace(f"<{_type(conv)}:{nom}>", valeur.get(type(conv).__name__, "x")).replace(f"<{nom}>", "x")
            yield chemin


def _type(conv):
    return {"UUIDConverter": "uuid", "IntConverter": "int", "SlugConverter": "slug", "StringConverter": "str", "PathConverter": "path"}[type(conv).__name__]


def test_toute_l_api_est_fermee_sauf_la_liste_permise(eleve):
    """Parcourt les vraies routes : une route ajoutée demain est fermée sans qu'on y pense."""
    c, _ = se_connecter()
    api = [a for a in adresses() if a.startswith("/api/")]
    assert len(api) > 100 and not any("<" in a for a in api)

    def fermee(adresse):
        r = c.get(adresse)
        return r.status_code == 403 and r.json().get("code") == "mot_de_passe_a_changer"

    ouvertes = {a for a in api if not fermee(a)}
    assert ouvertes == {
        "/api/auth/csrf/", "/api/auth/session/", "/api/auth/inscription/", "/api/auth/connexion/", "/api/auth/deconnexion/",
        "/api/auth/mot-de-passe-oublie/", "/api/auth/totp/", "/api/moi/", "/api/moi/mot-de-passe/", "/api/sante/",
        "/api/erreurs-client/",
    }


def test_apres_le_changement_tout_s_ouvre(eleve):
    c, _ = se_connecter()
    assert c.get("/api/groupes/").status_code == 403
    assert changer(c).status_code == 200
    assert c.get("/api/groupes/").status_code == 200


def test_l_admin_django_est_ferme_aussi(admin):
    admin.donner_mot_de_passe_provisoire(MDP)
    admin.save()
    c = connecter(APIClient(), admin)
    r = c.get("/gestion/")
    assert r.status_code == 302 and r.url == "/mot-de-passe"
    assert c.get("/api/admin/eleves/").status_code == 403


def test_avec_la_double_authentification_obligatoire_on_n_est_pas_coince(admin, settings):
    """D'abord le mot de passe, puis la double authentification : aucun des deux ne ferme la porte de l'autre."""
    settings.TOTP_OBLIGATOIRE = True
    admin.donner_mot_de_passe_provisoire(MDP)
    admin.save()
    c = connecter(APIClient(), admin)
    assert c.post("/api/moi/totp/enrolement/", {"mot_de_passe": MDP}, format="json").json()["code"] == "mot_de_passe_a_changer"
    r = changer(c)
    assert r.status_code == 200 and r.data["destination"] == {"type": "double_authentification"}
    assert c.get("/api/admin/eleves/").json()["code"] == "totp_requis"
    assert c.post("/api/moi/totp/enrolement/", {"mot_de_passe": NOUVEAU}, format="json").status_code == 200


# --- Comptes qui existaient avant le lot ------------------------------------------------------------------------

def test_la_migration_donne_sept_jours_aux_comptes_en_attente_de_changement(eleve, creer_eleve):
    from importlib import import_module

    from django.apps import apps

    choisi = creer_eleve()
    Utilisateur.objects.filter(pk=eleve.pk).update(mot_de_passe_provisoire_le=None)
    import_module("comptes.migrations.0005_mot_de_passe_provisoire_le").dater(apps, None)
    eleve.refresh_from_db()
    choisi.refresh_from_db()
    assert timezone.now() - eleve.mot_de_passe_provisoire_le < datetime.timedelta(minutes=1)
    assert choisi.mot_de_passe_provisoire_le is None


def test_un_admin_neuf_a_sept_jours_et_changer_la_variable_en_redonne_sept(monkeypatch, db):
    from django.core.management import call_command

    monkeypatch.setattr("comptes.management.commands.initialiser_plateforme.DOSSIER_PAQUETS",
                        __import__("pathlib").Path("/dossier-absent"))
    monkeypatch.setenv("ADMIN_TELEPHONE", TEL)
    monkeypatch.setenv("ADMIN_MOT_DE_PASSE_PROVISOIRE", "Premier-provisoire-1")
    call_command("initialiser_plateforme", verbosity=0)
    a = Utilisateur.objects.get()
    assert a.mot_de_passe_provisoire_le is not None
    vieillir(a, days=8)
    call_command("initialiser_plateforme", verbosity=0)
    assert se_connecter("Premier-provisoire-1")[1].status_code == 403
    monkeypatch.setenv("ADMIN_MOT_DE_PASSE_PROVISOIRE", "Second-provisoire-2")
    call_command("initialiser_plateforme", verbosity=0)
    assert se_connecter("Second-provisoire-2")[1].status_code == 200
