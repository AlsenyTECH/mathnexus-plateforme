"""Lot 6 : tâches planifiées (Celery Beat) — rappels du matin, préparation de la nuit, ménage — et leur journal."""
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from conftest import connecter
from contenus.exemple import paquet_exemple
from contenus.importation import importer_paquet
from contenus.models import Rattachement
from devoirs.models import Devoir, Rendu
from evaluations import tentatives as regles
from evaluations.models import EntreeCarnet, Tentative
from systeme import taches
from systeme.models import JournalTache, Rappel

pytestmark = pytest.mark.django_db


@pytest.fixture
def classe(admin, terminale, creer_eleve):
    v = importer_paquet(paquet_exemple(), par=admin)
    v.publier()
    Rattachement.objects.create(groupe=terminale, parcours=v.parcours, ouverture=Rattachement.Ouverture.TOUT)
    return terminale, v, creer_eleve(terminale), creer_eleve(terminale)


def tentative_ratee(eleve, groupe, v, essai=False, il_y_a=timedelta(0)):
    ev = v.evaluations.first()
    t, _ = regles.commencer(eleve, groupe, ev)
    regles.terminer(t, {})                  # aucune réponse : tout est faux
    Tentative.objects.filter(pk=t.pk).update(essai=essai, commencee_le=timezone.now() - il_y_a)
    return t


def test_rappels_du_matin_une_seule_fois(classe):
    groupe, v, e1, e2 = classe
    d = Devoir.objects.create(groupe=groupe, titre="Série 2", date_limite=timezone.now() + timedelta(hours=10))
    Rendu.objects.create(devoir=d, eleve=e2, rendu_le=timezone.now())
    taches.creer_rappels()
    taches.creer_rappels()
    r = Rappel.objects.get(utilisateur=e1, type="devoir")
    assert "Série 2" in r.texte and r.lien == f"/classe/{groupe.id}/devoirs/{d.id}"
    assert not Rappel.objects.filter(utilisateur=e2, type="devoir").exists()          # déjà rendu


def test_rappel_des_revisions(classe):
    groupe, v, e1, e2 = classe
    tentative_ratee(e1, groupe, v)
    taches.preparer_nuit()
    EntreeCarnet.objects.filter(utilisateur=e1).update(a_revoir_le=timezone.now() - timedelta(hours=1))
    taches.creer_rappels()
    assert Rappel.objects.get(utilisateur=e1, type="revision").lien == f"/classe/{groupe.id}/carnet"


def test_la_nuit_prepare_le_carnet(classe):
    groupe, v, e1, e2 = classe
    tentative_ratee(e1, groupe, v)
    assert not EntreeCarnet.objects.filter(utilisateur=e1).exists()
    taches.preparer_nuit()
    assert EntreeCarnet.objects.filter(utilisateur=e1).exists()


def test_le_menage_efface_les_essais_anciens_seulement(classe, creer_eleve):
    groupe, v, e1, e2 = classe
    prof = creer_eleve(groupe, role="prof")
    vieux = tentative_ratee(prof, groupe, v, essai=True, il_y_a=timedelta(days=2))
    garde = tentative_ratee(e1, groupe, v, il_y_a=timedelta(days=30))
    taches.menage()
    assert not Tentative.objects.filter(pk=vieux.pk).exists() and Tentative.objects.filter(pk=garde.pk).exists()


def test_chaque_passage_est_journalise(classe):
    taches.creer_rappels()
    j = JournalTache.objects.get(nom="creer_rappels")
    assert j.statut == "ok" and j.fin and "rappel" in j.resume


def test_mes_rappels(classe):
    groupe, v, e1, e2 = classe
    Devoir.objects.create(groupe=groupe, titre="Série 2", date_limite=timezone.now() + timedelta(hours=10))
    taches.creer_rappels()
    c1, c2 = connecter(APIClient(), e1), connecter(APIClient(), e2)
    liste = c1.get("/api/mes-rappels/").data
    assert len(liste) == 1 and liste[0]["lu"] is False
    assert c2.post(f"/api/mes-rappels/{liste[0]['id']}/lu/").status_code == 404
    rid = Rappel.objects.get(utilisateur=e1).id
    assert c1.post(f"/api/mes-rappels/{rid}/lu/").status_code == 200
    assert c1.get("/api/mes-rappels/").data[0]["lu"] is True


def test_programme_de_celery_beat():
    from config.celery import app
    programme = app.conf.beat_schedule
    assert {v["task"] for v in programme.values()} == {
        "systeme.taches.preparer_nuit", "systeme.taches.creer_rappels", "systeme.taches.menage", "contenus.taches.verifier_videos"}
    nuit = next(v for v in programme.values() if v["task"].endswith("preparer_nuit"))
    assert nuit["schedule"].hour == {2}          # avant la sauvegarde de 03 h 35
