"""Lot 40 : une leçon qui contient une évaluation n'est « terminée » qu'une fois l'évaluation passée."""
from datetime import timedelta

import pytest
from django.utils import timezone

from conftest import connecter
from evaluations.models import Tentative
from evaluations.tests.test_tentatives import CHRONO, commencer, demo, eleve, terminer  # noqa: F401 (fixtures)
from progression.models import Progression

pytestmark = pytest.mark.django_db


def valider(client, groupe, cle="evaluation-c"):
    return client.post(f"/api/groupes/{groupe.id}/parcours/demo-evaluations/etapes/{cle}/valider/")


def test_sans_tentative_la_lecon_n_est_pas_validee(eleve, terminale):  # noqa: F811
    r = valider(eleve, terminale)
    assert r.status_code == 409 and r.data["raison"] == "evaluation_a_faire"
    assert [e["cle"] for e in r.data["evaluations"]] == [CHRONO]
    assert not Progression.objects.filter(cle_etape="evaluation-c", validee_le__isnull=False).exists()


def test_une_tentative_commencee_ne_suffit_pas_terminee_oui(eleve, terminale):  # noqa: F811
    t = commencer(eleve, terminale, CHRONO)
    assert valider(eleve, terminale).status_code == 409
    terminer(eleve, t["id"])
    r = valider(eleve, terminale)
    assert r.status_code == 200 and r.data["validee"] is True


def test_le_temps_ecoule_compte_comme_termine(eleve, terminale):  # noqa: F811
    t = commencer(eleve, terminale, CHRONO)
    Tentative.objects.filter(pk=t["id"]).update(echeance=timezone.now() - timedelta(minutes=1))
    assert valider(eleve, terminale).status_code == 200


def test_la_tentative_d_un_camarade_ne_compte_pas(eleve, terminale, creer_eleve):  # noqa: F811
    from rest_framework.test import APIClient

    autre = connecter(APIClient(), creer_eleve(terminale, telephone="773330000"))
    terminer(autre, commencer(autre, terminale, CHRONO)["id"])
    assert valider(eleve, terminale).status_code == 409


def test_une_lecon_deja_validee_le_reste(eleve, terminale):  # noqa: F811
    from comptes.models import Utilisateur
    from contenus.models import Parcours

    u = Utilisateur.objects.get(inscriptions__groupe=terminale, inscriptions__role="eleve")
    Progression.objects.create(utilisateur=u, parcours=Parcours.objects.get(slug="demo-evaluations"),
                               cle_etape="evaluation-c", validee_le=timezone.now())
    assert valider(eleve, terminale).status_code == 200
