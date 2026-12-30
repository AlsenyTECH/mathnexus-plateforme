"""Lot 47 : le suivi de tous les élèves (toutes classes) et le journal d'un élève."""
import uuid
from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from conftest import connecter
from contenus.exemple import paquet_exemple
from contenus.importation import importer_paquet
from contenus.models import Matiere, Rattachement
from devoirs.models import Devoir, Rendu
from evaluations.models import Evaluation, Tentative
from exercices.models import ReponseExercice
from progression.models import Progression
from seances.models import QuestionEleve
from suivi.eleves import tendance

pytestmark = pytest.mark.django_db
URL = "/api/suivi-eleves/"
ETAPE = "module-conjugue"


@pytest.fixture
def monde(admin, terminale, prepa, creer_eleve):
    v = importer_paquet(paquet_exemple(), par=admin)
    v.publier()
    for g in (terminale, prepa):
        Rattachement.objects.create(groupe=g, parcours=v.parcours)
    return v, creer_eleve(terminale), creer_eleve(prepa), creer_eleve(terminale)


def test_sortie(eleve, groupe, v, score, il_y_a_jours=0, essai=False):
    ev = Evaluation.objects.get(version=v, cle="demo-qcm-sortie")
    quand = timezone.now() - timedelta(days=il_y_a_jours)
    return Tentative.objects.create(utilisateur=eleve, groupe=groupe, parcours=v.parcours, evaluation=ev, cle_evaluation=ev.cle,
                                    commencee_le=quand, terminee_le=quand, score=score, total=ev.total, essai=essai)


test_sortie.__test__ = False   # une aide, pas un test


def ligne(donnees, eleve):
    return next(x for x in donnees["eleves"] if x["id"] == str(eleve.id))


def test_toutes_les_classes_de_l_admin_les_decrocheurs_en_premier(admin, monde, terminale):
    v, actif, autre, absent = monde
    Progression.objects.create(utilisateur=actif, parcours=v.parcours, cle_etape=ETAPE, validee_le=timezone.now())
    p = Progression.objects.create(utilisateur=autre, parcours=v.parcours, cle_etape=ETAPE)
    Progression.objects.filter(pk=p.pk).update(derniere_ouverture_le=timezone.now() - timedelta(days=9))
    d = connecter(APIClient(), admin).get(URL).data
    assert [x["etat"] for x in d["eleves"]] == ["jamais", "inactif", "aujourdhui"]
    assert d["chiffres"] == {"eleves": 3, "aujourdhui": 1, "semaine": 1, "a_relancer": 2}
    a = ligne(d, actif)
    assert a["classes"] == ["Terminale S2"] and a["groupe"] == str(terminale.id)
    assert a["parcours"] == [{"slug": v.parcours.slug, "titre": v.parcours.titre, "validees": 1, "total": v.etapes.count()}]
    assert a["fait"] == {"lecons": 1, "tests": 0, "exercices": 0, "devoirs": 0}
    assert {g["nom"] for g in d["choix"]["classes"]} == {"Terminale S2", "ECG 1"}


def test_filtres_classe_parcours_et_periode(admin, monde, prepa):
    v, e1, e2, e3 = monde
    p = Progression.objects.create(utilisateur=e2, parcours=v.parcours, cle_etape=ETAPE)
    Progression.objects.filter(pk=p.pk).update(validee_le=timezone.now() - timedelta(days=20))
    c = connecter(APIClient(), admin)
    d = c.get(URL, {"groupe": prepa.id}).data
    assert [x["id"] for x in d["eleves"]] == [str(e2.id)] and d["eleves"][0]["fait"]["lecons"] == 0
    assert c.get(URL, {"groupe": prepa.id, "jours": 30}).data["eleves"][0]["fait"]["lecons"] == 1
    assert len(c.get(URL, {"parcours": v.parcours.slug}).data["eleves"]) == 3
    for faux in ({"groupe": uuid.uuid4()}, {"groupe": "x"}, {"parcours": "inconnu"}):
        assert c.get(URL, faux).status_code == 404
    assert c.get(URL, {"jours": "abc"}).status_code == 200


def test_droits(monde, terminale, prepa, creer_eleve):
    v, e1, e2, e3 = monde
    assert APIClient().get(URL).status_code == 403
    eleve = connecter(APIClient(), e1)
    assert eleve.get(URL).status_code == 404 and eleve.get(f"{URL}{e1.id}/").status_code == 404
    prof = connecter(APIClient(), creer_eleve(terminale, role="prof"))
    assert {x["id"] for x in prof.get(URL).data["eleves"]} == {str(e1.id), str(e3.id)}
    assert prof.get(URL, {"groupe": prepa.id}).status_code == 404
    assert prof.get(f"{URL}{e1.id}/").status_code == 200
    assert prof.get(f"{URL}{e2.id}/").status_code == 404                # l'élève d'une autre classe


def test_un_prof_ne_voit_pas_le_travail_d_une_autre_matiere(monde, terminale, creer_eleve):
    v, e1, *_ = monde
    Progression.objects.create(utilisateur=e1, parcours=v.parcours, cle_etape=ETAPE, validee_le=timezone.now())
    test_sortie(e1, terminale, v, 2)
    autre = Matiere.objects.create(nom="Anglais")
    prof = connecter(APIClient(), creer_eleve(terminale, role="prof", matieres=[autre]))
    a = ligne(prof.get(URL).data, e1)
    assert a["parcours"] == [] and a["moyenne"] is None and a["fait"]["lecons"] == 0
    assert prof.get(f"{URL}{e1.id}/").data["evenements"] == []


def test_le_journal_dit_tout_ce_que_l_eleve_a_fait(admin, monde, terminale):
    v, e, *_ = monde
    maintenant = timezone.now()
    p = Progression.objects.create(utilisateur=e, parcours=v.parcours, cle_etape=ETAPE, validee_le=maintenant)
    Progression.objects.filter(pk=p.pk).update(premiere_ouverture_le=maintenant - timedelta(days=2))
    test_sortie(e, terminale, v, 2, il_y_a_jours=1)
    test_sortie(e, terminale, v, 0, essai=True)                          # essai : jamais montré
    for juste in (True, True, False, None):
        ReponseExercice.objects.create(utilisateur=e, groupe=terminale, parcours=v.parcours, cle_exercice="x", juste=juste)
    d1 = Devoir.objects.create(groupe=terminale, titre="Devoir 1", note_sur=10)
    Rendu.objects.create(devoir=d1, eleve=e, rendu_le=maintenant, note=Decimal(7), corrige_le=maintenant)
    d2 = Devoir.objects.create(groupe=terminale, titre="Devoir 2")
    Rendu.objects.create(devoir=d2, eleve=e, rendu_le=maintenant)       # rendu, pas encore corrigé
    QuestionEleve.objects.create(groupe=terminale, parcours=v.parcours, cle_etape=ETAPE, eleve=e, texte="Pourquoi ?")
    d = connecter(APIClient(), admin).get(f"{URL}{e.id}/").data
    titre = v.etapes.get(cle=ETAPE).titre
    textes = {x["genre"]: x["texte"] for x in d["evenements"]}
    assert textes["ouverture"] == f"A commencé la leçon « {titre} »"
    assert textes["lecon"] == f"A terminé la leçon « {titre} »"
    assert textes["test"].endswith(": 13,3/20")
    assert textes["exercices"] == "A fait 4 exercices : 2 réussis, 1 raté"
    assert "Pourquoi ?" in textes["question"]
    devoirs = [x["texte"] for x in d["evenements"] if x["genre"] in ("devoir", "note")]
    assert sorted(devoirs) == ["A rendu « Devoir 1 »", "A rendu « Devoir 2 »", "A reçu sa note de « Devoir 1 » : 14/20"]
    assert sum(x["genre"] == "test" for x in d["evenements"]) == 1
    quand = [x["quand"] for x in d["evenements"]]
    assert quand == sorted(quand, reverse=True)
    assert [p["sur_20"] for p in d["courbe"]] == [pytest.approx(13.33, 0.01), 14]
    assert d["moyenne"] == pytest.approx(13.67, 0.01)


def test_les_tests_repasses_comptent_une_fois_dans_la_moyenne(admin, monde, terminale):
    v, e, *_ = monde
    test_sortie(e, terminale, v, 0, il_y_a_jours=2)
    test_sortie(e, terminale, v, 3)
    assert ligne(connecter(APIClient(), admin).get(URL).data, e)["moyenne"] == 20


def test_l_admin_eleve_de_sa_classe_ne_se_suit_pas_lui_meme(admin, monde, terminale):
    from organisations.models import Inscription

    Inscription.objects.create(utilisateur=admin, groupe=terminale, role="eleve").valider(par=admin)
    assert str(admin.id) not in {x["id"] for x in connecter(APIClient(), admin).get(URL).data["eleves"]}


def test_nombre_de_requetes_independant_du_nombre_d_eleves(admin, monde, terminale, creer_eleve, django_assert_max_num_queries):
    for _ in range(8):
        creer_eleve(terminale)
    c = connecter(APIClient(), admin)
    with django_assert_max_num_queries(30):
        c.get(URL)


def test_tendance():
    assert tendance([10, 11]) is None                       # trop peu de notes pour conclure
    assert tendance([8, 8, 12, 13]) == "hausse"
    assert tendance([15, 14, 9, 8]) == "baisse"
    assert tendance([12, 12, 12.5, 12]) == "stable"
