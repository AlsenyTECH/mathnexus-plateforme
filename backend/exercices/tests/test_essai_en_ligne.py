"""Le parcours d'essai du format 4 arrive tout seul au démarrage, dans la classe privée de l'admin, une seule fois."""
from pathlib import Path

import pytest
from django.core.management import call_command

from contenus.exemple import paquet_exemple4
from contenus.models import Parcours, Rattachement
from organisations.models import Groupe

pytestmark = pytest.mark.django_db
FICHIER = Path(__file__).resolve().parents[2] / "contenus_initiaux" / "demo-format-4.zip"


def test_le_fichier_precharge_est_bien_l_exemple():
    assert FICHIER.read_bytes() == paquet_exemple4()


def test_rattache_une_seule_fois_a_la_classe_privee(organisation, annee, terminale):
    prive = Groupe.objects.create(organisation=organisation, annee=annee, nom="Recherche MCS Alseny DIALLO", cycle="universite")
    call_command("initialiser_plateforme")
    parcours = Parcours.objects.get(slug="demo-format-4")
    assert parcours.version_publiee().exercices.count() == 4
    assert list(Rattachement.objects.filter(parcours=parcours).values_list("groupe", flat=True)) == [prive.id]
    Rattachement.objects.filter(parcours=parcours).delete()   # l'admin le détache
    call_command("initialiser_plateforme")
    assert not Rattachement.objects.filter(parcours=parcours).exists()   # il ne revient pas
