"""Lot 41b : un compte peut avoir un identifiant (« awa-k7m4 ») à la place d'un numéro de téléphone."""
import datetime
import re

import pytest
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.db import IntegrityError, connection, transaction
from django.db.migrations.executor import MigrationExecutor
from django.test import Client
from rest_framework.test import APIClient

from comptes import totp
from comptes.bilan import donnees_reelles
from comptes.identifiant import nouvel_identifiant
from comptes.models import DoubleAuthentification, JournalAudit, Utilisateur
from conftest import MDP, connecter, connecter_avec_code

pytestmark = pytest.mark.django_db

IDENT, TEL = "awa-k7m4", "772223344"


@pytest.fixture
def awa(db):
    """Une élève sans téléphone."""
    return Utilisateur.objects.create_user(identifiant=IDENT, password=MDP, prenom="Awa", nom="Essai", statut="actif")


def se_connecter(saisie, mdp=MDP, champ="identifiant"):
    c = APIClient()
    return c, c.post("/api/auth/connexion/", {champ: saisie, "mot_de_passe": mdp}, format="json")


# --- La base : au moins l'un des deux ----------------------------------------------------------------------

@pytest.mark.parametrize("champs", [
    {}, {"telephone": None, "identifiant": None}, {"telephone": ""}, {"identifiant": ""},
    {"telephone": "", "identifiant": IDENT}, {"telephone": "+221772223344", "identifiant": ""},
])
def test_la_base_refuse_un_compte_sans_rien_ou_avec_du_vide(champs):
    """`create` direct : c'est la contrainte de la base qui parle, pas le code Python."""
    with pytest.raises(IntegrityError), transaction.atomic():
        Utilisateur.objects.create(prenom="E", nom="T", password="x", **champs)


def test_l_un_l_autre_ou_les_deux_et_plusieurs_comptes_sans_telephone():
    for champs in ({"identifiant": IDENT}, {"identifiant": "awa-b2c3"}, {"telephone": "+221770000011"},
                   {"telephone": "+221770000012", "identifiant": "ali-k7m4"}):
        Utilisateur.objects.create(prenom="E", nom="T", password="x", **champs)
    assert Utilisateur.objects.filter(telephone=None).count() == 2


def test_deux_comptes_n_ont_jamais_le_meme_identifiant(awa):
    with pytest.raises(IntegrityError), transaction.atomic():
        Utilisateur.objects.create_user(identifiant=IDENT, password=MDP, prenom="Awa", nom="Autre")


def test_create_user_exige_l_un_des_deux():
    with pytest.raises(ValueError):
        Utilisateur.objects.create_user(password=MDP, prenom="E", nom="T")


@pytest.mark.parametrize("mauvais", ["771234567", "awa", "awa-k7", "-k7m4", "awa7-k7m4", "awa-k7m4!"])
def test_un_identifiant_mal_forme_est_refuse(mauvais):
    with pytest.raises(ValidationError):
        Utilisateur.objects.create_user(identifiant=mauvais, password=MDP, prenom="E", nom="T")


# --- L'identifiant proposé --------------------------------------------------------------------------------

@pytest.mark.parametrize("prenom, debut", [
    ("Awa", "awa"), ("Élodie", "elodie"), ("Mame Diarra", "mame"), ("Marie-Louise", "marie"), ("N'Deye", "ndeye"),
    ("عائشة", "eleve"), ("", "eleve"), ("A" * 80, "a" * 20),
])
def test_prenom_puis_quatre_caracteres_au_hasard(prenom, debut):
    ident = nouvel_identifiant(prenom)
    assert re.fullmatch(debut + r"-[bcdfghjkmnpqrstvwxz2-9]{4}", ident), ident


def test_un_identifiant_deja_pris_n_est_pas_propose(awa, monkeypatch):
    tirages = iter("k7m4" + "b2c3")
    monkeypatch.setattr("comptes.identifiant.secrets.choice", lambda _: next(tirages))
    assert nouvel_identifiant("Awa") == "awa-b2c3"


# --- Se connecter avec l'un ou l'autre -------------------------------------------------------------------------

@pytest.mark.parametrize("saisie", [IDENT, "AWA-K7M4", " Awa-k7m4 ", "awa k7m4", "awa–k7m4", "awak7m4", "Àwa-k7m4"])
def test_connexion_par_identifiant_meme_tape_autrement(awa, saisie):
    _, r = se_connecter(saisie)
    assert r.status_code == 200, r.data
    assert r.data["utilisateur"]["identifiant"] == IDENT and r.data["utilisateur"]["telephone"] is None


def test_un_compte_qui_a_les_deux_entre_avec_les_deux(creer_eleve):
    u = creer_eleve(telephone=TEL)
    u.identifiant = IDENT
    u.save()
    for saisie in (TEL, "+221 77 222 33 44", IDENT):
        assert se_connecter(saisie)[1].data["utilisateur"]["id"] == str(u.id)


def test_l_ancienne_application_en_cache_envoie_encore_telephone(creer_eleve):
    creer_eleve(telephone=TEL)
    assert se_connecter(TEL, champ="telephone")[1].status_code == 200


@pytest.mark.parametrize("corps", [{}, {"identifiant": None}, {"identifiant": ["awa-k7m4"]}, {"identifiant": "a" * 500}])
def test_une_saisie_illisible_donne_la_meme_reponse(corps):
    r = APIClient().post("/api/auth/connexion/", {**corps, "mot_de_passe": MDP}, format="json")
    assert r.status_code == 400 and r.data == {"detail": "Identifiants incorrects."}


def test_un_compte_sans_numero_ne_s_ouvre_pas_avec_une_saisie_vide(awa):
    """telephone vaut NULL : une saisie vide ou « None » ne doit jamais retomber dessus."""
    for saisie in ("", " ", "None", "null"):
        assert se_connecter(saisie)[1].status_code == 400
        with pytest.raises(Utilisateur.DoesNotExist):
            Utilisateur.objects.get_by_natural_key(saisie)
    with pytest.raises(Utilisateur.DoesNotExist):
        Utilisateur.objects.get_by_natural_key(None)


# --- Limites du lot 41a : un seul compteur par compte ---------------------------------------------------------

def test_changer_de_facon_d_entrer_ne_donne_pas_d_essais_en_plus(creer_eleve):
    u = creer_eleve(telephone=TEL)
    u.identifiant = IDENT
    u.save()
    codes = [se_connecter(s, "faux")[1].status_code for s in (TEL, IDENT, TEL, "AWA K7M4", TEL, IDENT)]
    assert codes == [400] * 5 + [429]


def test_un_identifiant_inconnu_est_limite_comme_un_vrai(awa):
    def codes(saisies):
        return [(r.status_code, r.data) for r in (se_connecter(s, "faux")[1] for s in saisies)]

    vrai = codes([IDENT, "AWA K7M4"] * 3)
    assert vrai == codes(["ali-b2c3", "ALI B2C3"] * 3) and vrai[-1][0] == 429


# --- Le reste de l'application, avec un compte sans téléphone ---------------------------------------------------

def test_l_admin_donne_un_mot_de_passe_provisoire(awa, admin):
    r = connecter_avec_code(APIClient(), admin).post(f"/api/admin/comptes/{awa.id}/reinitialiser-mot-de-passe/")
    assert r.status_code == 200 and r.data["identifiant"] == IDENT and r.data["telephone"] is None
    c, r = se_connecter(IDENT, r.data["mot_de_passe_provisoire"])
    assert r.data["destination"] == {"type": "changer_mot_de_passe"}


def test_django_admin_accepte_l_identifiant_et_montre_le_compte(awa, admin):
    admin.identifiant = "prof-k7m4"
    admin.save()
    c = Client()
    r = c.post("/gestion/login/?next=/gestion/", {"username": "Prof K7M4", "password": MDP})
    assert r.status_code == 302
    fiche = f"/gestion/comptes/utilisateur/{awa.pk}/change/"
    assert IDENT in c.get(fiche).content.decode()
    assert IDENT in c.get("/gestion/comptes/utilisateur/?q=k7m4").content.decode()
    # Vider les deux : un message, pas une erreur 500.
    r = c.post(fiche, {"telephone": "", "identifiant": "", "prenom": "Awa", "nom": "Essai", "statut": "actif", "is_active": "on"})
    assert r.status_code == 200 and "Un téléphone ou un identifiant est obligatoire." in r.content.decode()


def test_le_nom_du_compte_ne_montre_jamais_none(awa):
    assert str(awa) == "Awa Essai (awa-k7m4)"
    assert "awa-k7m4" in totp.uri(awa, totp.nouveau_secret())


def test_retirer_la_double_authentification_par_identifiant(awa):
    DoubleAuthentification.objects.create(utilisateur=awa, secret="x")
    call_command("reinitialiser_totp", "Awa K7M4", oui=True, verbosity=0)
    assert not DoubleAuthentification.objects.exists()


def test_le_bilan_compte_les_eleves_sans_telephone(awa):
    """NULL n'est « ni dans la liste ni hors de la liste » en SQL : sans attention, ces comptes disparaîtraient."""
    assert "1 compte(s) autre(s) que l'admin" in donnees_reelles(["+221772223344"])


def test_copier_la_base_garde_les_liens_vers_un_compte_sans_telephone(awa, tmp_path):
    """L'export désigne un compte par sa « clé naturelle » : c'était le numéro, donc rien pour Awa."""
    JournalAudit.objects.create(acteur=awa, action="essai")
    fichier = tmp_path / "base.json"
    with fichier.open("w", encoding="utf-8") as f:
        call_command("exporter_base", stdout=f)
    JournalAudit.objects.all().delete()
    call_command("loaddata", str(fichier), verbosity=0)
    assert JournalAudit.objects.get(action="essai").acteur == awa


# --- La migration --------------------------------------------------------------------------------------------

@pytest.mark.django_db(transaction=True)
def test_la_migration_garde_les_comptes_existants():
    def migrer(cible):
        ex = MigrationExecutor(connection)
        ex.migrate(cible)
        return MigrationExecutor(connection).loader.project_state(cible).apps

    try:
        avant = migrer([("comptes", "0005_mot_de_passe_provisoire_le")])
        ancien = avant.get_model("comptes", "Utilisateur").objects.create(
            telephone="+221770001122", password="x", prenom="E", nom="T",
            mot_de_passe_provisoire_le=datetime.datetime(2026, 12, 20, tzinfo=datetime.UTC))
        apres = migrer([("comptes", "0006_identifiant")])
        # Le modèle tel qu'il était à la 0006 : celui d'aujourd'hui a des colonnes que cette base n'a pas encore.
        u = apres.get_model("comptes", "Utilisateur").objects.get()
        assert (u.pk, u.telephone, u.identifiant) == (ancien.pk, "+221770001122", None)
        assert u.mot_de_passe_provisoire_le.day == 20
    finally:
        migrer(MigrationExecutor(connection).loader.graph.leaf_nodes())
