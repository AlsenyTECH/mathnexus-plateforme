"""Lot 25 : les comptes des élèves (Administration › Élèves), « Mot de passe oublié ? », session perdue."""
import os

import pytest

from comptes.models import DemandeMotDePasse, JournalAudit, Utilisateur
from conftest import MDP, connecter, connecter_avec_code
from devoirs import fichiers
from devoirs.models import Devoir, Photo, Rendu
from organisations.models import Inscription


@pytest.fixture
def eleve(terminale, creer_eleve):
    return creer_eleve(terminale)


def test_seul_l_admin_gere_les_eleves(client_api, terminale, creer_eleve, eleve):
    prof = creer_eleve(terminale, role="prof")
    for qui in (None, eleve, prof):
        if qui:
            connecter(client_api, qui)
        assert client_api.get("/api/admin/eleves/").status_code == 403
        assert client_api.patch(f"/api/admin/eleves/{eleve.id}/", {"nom": "X"}, format="json").status_code == 403
        assert client_api.delete(f"/api/admin/eleves/{eleve.id}/", {"confirmation": "Élève1 Test"}, format="json").status_code == 403
        assert client_api.post(f"/api/admin/eleves/{eleve.id}/archiver/").status_code == 403
    assert Utilisateur.objects.filter(pk=eleve.pk, nom="Test", statut="actif").exists()


def test_la_liste_montre_les_eleves_pas_les_profs_ni_l_admin(client_api, admin, terminale, prepa, creer_eleve, eleve):
    prof = creer_eleve(terminale, role="prof")
    autre = creer_eleve(prepa)
    connecter(client_api, admin)
    ids = {e["id"] for e in client_api.get("/api/admin/eleves/").data}
    assert ids == {str(eleve.id), str(autre.id)}
    assert str(prof.id) not in ids and str(admin.id) not in ids
    e = client_api.get(f"/api/admin/eleves/?groupe={terminale.id}").data
    assert [x["id"] for x in e] == [str(eleve.id)]
    assert e[0]["classes"] == [{"id": str(terminale.id), "nom": terminale.nom, "statut": "validee"}]


def test_recherche_par_nom_ou_par_numero(client_api, admin, terminale, creer_eleve):
    a = creer_eleve(terminale, telephone="771112233")
    b = creer_eleve(terminale, telephone="779998877")
    a.nom = "Ndiaye"; a.save()
    connecter(client_api, admin)
    assert [e["id"] for e in client_api.get("/api/admin/eleves/?q=ndia").data] == [str(a.id)]
    assert [e["id"] for e in client_api.get("/api/admin/eleves/?q=99988").data] == [str(b.id)]


def test_modifier_nom_telephone_et_parent(client_api, admin, eleve):
    connecter(client_api, admin)
    r = client_api.patch(f"/api/admin/eleves/{eleve.id}/", {
        "prenom": " Awa ", "nom": "Sow", "telephone": "77 123 45 67", "mineur": True, "telephone_parent": "776543210",
    }, format="json")
    assert r.status_code == 200, r.data
    eleve.refresh_from_db()
    assert (eleve.prenom, eleve.nom, eleve.telephone, eleve.telephone_parent) == ("Awa", "Sow", "+221771234567", "+221776543210")
    assert r.data["mineur"] is True
    j = JournalAudit.objects.get(action="eleve_modifie")
    assert j.details["champs"] == ["nom", "prenom", "telephone", "telephone_parent"]
    assert "Sow" not in str(j.details)           # les valeurs ne vont pas au journal


def test_un_mineur_a_un_telephone_de_parent(client_api, admin, eleve):
    connecter(client_api, admin)
    r = client_api.patch(f"/api/admin/eleves/{eleve.id}/", {"mineur": True, "telephone_parent": ""}, format="json")
    assert r.status_code == 400 and "telephone_parent" in r.data
    r = client_api.patch(f"/api/admin/eleves/{eleve.id}/", {"mineur": False, "telephone_parent": "776543210"}, format="json")
    assert r.status_code == 200 and r.data["telephone_parent"] == ""   # plus mineur : on ne garde pas le numéro du parent


def test_telephone_invalide_ou_deja_pris(client_api, admin, terminale, creer_eleve, eleve):
    autre = creer_eleve(terminale)
    connecter(client_api, admin)
    assert client_api.patch(f"/api/admin/eleves/{eleve.id}/", {"telephone": "12"}, format="json").status_code == 400
    r = client_api.patch(f"/api/admin/eleves/{eleve.id}/", {"telephone": autre.telephone}, format="json")
    assert r.status_code == 400 and "déjà" in str(r.data["telephone"])


def test_changer_de_telephone_deconnecte_l_eleve(client_api, admin, eleve):
    from rest_framework.test import APIClient
    c = APIClient()
    assert c.post("/api/auth/connexion/", {"telephone": eleve.telephone, "mot_de_passe": MDP}, format="json").status_code == 200
    connecter(client_api, admin)
    assert client_api.patch(f"/api/admin/eleves/{eleve.id}/", {"telephone": "771234567"}, format="json").status_code == 200
    assert c.get("/api/auth/session/").data["utilisateur"] is None


def test_changer_de_classe(client_api, admin, terminale, prepa, eleve):
    connecter(client_api, admin)
    r = client_api.post(f"/api/admin/eleves/{eleve.id}/classes/", {"groupe": str(prepa.id)}, format="json")
    assert r.status_code == 201
    assert {c["id"] for c in r.data["classes"]} == {str(terminale.id), str(prepa.id)}
    r = client_api.delete(f"/api/admin/eleves/{eleve.id}/classes/{terminale.id}/")
    assert r.status_code == 200 and [c["id"] for c in r.data["classes"]] == [str(prepa.id)]
    assert Inscription.objects.get(utilisateur=eleve).statut == "validee"
    assert client_api.delete(f"/api/admin/eleves/{eleve.id}/classes/{terminale.id}/").status_code == 404


def test_archiver_puis_reactiver(client_api, admin, eleve):
    connecter(client_api, admin)
    assert client_api.post(f"/api/admin/eleves/{eleve.id}/archiver/").data["statut"] == "archive"
    assert str(eleve.id) not in {e["id"] for e in client_api.get("/api/admin/eleves/").data}       # sort des listes
    assert str(eleve.id) in {e["id"] for e in client_api.get("/api/admin/eleves/?statut=archive").data}
    from rest_framework.test import APIClient
    r = APIClient().post("/api/auth/connexion/", {"telephone": eleve.telephone, "mot_de_passe": MDP}, format="json")
    assert r.status_code != 200                                                                      # ne se connecte plus
    assert client_api.post(f"/api/admin/eleves/{eleve.id}/desarchiver/").data["statut"] == "actif"


def test_suppression_definitive_efface_le_travail_et_les_fichiers(client_api, admin, terminale, eleve,
                                                                  django_capture_on_commit_callbacks):
    devoir = Devoir.objects.create(groupe=terminale, titre="DM 1")
    rendu = Rendu.objects.create(devoir=devoir, eleve=eleve)
    photo = fichiers.creer(Photo, b"\xff\xd8\xff photo", rendu=rendu, type_mime="image/jpeg")
    chemin = photo.fichier.path
    assert os.path.exists(chemin)
    connecter(client_api, admin)
    r = client_api.delete(f"/api/admin/eleves/{eleve.id}/", {"confirmation": "Élève2 Test"}, format="json")
    assert r.status_code == 400                                                   # le prénom et le nom de cet élève
    assert client_api.delete(f"/api/admin/eleves/{eleve.id}/", format="json").status_code == 400
    # Majuscules et espaces en trop ne comptent pas.
    with django_capture_on_commit_callbacks(execute=True):   # le fichier s'efface après la validation en base
        r = client_api.delete(f"/api/admin/eleves/{eleve.id}/", {"confirmation": " élève1  TEST "}, format="json")
    assert r.status_code == 204
    assert not Utilisateur.objects.filter(pk=eleve.pk).exists()
    assert not Rendu.objects.filter(pk=rendu.pk).exists() and not os.path.exists(chemin)
    assert Devoir.objects.filter(pk=devoir.pk).exists()                          # le devoir de la classe reste
    assert JournalAudit.objects.filter(action="eleve_supprime", cible=str(eleve.id)).exists()


def test_on_ne_supprime_ni_un_prof_ni_l_admin_par_cette_page(client_api, admin, terminale, creer_eleve):
    prof = creer_eleve(terminale, role="prof")
    connecter(client_api, admin)
    for u in (prof, admin):
        assert client_api.delete(f"/api/admin/eleves/{u.id}/", {"confirmation": f"{u.prenom} {u.nom}"}, format="json").status_code == 404
        assert client_api.patch(f"/api/admin/eleves/{u.id}/", {"nom": "X"}, format="json").status_code == 404


# --- « Mot de passe oublié ? » ---------------------------------------------------------------------------------

def test_mot_de_passe_oublie_cree_une_demande_et_repond_pareil(client_api, admin, eleve):
    r1 = client_api.post("/api/auth/mot-de-passe-oublie/", {"telephone": eleve.telephone}, format="json")
    r2 = client_api.post("/api/auth/mot-de-passe-oublie/", {"telephone": "770000001"}, format="json")   # inconnu
    assert r1.status_code == r2.status_code == 200 and r1.data == r2.data   # on ne révèle pas qui est inscrit
    assert DemandeMotDePasse.objects.filter(utilisateur=eleve, traitee_le__isnull=True).count() == 1
    client_api.post("/api/auth/mot-de-passe-oublie/", {"telephone": eleve.telephone}, format="json")
    assert DemandeMotDePasse.objects.filter(utilisateur=eleve).count() == 1                         # pas de doublon
    connecter_avec_code(client_api, admin)
    assert client_api.get("/api/admin/tableau/").data["demandes_mot_de_passe"] == 1
    assert [e["id"] for e in client_api.get("/api/admin/eleves/?demande=1").data] == [str(eleve.id)]
    r = client_api.post(f"/api/admin/comptes/{eleve.id}/reinitialiser-mot-de-passe/")
    assert r.status_code == 200 and r.data["mot_de_passe_provisoire"]
    assert not DemandeMotDePasse.objects.filter(traitee_le__isnull=True).exists()                   # demande close


def test_pas_de_demande_pour_un_prof_ou_l_admin(client_api, admin, terminale, creer_eleve):
    prof = creer_eleve(terminale, role="prof")
    for u in (prof, admin):
        assert client_api.post("/api/auth/mot-de-passe-oublie/", {"telephone": u.telephone}, format="json").status_code == 200
    assert not DemandeMotDePasse.objects.exists()


def test_mot_de_passe_oublie_numero_invalide_et_limite(client_api, db):
    assert client_api.post("/api/auth/mot-de-passe-oublie/", {"telephone": "abc"}, format="json").status_code == 400
    codes = [client_api.post("/api/auth/mot-de-passe-oublie/", {"telephone": "770000002"}, format="json").status_code
             for _ in range(6)]
    assert 429 in codes                                                                             # 5 par heure


# --- Session perdue (lot 25) -------------------------------------------------------------------------------------

def test_pas_connecte_porte_un_code(client_api):
    r = client_api.get("/api/admin/profs/")
    assert r.status_code == 403
    assert r.json() == {"detail": "Tu n'es plus connecté : reconnecte-toi.", "code": "non_connecte"}
