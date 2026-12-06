"""Lot 16 : dupliquer une classe (parcours rattachés et profs, sans les élèves, nouveau code)."""
import pytest
from rest_framework.test import APIClient

from comptes.models import JournalAudit
from conftest import connecter
from contenus.exemple import paquet_exemple
from contenus.importation import importer_paquet
from contenus.models import Rattachement
from organisations.models import AnneeScolaire, Groupe

pytestmark = pytest.mark.django_db


@pytest.fixture
def annee_suivante(db):
    from datetime import date
    return AnneeScolaire.objects.create(libelle="2027-2028", debut=date(2027, 10, 1), fin=date(2028, 7, 31))


def test_dupliquer_une_classe(admin, terminale, creer_eleve, annee_suivante):
    v = importer_paquet(paquet_exemple(), par=admin)
    Rattachement.objects.create(groupe=terminale, parcours=v.parcours, ordre=3, ouverture=Rattachement.Ouverture.PROGRESSIVE)
    prof = creer_eleve(terminale, role="prof")
    creer_eleve(terminale)
    r = connecter(APIClient(), admin).post(f"/api/admin/groupes/{terminale.id}/dupliquer/",
                                           {"nom": "Terminale S2", "annee": annee_suivante.id}, format="json")
    assert r.status_code == 201, r.data
    copie = Groupe.objects.get(pk=r.data["id"])
    assert copie.annee == annee_suivante and copie.code_inscription != terminale.code_inscription
    assert list(copie.rattachements.values_list("parcours_id", "ordre", "ouverture")) == [(v.parcours.id, 3, "progressive")]
    assert list(copie.inscriptions.values_list("utilisateur_id", "role")) == [(prof.id, "prof")]   # aucun élève
    assert JournalAudit.objects.filter(action="groupe_duplique").exists()


def test_dupliquer_refuse_un_nom_deja_pris(admin, terminale):
    r = connecter(APIClient(), admin).post(f"/api/admin/groupes/{terminale.id}/dupliquer/",
                                           {"nom": terminale.nom, "annee": terminale.annee.id}, format="json")
    assert r.status_code == 400


def test_dupliquer_reserve_a_l_admin(terminale, creer_eleve, annee_suivante):
    prof = creer_eleve(terminale, role="prof")
    r = connecter(APIClient(), prof).post(f"/api/admin/groupes/{terminale.id}/dupliquer/",
                                          {"nom": "Copie", "annee": annee_suivante.id}, format="json")
    assert r.status_code == 403
