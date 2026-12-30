"""« Mes études » : un admin (ou un prof) inscrit comme élève dans une classe y travaille pour lui. Son travail est
enregistré comme celui d'un élève. Partout ailleurs, ce qu'il essaie ne laisse toujours aucune trace."""
import pytest
from rest_framework.test import APIClient

from conftest import connecter
from contenus.exemple import paquet_exemple, paquet_exemple4
from contenus.importation import importer_paquet
from contenus.models import Rattachement
from evaluations.models import EntreeCarnet, Tentative
from evaluations import carnet
from exercices.models import ReponseExercice, Revision
from organisations.models import Inscription
from progression.models import Progression
from systeme.taches import menage

pytestmark = pytest.mark.django_db


@pytest.fixture
def parcours(terminale, prepa):
    versions = [importer_paquet(paquet_exemple()), importer_paquet(paquet_exemple4())]
    for v in versions:
        v.publier()
        for g in (terminale, prepa):
            Rattachement.objects.create(groupe=g, parcours=v.parcours, ouverture=Rattachement.Ouverture.TOUT)
    return versions


@pytest.fixture
def etudiant(admin, terminale, parcours):
    """L'admin, élève validé de Terminale ; il n'est pas inscrit en prépa."""
    Inscription.objects.create(utilisateur=admin, groupe=terminale, role="eleve").valider(par=admin)
    return admin


def url(groupe, version, suite):
    return f"/api/groupes/{groupe.id}/parcours/{version.parcours.slug}/{suite}"


def repondre(c, groupe, version, vue=""):
    return c.post(url(groupe, version, f"exercices/demo-choix/reponse/{vue}"), {"choix": 1}, format="json")


def passer(c, groupe, version, vue=""):
    ev = version.evaluations.filter(role="sortie").first() or version.evaluations.first()
    t = c.post(url(groupe, version, f"evaluations/{ev.cle}/tentatives/{vue}")).data
    assert c.post(f"/api/tentatives/{t['id']}/terminer/", {"temps": {}}, format="json").status_code == 200
    return ev, Tentative.objects.get(pk=t["id"])


def lecon_sans_test(version):
    return version.etapes.filter(evaluations__isnull=True).first()


def test_dans_mes_etudes_la_lecon_est_enregistree(etudiant, terminale, parcours):
    c, v = connecter(APIClient(), etudiant), parcours[0]
    lecon = lecon_sans_test(v) or v.etapes.first()
    c.get(url(terminale, v, f"etapes/{lecon.cle}/"))
    assert Progression.objects.filter(utilisateur=etudiant, cle_etape=lecon.cle, validee_le__isnull=True).exists()
    for ev in lecon.evaluations.all():
        assert c.post(url(terminale, v, f"etapes/{lecon.cle}/valider/")).status_code == 409   # même règle qu'un élève
        passer(c, terminale, v)
    assert c.post(url(terminale, v, f"etapes/{lecon.cle}/valider/")).data["validee"] is True
    assert c.get(url(terminale, v, f"etapes/{lecon.cle}/")).data["validee"] is True
    assert c.get(url(terminale, v, "")).data["avancement"]["validees"] == 1


def test_dans_mes_etudes_l_exercice_est_enregistre_et_revient_en_revision(etudiant, terminale, parcours):
    r = repondre(connecter(APIClient(), etudiant), terminale, parcours[1])
    assert r.status_code == 201 and "essai" not in r.data
    assert ReponseExercice.objects.filter(utilisateur=etudiant, groupe=terminale).count() == 1
    assert Revision.objects.filter(utilisateur=etudiant).exists()


def test_dans_mes_etudes_le_test_est_garde_et_remplit_le_carnet(etudiant, terminale, parcours):
    c = connecter(APIClient(), etudiant)
    _, t = passer(c, terminale, parcours[0])
    assert t.essai is False
    Tentative.objects.update(commencee_le="2026-01-01T00:00Z")
    menage()                                                        # le ménage de nuit n'efface que les essais
    assert Tentative.objects.filter(pk=t.pk).exists()
    carnet.synchroniser(etudiant)
    assert EntreeCarnet.objects.filter(utilisateur=etudiant, groupe=terminale).exists()


def test_un_essai_d_avant_ne_bloque_pas_le_vrai_test(etudiant, terminale, parcours):
    """Un essai commencé avant la correction ne doit être ni repris, ni affiché comme un résultat."""
    c, v = connecter(APIClient(), etudiant), parcours[0]
    ev = v.evaluations.first()
    ancien = Tentative.objects.create(utilisateur=etudiant, groupe=terminale, parcours=v.parcours, evaluation=ev,
                                      cle_evaluation=ev.cle, essai=True, total=ev.total)
    assert c.get(url(terminale, v, f"evaluations/{ev.cle}/")).data["en_cours"] is None
    t = c.post(url(terminale, v, f"evaluations/{ev.cle}/tentatives/")).data
    assert t["id"] != str(ancien.id) and Tentative.objects.get(pk=t["id"]).essai is False


def test_hors_de_mes_etudes_l_admin_ne_laisse_aucune_trace(etudiant, prepa, parcours):
    c = connecter(APIClient(), etudiant)
    lecon = parcours[0].etapes.first()
    c.get(url(prepa, parcours[0], f"etapes/{lecon.cle}/"))
    assert c.post(url(prepa, parcours[0], f"etapes/{lecon.cle}/valider/")).data["validee"] is False
    assert repondre(c, prepa, parcours[1]).data["essai"] is True
    assert passer(c, prepa, parcours[0])[1].essai is True
    assert not Progression.objects.exists() and not ReponseExercice.objects.exists()


@pytest.mark.parametrize("statut", ["en_attente", "refusee"])
def test_une_inscription_non_validee_ne_compte_pas(admin, terminale, parcours, statut):
    Inscription.objects.create(utilisateur=admin, groupe=terminale, role="eleve", statut=statut)
    assert repondre(connecter(APIClient(), admin), terminale, parcours[1]).data["essai"] is True


def test_le_prof_de_la_classe_ne_laisse_toujours_aucune_trace(terminale, parcours, creer_eleve):
    c = connecter(APIClient(), creer_eleve(terminale, role="prof"))
    assert repondre(c, terminale, parcours[1]).data["essai"] is True
    assert passer(c, terminale, parcours[0])[1].essai is True
    assert not ReponseExercice.objects.exists()


def test_voir_comme_un_eleve_n_enregistre_rien_meme_dans_sa_classe(etudiant, terminale, parcours):
    """L'écran « Vue élève » promet que rien n'est enregistré."""
    c, v = connecter(APIClient(), etudiant), parcours[0]
    c.get(url(terminale, v, f"etapes/{v.etapes.first().cle}/?vue=eleve"))
    assert repondre(c, terminale, parcours[1], "?vue=eleve").data["essai"] is True
    assert passer(c, terminale, v, "?vue=eleve")[1].essai is True
    assert not Progression.objects.exists() and not ReponseExercice.objects.exists()


def test_un_eleve_ne_peut_pas_cacher_son_travail_avec_vue(terminale, parcours, creer_eleve):
    c = connecter(APIClient(), creer_eleve(terminale))
    assert repondre(c, terminale, parcours[1], "?vue=eleve").status_code == 201
    assert passer(c, terminale, parcours[0], "?vue=eleve")[1].essai is False


def test_l_admin_garde_ses_droits_dans_sa_propre_classe(etudiant, terminale, parcours):
    v = parcours[0]
    Rattachement.objects.filter(groupe=terminale, parcours=v.parcours).update(ouverture="progressive")
    c = connecter(APIClient(), etudiant)
    cle = v.etapes.first().cle
    assert c.get(url(terminale, v, f"etapes/{cle}/")).status_code == 200                      # il lit tout
    assert c.post(url(terminale, v, "ouverture/"), {"etapes": [cle]}, format="json").status_code == 200
