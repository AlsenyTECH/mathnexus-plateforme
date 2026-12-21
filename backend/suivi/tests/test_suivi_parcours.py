"""Lot 38 : le suivi d'un parcours dans une classe — grille élèves × étapes, notes, évolution, « en ce moment »."""
from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from conftest import connecter
from contenus.exemple import paquet_exemple
from contenus.importation import importer_paquet
from contenus.models import Rattachement
from devoirs.models import Devoir, Rendu
from evaluations import tentatives as regles
from evaluations.models import Evaluation
from progression.models import Progression

pytestmark = pytest.mark.django_db


def passer(eleve, groupe, evaluation, justes):
    """Une tentative terminée : `justes` = clés des questions réussies (les autres reçoivent une mauvaise réponse)."""
    t, _ = regles.commencer(eleve, groupe, evaluation)
    for q in evaluation.questions.all():
        bon = q.bonnes if q.cle in justes else [i for i in range(len(q.choix)) if i not in q.bonnes][:1]
        regles.repondre(t, q.cle, bon, 1000)
    regles.terminer(t)
    return t


@pytest.fixture
def classe(admin, terminale, creer_eleve):
    v = importer_paquet(paquet_exemple(), par=admin)
    v.publier()
    Rattachement.objects.create(groupe=terminale, parcours=v.parcours, ouverture=Rattachement.Ouverture.TOUT)
    prof = creer_eleve(terminale, role="prof")
    e1, e2 = creer_eleve(terminale), creer_eleve(terminale)
    sortie = Evaluation.objects.get(version=v, cle="demo-qcm-sortie")
    # e1 : a validé la première étape, test de sortie 2/3 ; e2 : a ouvert la première étape, n'a rien fini.
    Progression.objects.create(utilisateur=e1, parcours=v.parcours, cle_etape="module-conjugue", validee_le=timezone.now())
    Progression.objects.create(utilisateur=e2, parcours=v.parcours, cle_etape="module-conjugue")
    passer(e1, terminale, sortie, {"module", "reels"})
    d = Devoir.objects.create(groupe=terminale, titre="Devoir 1", parcours=v.parcours, note_sur=10, cree_par=prof,
                              date_limite=timezone.now() - timedelta(days=9))
    Rendu.objects.create(devoir=d, eleve=e1, rendu_le=timezone.now() - timedelta(days=10), note=Decimal(7), corrige_le=timezone.now())
    return terminale, v, prof, e1, e2


def url(groupe, v):
    return f"/api/groupes/{groupe.id}/parcours/{v.parcours.slug}/suivi/"


def test_grille_des_eleves_et_des_etapes(classe):
    groupe, v, prof, e1, e2 = classe
    r = connecter(APIClient(), prof).get(url(groupe, v))
    assert r.status_code == 200
    d = r.data
    assert [e["cle"] for e in d["etapes"]] == ["module-conjugue", "evaluation-c"]
    lignes = {x["id"]: x for x in d["eleves"]}
    l1, l2 = lignes[str(e1.id)], lignes[str(e2.id)]
    assert l1["cases"]["module-conjugue"]["etat"] == "validee"
    assert l2["cases"]["module-conjugue"]["etat"] == "en_cours"
    assert l2["cases"]["evaluation-c"]["etat"] == "pas_commencee"
    note = l1["cases"]["module-conjugue"]["notes"][0]
    assert note["role"] == "sortie" and note["sur_20"] == pytest.approx(13.33, 0.01) and note["reussie"] is True
    assert l1["validees"] == 1 and l2["validees"] == 0
    assert l1["moyenne_tests"] == pytest.approx(13.33, 0.01) and l2["moyenne_tests"] is None
    assert l1["moyenne_devoirs"] == 14                               # 7/10 → 14/20
    assert set(l1["maitrise"]) == {"pas_commence", "en_cours", "fragile", "acquis"}
    assert [p["sur_20"] for p in l1["courbe"]] == [14, pytest.approx(13.33, 0.01)]   # devoir puis test, dans l'ordre
    premiere = d["etapes"][0]
    assert premiere["validees"] == 1 and premiere["moyenne"] == pytest.approx(13.33, 0.01)
    assert l1["en_ligne"] is True                                   # activité il y a moins de 5 minutes


def test_evolution_de_la_classe_et_en_ce_moment(classe):
    groupe, v, prof, e1, e2 = classe
    d = connecter(APIClient(), prof).get(url(groupe, v)).data
    semaines = d["classe"]["semaines"]
    assert len(semaines) == 8
    assert semaines[-1]["moyenne"] == pytest.approx(13.33, 0.01)        # le test de cette semaine
    assert semaines[-1]["etapes_validees"] == 0.5                       # 1 étape validée pour 2 élèves
    textes = [x["texte"] for x in d["en_ce_moment"]]
    assert any("Test de sortie" in t and "13,3/20" in t for t in textes)
    assert any("validé" in t for t in textes)
    assert all(x["eleve"] for x in d["en_ce_moment"])


def test_les_essais_du_prof_ne_comptent_pas(classe):
    groupe, v, prof, e1, e2 = classe
    sortie = Evaluation.objects.get(version=v, cle="demo-qcm-sortie")
    t = passer(prof, groupe, sortie, set())
    t.essai = True
    t.save()
    d = connecter(APIClient(), prof).get(url(groupe, v)).data
    assert str(prof.id) not in {x["id"] for x in d["eleves"]}
    assert d["etapes"][0]["moyenne"] == pytest.approx(13.33, 0.01)


def test_suivi_reserve_au_prof_de_la_matiere(classe, creer_eleve, prepa):
    groupe, v, prof, e1, e2 = classe
    assert connecter(APIClient(), e1).get(url(groupe, v)).status_code == 404
    assert connecter(APIClient(), creer_eleve(prepa, role="prof")).get(url(groupe, v)).status_code == 404
    sans_matiere = creer_eleve(groupe, role="prof", matieres=[])
    assert connecter(APIClient(), sans_matiere).get(url(groupe, v)).status_code == 404
