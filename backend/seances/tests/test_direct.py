"""Lot 15 : séance en direct (le prof mène, les élèves suivent ou restent libres, questions éclair) et
« Je ne comprends pas ». Droits côté serveur ; jamais la bonne réponse avant que le prof montre la correction."""
import pytest
from rest_framework.test import APIClient

from conftest import connecter
from contenus.exemple import paquet_exemple
from contenus.importation import importer_paquet
from contenus.models import Rattachement

pytestmark = pytest.mark.django_db


@pytest.fixture
def ctx(admin, terminale, creer_eleve):
    v = importer_paquet(paquet_exemple(), par=admin)
    v.publier()
    Rattachement.objects.create(groupe=terminale, parcours=v.parcours, ouverture=Rattachement.Ouverture.TOUT)
    cles = list(v.etapes.order_by("ordre").values_list("cle", flat=True))
    prof = connecter(APIClient(), creer_eleve(terminale, role="prof"))
    e1 = creer_eleve(terminale)
    eleve = connecter(APIClient(), e1)
    return terminale, v.parcours.slug, cles, prof, eleve, e1


def demarrer(ctx):
    groupe, slug, cles, prof, *_ = ctx
    return prof.post(f"/api/groupes/{groupe.id}/direct/", {"parcours": slug, "cle_etape": cles[0]}, format="json")


def test_seul_le_prof_lance_et_l_eleve_suit(ctx):
    groupe, slug, cles, prof, eleve, e1 = ctx
    assert eleve.post(f"/api/groupes/{groupe.id}/direct/", {"parcours": slug, "cle_etape": cles[0]}, format="json").status_code == 403
    assert demarrer(ctx).status_code == 201
    vu = eleve.get(f"/api/groupes/{groupe.id}/direct/?etape={cles[0]}").data
    assert vu["active"] and vu["cle_etape"] == cles[0] and vu["mode"] == "suivre"
    tableau = prof.get(f"/api/groupes/{groupe.id}/direct/").data
    assert tableau["presents"] == 1 and tableau["sur_l_etape"] == 1 and tableau["eleves_total"] == 1
    prof.patch(f"/api/groupes/{groupe.id}/direct/", {"cle_etape": cles[1], "mode": "libre"}, format="json")
    vu = eleve.get(f"/api/groupes/{groupe.id}/direct/?etape={cles[0]}").data
    assert vu["cle_etape"] == cles[1] and vu["mode"] == "libre"
    prof.patch(f"/api/groupes/{groupe.id}/direct/", {"terminer": True}, format="json")
    assert eleve.get(f"/api/groupes/{groupe.id}/direct/").data["active"] is False


def test_question_eclair_sans_reponse_avant_la_correction(ctx):
    groupe, slug, cles, prof, eleve, e1 = ctx
    demarrer(ctx)
    q = prof.post(f"/api/groupes/{groupe.id}/direct/questions/",
                  {"enonce": "Forme exponentielle de 1 + i ?", "choix": ["√2 e^{iπ/4}", "2 e^{iπ/4}", "√2 e^{iπ/2}"], "bonne": 0},
                  format="json")
    assert q.status_code == 201
    qid = q.data["id"]
    vu = eleve.get(f"/api/groupes/{groupe.id}/direct/").data["question"]
    assert vu["enonce"].startswith("Forme") and "bonne" not in vu and "histogramme" not in vu
    assert eleve.post(f"/api/direct/questions/{qid}/reponse/", {"choix": 7}, format="json").status_code == 400
    assert eleve.post(f"/api/direct/questions/{qid}/reponse/", {"choix": 1}, format="json").status_code == 200
    assert prof.get(f"/api/groupes/{groupe.id}/direct/").data["question"]["histogramme"] == [0, 1, 0]
    prof.patch(f"/api/direct/questions/{qid}/", {"montrer_correction": True}, format="json")
    vu = eleve.get(f"/api/groupes/{groupe.id}/direct/").data["question"]
    assert vu["bonne"] == 0 and vu["ma_reponse"] == 1 and vu["histogramme"] == [0, 1, 0]
    assert eleve.post(f"/api/direct/questions/{qid}/reponse/", {"choix": 0}, format="json").status_code == 409


def test_seance_hors_classe_invisible(ctx, prepa, creer_eleve):
    groupe, *_ = ctx
    demarrer(ctx)
    autre = connecter(APIClient(), creer_eleve(prepa))
    assert autre.get(f"/api/groupes/{groupe.id}/direct/").status_code == 404
    autre_prof = connecter(APIClient(), creer_eleve(prepa, role="prof"))
    assert autre_prof.patch(f"/api/groupes/{groupe.id}/direct/", {"terminer": True}, format="json").status_code == 404


def test_je_ne_comprends_pas_arrive_au_prof(ctx):
    groupe, slug, cles, prof, eleve, e1 = ctx
    url = f"/api/groupes/{groupe.id}/parcours/{slug}/etapes/{cles[0]}/je-ne-comprends-pas/"
    assert eleve.post(url, {"texte": "La forme <b>exponentielle</b> ?"}, format="json").status_code == 201
    assert prof.post(url, {}, format="json").status_code == 403           # réservé aux élèves
    liste = prof.get(f"/api/groupes/{groupe.id}/questions-eleves/").data
    assert liste[0]["texte"] == "La forme <b>exponentielle</b> ?" and liste[0]["cle_etape"] == cles[0]
    assert prof.get("/api/aujourdhui/").data["questions"][0]["id"] == liste[0]["id"]
    assert eleve.get(f"/api/groupes/{groupe.id}/questions-eleves/").status_code == 404
    assert prof.patch(f"/api/questions-eleves/{liste[0]['id']}/", {"resolue": True}, format="json").status_code == 200
    assert prof.get(f"/api/groupes/{groupe.id}/questions-eleves/").data == []


def test_je_ne_comprends_pas_limite(ctx, settings):
    groupe, slug, cles, prof, eleve, e1 = ctx
    url = f"/api/groupes/{groupe.id}/parcours/{slug}/etapes/{cles[0]}/je-ne-comprends-pas/"
    codes = [eleve.post(url, {"texte": "x" * 600}, format="json").status_code]
    assert codes == [400]
    codes = [eleve.post(url, {}, format="json").status_code for _ in range(12)]
    assert 429 in codes
