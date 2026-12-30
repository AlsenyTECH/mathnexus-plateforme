"""Lot 41c : la fiche d'un élève sans téléphone (recherche, numéro ajouté ou retiré, accord du parent, suivi)."""
import pytest
from rest_framework.test import APIClient

from comptes.models import JournalAudit, Utilisateur
from conftest import MDP, connecter
from organisations.models import Inscription

pytestmark = pytest.mark.django_db


@pytest.fixture
def a(admin):
    return connecter(APIClient(), admin)


@pytest.fixture
def awa(terminale):
    u = Utilisateur.objects.create_user(identifiant="awa-k7m4", password=MDP, prenom="Awa", nom="Essai", statut="actif")
    Inscription.objects.create(utilisateur=u, groupe=terminale).valider(par=None)
    return u


def modifier(client, u, **champs):
    r = client.patch(f"/api/admin/eleves/{u.id}/", champs, format="json")
    u.refresh_from_db()
    return r


def test_la_liste_montre_l_identifiant(a, awa):
    e = a.get("/api/admin/eleves/").data[0]
    assert (e["identifiant"], e["telephone"], e["accord_parent_le"]) == ("awa-k7m4", None, None)


@pytest.mark.parametrize("q", ["k7m4", "awa-k7m4", "AWA-K7M4", "awa k7m4"])
def test_recherche_par_identifiant(a, awa, creer_eleve, terminale, q):
    creer_eleve(terminale)
    assert [e["id"] for e in a.get("/api/admin/eleves/", {"q": q}).data] == [str(awa.id)]


def test_modifier_un_compte_sans_telephone(a, awa):
    assert modifier(a, awa, nom="Sow").status_code == 200
    assert (awa.nom, awa.telephone, awa.identifiant) == ("Sow", None, "awa-k7m4")


def test_l_identifiant_ne_se_modifie_pas(a, awa):
    modifier(a, awa, identifiant="chef-k7m4")
    assert awa.identifiant == "awa-k7m4"


def test_ajouter_un_numero_garde_l_identifiant(a, awa):
    assert modifier(a, awa, telephone="771234567").status_code == 200
    assert (awa.telephone, awa.identifiant) == ("+221771234567", "awa-k7m4")
    for saisie in ("771234567", "awa-k7m4"):         # les deux ouvrent le même compte
        r = APIClient().post("/api/auth/connexion/", {"identifiant": saisie, "mot_de_passe": MDP}, format="json")
        assert r.status_code == 200


# --- Téléphone perdu : retirer le numéro ------------------------------------------------------------------------

def test_retirer_le_numero_donne_un_identifiant_et_deconnecte(a, creer_eleve, terminale):
    u = creer_eleve(terminale, telephone="771234567")
    c = APIClient()
    c.post("/api/auth/connexion/", {"identifiant": "771234567", "mot_de_passe": MDP}, format="json")
    assert c.get("/api/moi/").status_code == 200
    r = modifier(a, u, telephone=None)
    assert r.status_code == 200, r.data
    assert u.telephone is None and u.identifiant and r.data["identifiant"] == u.identifiant
    assert c.get("/api/moi/").status_code in (401, 403)
    connexion = lambda s: APIClient().post("/api/auth/connexion/", {"identifiant": s, "mot_de_passe": MDP}, format="json")
    assert connexion(u.identifiant).status_code == 200 and connexion("771234567").status_code == 400
    assert JournalAudit.objects.get(action="eleve_modifie").details == {"champs": ["identifiant", "telephone"]}


def test_un_identifiant_deja_donne_est_repris(a, awa):
    modifier(a, awa, telephone="771234567")
    modifier(a, awa, telephone=None)
    assert (awa.telephone, awa.identifiant) == (None, "awa-k7m4")


def test_un_champ_vide_n_efface_pas_le_numero(a, creer_eleve, terminale):
    """L'écran actuel envoie "" si l'on vide la case par erreur : seul null retire le numéro."""
    u = creer_eleve(terminale, telephone="771234567")
    assert modifier(a, u, telephone="").status_code == 400
    assert u.telephone == "+221771234567"


# --- Accord du parent -------------------------------------------------------------------------------------------

def test_un_mineur_sans_telephone_a_besoin_de_l_accord(a, admin, awa):
    r = modifier(a, awa, mineur=True, telephone_parent="776543210")
    assert r.status_code == 400 and "accord_parent" in r.data and awa.telephone_parent == ""
    r = modifier(a, awa, mineur=True, telephone_parent="776543210", accord_parent=True)
    assert r.status_code == 200 and awa.accord_parent_par == admin and r.data["accord_parent_le"] == awa.accord_parent_le
    assert "accord_parent" in JournalAudit.objects.get(action="eleve_modifie").details["champs"]
    note_le = awa.accord_parent_le
    assert modifier(a, awa, nom="Sow", accord_parent=True).status_code == 200
    assert awa.accord_parent_le == note_le              # déjà noté : la date ne bouge pas
    r = modifier(a, awa, accord_parent=False)
    assert r.status_code == 400 and awa.accord_parent_le == note_le


def test_retirer_le_numero_d_un_mineur_demande_l_accord(a, creer_eleve, terminale):
    u = creer_eleve(terminale, telephone="771234567")
    modifier(a, u, mineur=True, telephone_parent="776543210")
    assert u.accord_parent_le is None                   # compte avec numéro : comme avant, sans accord noté
    r = modifier(a, u, telephone=None)
    assert r.status_code == 400 and "accord_parent" in r.data and u.telephone
    assert modifier(a, u, telephone=None, accord_parent=True).status_code == 200


def test_devenu_majeur_l_accord_s_efface(a, awa):
    modifier(a, awa, mineur=True, telephone_parent="776543210", accord_parent=True)
    modifier(a, awa, mineur=False)
    assert (awa.telephone_parent, awa.accord_parent_le, awa.accord_parent_par) == ("", None, None)


# --- Suivi ------------------------------------------------------------------------------------------------------

def test_le_suivi_montre_l_identifiant(a, awa, terminale):
    base = f"/api/groupes/{terminale.id}/eleves/{awa.id}/"
    for url in (base, f"{base}bilan/"):
        r = a.get(url)
        assert r.status_code == 200, url
        assert (r.data["identifiant"], r.data["telephone"]) == ("awa-k7m4", None)
