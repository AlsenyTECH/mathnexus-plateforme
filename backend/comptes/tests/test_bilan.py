"""Lot 1f : « manage.py bilan_base » dit si une base contient des données réelles, et compte ses lignes.

Sert à décider s'il faut copier la base de Vercel sur le serveur, puis à vérifier la copie. L'installation seule
(organisation, année, classes du pilote, admin inscrit dans sa classe privée) n'est pas « réelle » ; tout ce
qu'une personne a fait l'est. La sortie ne contient que des nombres.
"""
import io
import json
import zipfile

import pytest
from django.core.management import call_command

from comptes.bilan import DOSSIER_PAQUETS, MODELES, donnees_reelles, slugs_precharges

pytestmark = pytest.mark.django_db


@pytest.fixture
def installation(organisation, annee, admin):
    """La base telle que la laisse le déploiement : admin, classes du pilote (sans parcours ici)."""
    call_command("preparer_pilote", stdout=io.StringIO())
    return admin


def bilan(*args):
    sortie = io.StringIO()
    call_command("bilan_base", *args, stdout=sortie)
    return sortie.getvalue()


def test_installation_seule_n_est_pas_reelle(installation):
    assert donnees_reelles() == []
    assert "Données réelles : non" in bilan()


def test_un_eleve_inscrit_est_reel(installation, creer_eleve):
    from organisations.models import Groupe

    creer_eleve(Groupe.objects.get(nom="Terminale S2"), telephone="779998877")
    raisons = donnees_reelles()
    assert "1 compte(s) autre(s) que l'admin" in raisons
    assert "1 inscription(s) dans une classe" in raisons
    sortie = bilan()
    assert "Données réelles : oui" in sortie
    assert "779998877" not in sortie and "Élève" not in sortie   # des nombres, jamais une personne


def test_la_progression_de_l_admin_est_reelle(installation):
    from contenus.exemple import paquet_exemple
    from contenus.importation import importer_paquet
    from contenus.models import Parcours
    from progression.models import Progression

    importer_paquet(paquet_exemple()).publier()
    Progression.objects.create(utilisateur=installation, parcours=Parcours.objects.get(slug="demo-evaluations"))
    raisons = donnees_reelles()
    assert any("progression" in r for r in raisons)
    assert "1 parcours importé(s) en plus des préchargés" in raisons


def test_une_classe_ajoutee_est_reelle(installation, organisation, annee):
    from organisations.models import Groupe

    Groupe.objects.create(organisation=organisation, annee=annee, nom="Seconde A", cycle="lycee")
    assert donnees_reelles() == ["1 classe(s) ajoutée(s) en plus du pilote"]


def test_les_comptes_d_essai_peuvent_etre_ignores(installation, creer_eleve):
    from devoirs.models import Devoir, Rendu
    from organisations.models import Groupe

    prepa = Groupe.objects.get(nom="Parcours prépa")
    prof, eleve = creer_eleve(prepa, telephone="771000009", role="prof"), creer_eleve(prepa, telephone="772223344")
    devoir = Devoir.objects.create(groupe=prepa, cree_par=prof, titre="Essai")
    Rendu.objects.create(devoir=devoir, eleve=eleve)
    assert donnees_reelles(ignorer_telephones=[prof.telephone, eleve.telephone]) == []
    assert donnees_reelles() != []


def test_comptes_bruts_pour_comparer_deux_bases(installation):
    lignes = bilan("--comptes").split()
    assert [l.split("|")[0] for l in lignes] == MODELES
    nombres = dict(l.split("|") for l in lignes)
    assert nombres["comptes.utilisateur"] == "1"
    assert nombres["organisations.groupe"] == "3"


def test_les_parcours_precharges_sont_reconnus_par_leur_slug():
    slugs = set()
    for chemin in DOSSIER_PAQUETS.glob("*.zip"):
        with zipfile.ZipFile(chemin) as z:
            slugs.add(json.loads(z.read("manifeste.json"))["parcours"]["slug"])
    assert slugs == slugs_precharges() and len(slugs) == 15   # 14 parcours et l'essai du format 4


def test_chaque_ligne_de_travail_a_un_auteur():
    from comptes.bilan import AUTEURS, TRAVAIL

    assert set(AUTEURS) == set(TRAVAIL)
