"""Lot 52 : le bilan pour le parent, détaillé parcours par parcours (leçons, tests, exercices, savoir-faire)."""
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from conftest import connecter
from contenus.exemple import paquet_exemple, paquet_exemple4
from contenus.importation import importer_paquet
from contenus.models import Matiere, Rattachement
from devoirs.models import Devoir
from evaluations.models import Evaluation, Tentative
from exercices.models import ReponseExercice
from progression.models import Progression
from suivi.bilan import LECONS_CITEES, citer, de

pytestmark = pytest.mark.django_db


@pytest.fixture
def v(admin, terminale):
    """Un parcours avec savoir-faire et exercices (format 4), rattaché à la Terminale."""
    version = importer_paquet(paquet_exemple4(), par=admin)
    version.publier()
    Rattachement.objects.create(groupe=terminale, parcours=version.parcours)
    return version


@pytest.fixture
def eleve_u(terminale, creer_eleve):
    return creer_eleve(terminale)


@pytest.fixture
def bilan(admin, terminale, eleve_u):
    client = connecter(APIClient(), admin)

    def lire(jours=7, client=client, groupe=terminale, eleve=eleve_u):
        r = client.get(f"/api/groupes/{groupe.id}/eleves/{eleve.id}/bilan/?jours={jours}")
        assert r.status_code == 200, r.content
        return r.json()
    return lire


def lecon(eleve, v, etape, il_y_a=0, validee=True):
    quand = timezone.now() - timedelta(days=il_y_a)
    p = Progression.objects.create(utilisateur=eleve, parcours=v.parcours, cle_etape=etape.cle)
    Progression.objects.filter(pk=p.pk).update(premiere_ouverture_le=quand, derniere_ouverture_le=quand, validee_le=quand if validee else None)


def passer(eleve, groupe, v, score, il_y_a=0, essai=False):
    ev = Evaluation.objects.filter(version=v).exclude(role="entree").first()
    quand = timezone.now() - timedelta(days=il_y_a)
    Tentative.objects.create(utilisateur=eleve, groupe=groupe, parcours=v.parcours, evaluation=ev, cle_evaluation=ev.cle,
                             commencee_le=quand, terminee_le=quand, score=score * ev.total, total=ev.total, essai=essai)
    return ev


def repondre(eleve, groupe, v, cle, *justes, savoir=""):
    for i, juste in enumerate(justes):
        ReponseExercice.objects.create(utilisateur=eleve, groupe=groupe, parcours=v.parcours, cle_exercice=cle, juste=juste,
                                       savoir_faire=savoir, cree_le=timezone.now() - timedelta(minutes=60 - i))


def etapes_normales(v):
    return list(v.etapes.filter(rattrapage_de="").order_by("ordre"))


def test_rien_fait_le_message_le_dit(bilan, v):
    texte = bilan()["texte"]
    assert "aucune leçon terminée pour l'instant, sur 3." in texte
    assert f"*Pas encore commencé* : {v.parcours.titre}" in texte
    assert "Aucun travail à rendre sur cette période." in texte
    assert "• " not in texte and texte.endswith("Mathnexus")


def test_les_lecons_terminees_sont_nommees(bilan, v, eleve_u):
    a, b, *_ = etapes_normales(v)
    lecon(eleve_u, v, a)
    lecon(eleve_u, v, b, validee=False)
    d = bilan()
    total = len(etapes_normales(v))
    assert f"*{v.parcours.titre}* : 1/{total}" in d["texte"]
    assert f"• Terminé : {a.titre}" in d["texte"] and f"• En cours : {b.titre}" in d["texte"]
    assert f"*Parcours* : 1 leçon terminée sur {total}, dont 1 ces 7 derniers jours." in d["texte"]
    assert d["etapes"] == 1


def test_un_parcours_commence_mais_pas_travaille_tient_en_une_ligne(bilan, v, eleve_u):
    a, *_ = etapes_normales(v)
    lecon(eleve_u, v, a, il_y_a=20)
    texte = bilan()["texte"]
    assert "pas travaillé ces 7 derniers jours" in texte and "aucune ces 7 derniers jours." in texte and "• Terminé" not in texte
    assert f"• Terminé : {a.titre}" in bilan(jours=30)["texte"]


def test_les_tests_montrent_la_derniere_note_jamais_les_essais(bilan, v, eleve_u, terminale):
    passer(eleve_u, terminale, v, 0, il_y_a=2)
    ev = passer(eleve_u, terminale, v, 1, il_y_a=1)
    passer(eleve_u, terminale, v, 0, essai=True)
    assert f"• Test « {ev.titre} » : 20/20 (2 essais)" in bilan()["texte"]


def test_un_exercice_refait_compte_une_fois(bilan, v, eleve_u, terminale):
    repondre(eleve_u, terminale, v, "a", False, True)
    repondre(eleve_u, terminale, v, "b", False)
    assert "• Exercices : 2 faits, 1 réussi" in bilan()["texte"]


def test_les_savoir_faire_acquis_et_a_retravailler(bilan, v, eleve_u, terminale):
    s1, s2, *_ = v.savoir_faire.all()
    repondre(eleve_u, terminale, v, "a", True, True, True, savoir=s1.cle)
    repondre(eleve_u, terminale, v, "b", False, False, False, savoir=s2.cle)
    texte = bilan()["texte"]
    assert f"• Sait faire : {s1.titre}" in texte and f"• À retravailler : {s2.titre}" in texte


def test_un_rattrapage_n_est_compte_que_s_il_est_demande(bilan, v, eleve_u):
    r = v.etapes.exclude(rattrapage_de="").first()
    assert r, "le parcours d'essai contient un rattrapage"
    total = len(etapes_normales(v))
    assert f"sur {total}" in bilan()["texte"]
    lecon(eleve_u, v, r)
    assert f"1 leçon terminée sur {total + 1}" in bilan()["texte"]


def test_seuls_les_parcours_de_la_classe_comptent(bilan, v, admin, prepa, eleve_u):
    autre = importer_paquet(paquet_exemple(), par=admin)
    autre.publier()
    Rattachement.objects.create(groupe=prepa, parcours=autre.parcours)
    lecon(eleve_u, autre, autre.etapes.first())
    d = bilan()
    assert d["etapes"] == 0 and autre.parcours.titre not in d["texte"]


def test_un_prof_ne_detaille_que_ses_matieres(bilan, v, terminale, eleve_u, creer_eleve):
    lecon(eleve_u, v, etapes_normales(v)[0])
    prof = connecter(APIClient(), creer_eleve(terminale, role="prof", matieres=[Matiere.objects.create(nom="Anglais")]))
    d = bilan(client=prof)
    assert v.parcours.titre not in d["texte"] and d["etapes"] == 0


def test_un_eleve_ne_lit_pas_le_bilan(v, terminale, eleve_u):
    assert connecter(APIClient(), eleve_u).get(f"/api/groupes/{terminale.id}/eleves/{eleve_u.id}/bilan/").status_code == 404


def test_les_travaux_en_retard_sont_nommes(bilan, v, terminale):
    Devoir.objects.create(groupe=terminale, titre="Série 2", date_limite=timezone.now() - timedelta(days=1))
    assert "*Travail donné* : 0 fait sur 1, 1 en retard (Série 2)." in bilan()["texte"]


def test_les_listes_longues_sont_coupees():
    titres = [f"L{i}" for i in range(LECONS_CITEES + 3)]
    assert citer(titres).endswith("; et 3 autres") and "L0 ; L1" in citer(titres)
    assert citer(titres[: LECONS_CITEES + 1]).endswith("; et 1 autre") and citer(["seule"]) == "seule"


def test_elision_du_prenom():
    assert (de("Awa"), de("Élise"), de("Moussa"), de("Yacine")) == ("d'Awa", "d'Élise", "de Moussa", "de Yacine")
