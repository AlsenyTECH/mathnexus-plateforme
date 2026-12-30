"""Lot 41c : l'admin crée des comptes d'élèves sans téléphone (1 à 60 à la fois)."""
import json
import threading
from concurrent.futures import ThreadPoolExecutor

import pytest
from django.db import connection
from rest_framework.test import APIClient

from comptes.models import JournalAudit, Utilisateur
from conftest import connecter, connecter_avec_code
from organisations.models import Groupe, Inscription

pytestmark = pytest.mark.django_db
URL = "/api/admin/eleves/"
MAJEUR = {"prenom": "Awa", "nom": "Essai", "mineur": False}
MINEUR = {"prenom": "Binta", "nom": "Essai", "mineur": True, "telephone_parent": "77 654 32 10", "accord_parent": True}


@pytest.fixture
def a(admin):
    return connecter_avec_code(APIClient(), admin)


def creer(client, groupe, *eleves, **plus):
    return client.post(URL, {"groupe": str(groupe.id), "eleves": list(eleves), **plus}, format="json")


# --- Droits -----------------------------------------------------------------------------------------------------

def test_admin_seul_et_avec_double_authentification(admin, terminale, creer_eleve):
    clients = [APIClient(), connecter_avec_code(APIClient(), creer_eleve(terminale)),
               connecter_avec_code(APIClient(), creer_eleve(terminale, role="prof")), connecter(APIClient(), admin)]
    avant = Utilisateur.objects.count()
    reponses = [creer(c, terminale, MAJEUR) for c in clients]
    assert [r.status_code for r in reponses] == [403] * 4
    assert reponses[-1].data["code"] == "totp_requis"
    assert Utilisateur.objects.count() == avant


def test_sans_jeton_csrf_c_est_refuse(admin, terminale):
    c = connecter_avec_code(APIClient(enforce_csrf_checks=True), admin)
    assert creer(c, terminale, MAJEUR).status_code == 403
    assert not Utilisateur.objects.filter(prenom="Awa").exists()


# --- Créer ------------------------------------------------------------------------------------------------------

def test_creer_un_mineur_puis_le_connecter(a, admin, terminale):
    r = creer(a, terminale, MINEUR)
    assert r.status_code == 201, r.data
    e = r.data["eleves"][0]
    u = Utilisateur.objects.get(prenom="Binta")
    assert u.telephone is None and u.identifiant.startswith("binta-") and e["identifiant"] == u.identifiant
    assert (u.statut, u.telephone_parent, u.accord_parent_par) == ("actif", "+221776543210", admin)
    assert e["mineur"] is True and e["accord_parent_le"] == u.accord_parent_le
    assert e["classes"] == [{"id": str(terminale.id), "nom": terminale.nom, "statut": "validee"}]
    assert Inscription.objects.get(utilisateur=u).valide_par == admin
    assert u.doit_changer_mot_de_passe and u.mot_de_passe_provisoire_le is not None
    r = APIClient().post("/api/auth/connexion/", {"identifiant": e["identifiant"],
                                                  "mot_de_passe": e["mot_de_passe_provisoire"]}, format="json")
    assert r.status_code == 200 and r.data["destination"] == {"type": "changer_mot_de_passe"}


def test_creer_une_classe_dans_l_ordre_de_la_liste(a, terminale):
    r = creer(a, terminale, *({**MAJEUR, "nom": f"Essai {chr(65 + i)}"} for i in range(5)))
    assert r.status_code == 201
    assert [e["nom"] for e in r.data["eleves"]] == [f"Essai {x}" for x in "ABCDE"]
    assert len({e["identifiant"] for e in r.data["eleves"]}) == len({e["mot_de_passe_provisoire"] for e in r.data["eleves"]}) == 5


def test_le_mot_de_passe_n_est_montre_qu_une_fois(a, terminale):
    e = creer(a, terminale, MAJEUR).data["eleves"][0]
    for url in (URL, f"{URL}{e['id']}/"):
        assert e["mot_de_passe_provisoire"] not in a.get(url).content.decode()


def test_le_journal_ne_contient_aucune_donnee_personnelle(a, admin, terminale):
    r = creer(a, terminale, MINEUR, MAJEUR)
    entrees = JournalAudit.objects.filter(action="eleve_cree_sans_telephone").order_by("id")
    assert [j.cible for j in entrees] == [e["id"] for e in r.data["eleves"]]
    assert [j.details for j in entrees] == [{"groupe": str(terminale.id), "accord_parent": True},
                                            {"groupe": str(terminale.id), "accord_parent": False}]
    assert {j.acteur for j in entrees} == {admin}
    tout = json.dumps([[j.cible, j.details] for j in entrees])
    for e in r.data["eleves"]:
        for secret in (e["prenom"], e["nom"], e["identifiant"], e["mot_de_passe_provisoire"]):
            assert secret not in tout
    assert "776543210" not in tout


# --- Entrées refusées : tout ou rien ----------------------------------------------------------------------------

@pytest.mark.parametrize("ligne, champ", [
    ({**MINEUR, "telephone_parent": ""}, "telephone_parent"),
    ({**MINEUR, "telephone_parent": "12"}, "telephone_parent"),
    ({**MINEUR, "accord_parent": False}, "accord_parent"),
    ({k: v for k, v in MINEUR.items() if k != "accord_parent"}, "accord_parent"),
    ({"prenom": "Awa", "nom": "Essai"}, "mineur"),          # jamais supposé majeur
    ({**MAJEUR, "prenom": "   "}, "prenom"),
    ({**MAJEUR, "nom": "x" * 81}, "nom"),
])
def test_une_ligne_fausse_et_rien_n_est_cree(a, terminale, ligne, champ):
    r = creer(a, terminale, MAJEUR, ligne)
    assert r.status_code == 400
    erreurs = r.json()["eleves"]
    assert list(erreurs) == ["1"] and list(erreurs["1"]) == [champ]        # le rang et le champ à corriger
    assert not Utilisateur.objects.filter(is_superuser=False).exists()


def test_de_1_a_60_eleves(a, terminale):
    assert creer(a, terminale).status_code == 400
    assert creer(a, terminale, *({**MAJEUR, "nom": f"N{i}"} for i in range(61))).status_code == 400
    assert not Utilisateur.objects.filter(is_superuser=False).exists()


def test_classe_inconnue_ou_archivee(a, terminale):
    Groupe.objects.filter(pk=terminale.pk).update(archive=True)
    assert creer(a, terminale, MAJEUR).status_code == 400
    assert a.post(URL, {"groupe": "pas-un-id", "eleves": [MAJEUR]}, format="json").status_code == 400
    assert not Utilisateur.objects.filter(is_superuser=False).exists()


def test_un_majeur_ne_garde_ni_parent_ni_accord(a, terminale):
    r = creer(a, terminale, {**MINEUR, "mineur": False})
    u = Utilisateur.objects.get(pk=r.data["eleves"][0]["id"])
    assert (u.telephone_parent, u.accord_parent_le, u.accord_parent_par) == ("", None, None)


def test_les_champs_en_trop_sont_ignores(a, terminale):
    r = creer(a, terminale, {**MAJEUR, "is_superuser": True, "identifiant": "chef-k7m4", "statut": "suspendu"})
    u = Utilisateur.objects.get(pk=r.data["eleves"][0]["id"])
    assert not u.is_superuser and u.statut == "actif" and u.identifiant.startswith("awa-")


@pytest.mark.django_db(transaction=True)
@pytest.mark.skipif(connection.vendor != "postgresql", reason="SQLite ne verrouille pas les lignes")
def test_bouton_touche_deux_fois_une_seule_classe_creee(admin, terminale):
    """Deux demandes identiques en même temps : la seconde attend le verrou de la classe, puis voit les homonymes."""
    clients = [connecter_avec_code(APIClient(), admin) for _ in range(2)]
    depart = threading.Barrier(2)

    def envoyer(client):
        try:
            depart.wait()
            return creer(client, terminale, MAJEUR, MINEUR).status_code
        finally:
            connection.close()

    with ThreadPoolExecutor(2) as fils:
        assert sorted(fils.map(envoyer, clients)) == [201, 409]
    assert Utilisateur.objects.filter(is_superuser=False).count() == 2


# --- Homonymes : sans numéro, rien d'autre ne montre un doublon ---------------------------------------------------

def test_un_homonyme_de_la_classe_demande_confirmation(a, terminale):
    creer(a, terminale, MAJEUR)
    r = creer(a, terminale, {**MAJEUR, "prenom": "AWÀ", "nom": " essai "}, {**MAJEUR, "prenom": "Coumba"})
    assert r.status_code == 409 and r.data["code"] == "homonymes" and r.data["lignes"] == [0]
    assert Utilisateur.objects.filter(is_superuser=False).count() == 1
    r = creer(a, terminale, {**MAJEUR, "prenom": "AWÀ"}, confirmer_homonymes=True)
    assert r.status_code == 201 and Utilisateur.objects.filter(is_superuser=False).count() == 2


def test_un_homonyme_dans_la_liste_aussi(a, terminale):
    r = creer(a, terminale, MAJEUR, MINEUR, MAJEUR)
    assert r.status_code == 409 and r.data["lignes"] == [2]


def test_un_homonyme_d_une_autre_classe_ne_gene_pas(a, terminale, prepa):
    creer(a, prepa, MAJEUR)
    assert creer(a, terminale, MAJEUR).status_code == 201
