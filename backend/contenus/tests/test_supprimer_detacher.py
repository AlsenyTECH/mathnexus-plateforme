"""Lot 46 : supprimer un parcours, le détacher d'une classe, et ne pas le voir revenir au déploiement suivant."""
import hashlib
import io

import pytest
from django.core.management import call_command

from comptes.models import JournalAudit
from conftest import connecter
from contenus.exemple import paquet_exemple
from contenus.importation import importer_paquet
from contenus.models import Parcours, Rattachement, Retrait
from devoirs.models import Devoir, Rendu
from evaluations.models import Tentative
from organisations.models import Groupe
from progression.models import Progression

pytestmark = pytest.mark.django_db
SLUG = "demo-evaluations"
URL = f"/api/admin/contenus/parcours/{SLUG}/"
P1 = "physique-p1-cinematique"


@pytest.fixture
def parcours(admin, terminale):
    v = importer_paquet(paquet_exemple(), par=admin)
    v.publier()
    Rattachement.objects.create(groupe=terminale, parcours=v.parcours)
    return v.parcours


@pytest.fixture
def travail(parcours, terminale, creer_eleve):
    """Un élève a lu une étape, passé un test et rendu un devoir."""
    eleve = creer_eleve(terminale)
    evaluation = parcours.version_publiee().evaluations.first()
    Progression.objects.create(utilisateur=eleve, parcours=parcours, cle_etape="x")
    t = Tentative.objects.create(utilisateur=eleve, groupe=terminale, parcours=parcours, evaluation=evaluation,
                                 cle_evaluation=evaluation.cle, total=evaluation.total)
    t.reponses.create(question=evaluation.questions.first())
    d = Devoir.objects.create(groupe=terminale, parcours=parcours, type=Devoir.Type.ETAPE, titre="Lire", cle_etape="x")
    Rendu.objects.create(devoir=d, eleve=eleve)
    return eleve


def deployer():
    """Ce que demarrer.sh lance à chaque déploiement."""
    call_command("initialiser_plateforme", stdout=io.StringIO())
    call_command("preparer_pilote", stdout=io.StringIO())


# --- Supprimer ---------------------------------------------------------------------------


def test_reserve_a_l_admin(client_api, parcours, terminale, creer_eleve):
    detacher = f"/api/admin/groupes/{terminale.id}/parcours/{SLUG}/"
    for compte in (None, creer_eleve(terminale), creer_eleve(terminale, role="prof")):
        if compte:
            connecter(client_api, compte)
        assert client_api.get(URL).status_code == 403
        assert client_api.delete(URL, {"confirmation": parcours.titre}, format="json").status_code == 403
        assert client_api.delete(detacher).status_code == 403
    assert Rattachement.objects.filter(parcours=parcours).exists()


def test_un_parcours_jamais_utilise_se_supprime(client_api, admin, parcours):
    connecter(client_api, admin)
    r = client_api.get(URL)
    assert r.data["titre_exige"] is False and r.data["perdu"]["eleves"] == 0
    assert r.data["classes"] == ["Terminale S2"]
    assert client_api.delete(URL).status_code == 204
    assert not Parcours.objects.filter(slug=SLUG).exists()
    assert JournalAudit.objects.filter(action="parcours_supprime").count() == 1
    assert client_api.delete(URL).status_code == 404


def test_l_essai_d_un_prof_n_est_pas_du_travail_d_eleve(client_api, admin, parcours, terminale):
    e = parcours.version_publiee().evaluations.first()
    Tentative.objects.create(utilisateur=admin, groupe=terminale, parcours=parcours, evaluation=e, cle_evaluation=e.cle,
                             total=e.total, essai=True)
    connecter(client_api, admin)
    assert client_api.get(URL).data["titre_exige"] is False
    assert client_api.delete(URL).status_code == 204


def test_avec_du_travail_le_titre_est_exige(client_api, admin, parcours, travail):
    connecter(client_api, admin)
    r = client_api.get(URL)
    assert r.data["titre_exige"] is True
    assert r.data["perdu"] == {"eleves": 1, "etapes": 1, "tests": 1, "exercices": 0, "devoirs": 1, "copies": 1, "pdf": 0}
    for mauvais in (None, {"confirmation": ""}, {"confirmation": "autre"}, {"confirmation": ["x"]}):
        assert client_api.delete(URL, mauvais, format="json").status_code == 400
    assert Tentative.objects.count() == 1 and Parcours.objects.filter(slug=SLUG).exists()
    r = client_api.delete(URL, {"confirmation": f"  {parcours.titre.upper()} "}, format="json")
    assert r.status_code == 204
    assert not (Tentative.objects.exists() or Progression.objects.exists() or Devoir.objects.exists())
    travail.refresh_from_db()   # le compte de l'élève, lui, reste


def test_un_parcours_supprime_ne_revient_pas_au_deploiement(client_api, admin, organisation, annee):
    deployer()
    assert Rattachement.objects.filter(parcours__slug=P1).exists()
    connecter(client_api, admin)
    assert client_api.delete(f"/api/admin/contenus/parcours/{P1}/").status_code == 204
    deployer()
    assert not Parcours.objects.filter(slug=P1).exists()


def test_l_envoi_automatique_ne_le_ramene_pas_mais_l_admin_le_peut(client_api, admin, parcours, terminale, settings):
    from django.core.files.uploadedfile import SimpleUploadedFile
    from rest_framework.test import APIClient

    settings.CLE_DEPLOIEMENT_SHA256 = hashlib.sha256(b"cle-essai").hexdigest()
    connecter(client_api, admin)
    client_api.delete(URL)

    def envoyer(client, **entetes):
        return client.post("/api/admin/contenus/import/", {"paquet": SimpleUploadedFile("p.zip", paquet_exemple())}, **entetes)

    r = envoyer(APIClient(), HTTP_AUTHORIZATION="Cle-Deploiement cle-essai")
    assert r.status_code == 409 and "supprimé" in r.data["detail"]   # 409 : le moteur l'affiche sans échouer
    assert not Parcours.objects.filter(slug=SLUG).exists()
    assert envoyer(client_api).status_code == 201                    # à la main : un choix, donc il revient
    assert not Retrait.objects.filter(slug=SLUG, groupe=None).exists()
    assert not Rattachement.objects.filter(parcours__slug=SLUG).exists()   # en brouillon, dans aucune classe


# --- Détacher ----------------------------------------------------------------------------


def test_detacher_garde_le_travail_et_se_rattache(client_api, admin, parcours, terminale, travail):
    connecter(client_api, admin)
    url = f"/api/admin/groupes/{terminale.id}/parcours/"
    assert client_api.delete(f"{url}{SLUG}/").status_code == 204
    assert Progression.objects.count() == 1 and Tentative.objects.count() == 1
    connecter(client_api, travail)
    assert client_api.get(f"/api/groupes/{terminale.id}/parcours/").data == []
    connecter(client_api, admin)
    assert client_api.post(url, {"parcours": SLUG}, format="json").status_code == 201
    assert not Retrait.objects.exists()


def test_un_parcours_detache_ne_revient_pas_au_deploiement(client_api, admin, organisation, annee):
    deployer()
    groupe = Groupe.objects.get(nom="Terminale S2")
    connecter(client_api, admin)
    assert client_api.delete(f"/api/admin/groupes/{groupe.id}/parcours/{P1}/").status_code == 204
    deployer()
    slugs = set(groupe.rattachements.values_list("parcours__slug", flat=True))
    assert P1 not in slugs and "physique-p2-dynamique" in slugs
