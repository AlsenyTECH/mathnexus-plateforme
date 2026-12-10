"""Lot 11 : « Voir comme un élève » — le prof voit les étapes ouvertes ou fermées comme ses élèves, passe les
évaluations, et rien n'est enregistré (ni progression, ni note, ni carnet, ni résultat de classe)."""
import pytest
from rest_framework.test import APIClient

from conftest import connecter
from contenus.exemple import paquet_exemple
from contenus.importation import importer_paquet
from contenus.models import Rattachement
from evaluations.carnet import synchroniser
from evaluations.models import EntreeCarnet, Tentative
from progression.models import Progression

pytestmark = pytest.mark.django_db


@pytest.fixture
def contexte(admin, terminale, creer_eleve):
    v = importer_paquet(paquet_exemple(), par=admin)
    v.publier()
    r = Rattachement.objects.create(groupe=terminale, parcours=v.parcours, ouverture=Rattachement.Ouverture.PROGRESSIVE)
    premiere = v.etapes.order_by("ordre").first()
    r.ouvertures.create(cle_etape=premiere.cle)
    prof = creer_eleve(terminale, role="prof")
    return terminale, v, r, prof


def base(groupe, v):
    return f"/api/groupes/{groupe.id}/parcours/{v.parcours.slug}/"


def test_le_prof_voit_le_sommaire_comme_un_eleve(contexte):
    groupe, v, r, prof = contexte
    c = connecter(APIClient(), prof)
    normal = c.get(base(groupe, v)).data
    comme = c.get(base(groupe, v) + "?vue=eleve").data
    assert all(e["accessible"] for p in normal["parties"] for e in p["etapes"])            # le prof voit tout
    etats = [e["accessible"] for p in comme["parties"] for e in p["etapes"]]
    attendus = [e["ouverte_eleves"] for p in comme["parties"] for e in p["etapes"]]
    assert etats == attendus and not all(etats)                                            # comme ses élèves


def test_etape_fermee_refusee_en_vue_eleve_sans_rien_enregistrer(contexte):
    groupe, v, r, prof = contexte
    c = connecter(APIClient(), prof)
    fermee = next(e for e in v.etapes.order_by("ordre") if e.cle not in r.cles_ouvertes())
    assert c.get(base(groupe, v) + f"etapes/{fermee.cle}/?vue=eleve").status_code == 403
    assert c.get(base(groupe, v) + f"etapes/{fermee.cle}/").status_code == 200
    assert not Progression.objects.filter(utilisateur=prof).exists()


def test_l_eleve_ne_peut_pas_tricher_avec_vue(contexte, creer_eleve):
    groupe, v, r, prof = contexte
    eleve = connecter(APIClient(), creer_eleve(groupe))
    fermee = next(e for e in v.etapes.order_by("ordre") if e.cle not in r.cles_ouvertes())
    assert eleve.get(base(groupe, v) + f"etapes/{fermee.cle}/?vue=prof").status_code == 403


def test_les_tentatives_du_prof_sont_des_essais_sans_trace(contexte):
    groupe, v, r, prof = contexte
    c = connecter(APIClient(), prof)
    ev = v.evaluations.first()
    url = base(groupe, v) + f"evaluations/{ev.cle}/tentatives/"
    t1 = c.post(url).data
    c.post(f"/api/tentatives/{t1['id']}/terminer/", {"temps": {}}, format="json")
    assert Tentative.objects.get(pk=t1["id"]).essai is True
    synchroniser(prof)
    assert not EntreeCarnet.objects.filter(utilisateur=prof).exists()     # aucune question ratée retenue
    t2 = c.post(url).data                                                  # un nouvel essai efface l'ancien
    assert not Tentative.objects.filter(pk=t1["id"]).exists() and Tentative.objects.filter(pk=t2["id"]).exists()
