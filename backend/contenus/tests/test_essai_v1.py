"""Lot 1f : comptes d'essai du scénario V1 (preparer_essai_v1), pour le jouer sur le domaine avant la copie de la base.

En production, la commande n'accepte qu'une base sans données réelles, avec un drapeau explicite ; les mots de passe
sont tirés au hasard ; --effacer retire les comptes et tout ce qu'ils ont produit (fichiers compris), sans toucher à
l'admin ni aux classes du pilote. Création et effacement vont au journal d'audit.
"""
import io

import pytest
from django.core.files.base import ContentFile
from django.core.management import call_command
from django.core.management.base import CommandError

from comptes.models import JournalAudit, Utilisateur
from devoirs.models import Devoir, Photo, Rendu
from devoirs.stockage import stockage_prive
from organisations.models import Groupe, Inscription

pytestmark = pytest.mark.django_db


@pytest.fixture
def installation(organisation, annee, settings):
    settings.DEBUG = False
    Utilisateur.objects.create_superuser("775550000", "Mot-de-passe-admin-1", prenom="Admin", nom="Vrai")
    call_command("preparer_pilote", stdout=io.StringIO())


def preparer(*args):
    sortie = io.StringIO()
    call_command("preparer_essai_v1", *args, stdout=sortie)
    return dict(morceau.split("=", 1) for morceau in sortie.getvalue().split())


def test_refuse_la_production_sans_drapeau(installation):
    with pytest.raises(CommandError, match="--production-avant-bascule"):
        call_command("preparer_essai_v1", stdout=io.StringIO())
    assert Utilisateur.objects.count() == 1


def test_cree_les_comptes_avec_des_mots_de_passe_au_hasard(installation):
    valeurs = preparer("--production-avant-bascule")
    assert set(valeurs) == {"MDP_ADMIN", "MDP_ELEVE", "MDP_AWA", "MDP_DEMO", "GROUPE_DEMO"}
    assert len({valeurs[c] for c in ("MDP_ADMIN", "MDP_ELEVE", "MDP_AWA", "MDP_DEMO")}) == 4
    prof = Utilisateur.objects.get(telephone="+221771000000")
    assert prof.is_superuser and prof.check_password(valeurs["MDP_ADMIN"])
    eleve = Utilisateur.objects.get(telephone="+221772223344")
    assert eleve.check_password(valeurs["MDP_ELEVE"]) and eleve.telephone_parent == "+221776665544"
    assert Inscription.objects.get(utilisateur=eleve).groupe.nom == "Parcours prépa"
    assert Inscription.objects.get(utilisateur=eleve).statut == "validee"
    assert str(Groupe.objects.get(nom="Démo évaluations").id) == valeurs["GROUPE_DEMO"]
    assert Utilisateur.objects.get(telephone="+221770000001").check_password(valeurs["MDP_DEMO"])
    assert JournalAudit.objects.filter(action="comptes_essai_crees").exists()


def test_refuse_une_base_avec_des_donnees_reelles(installation):
    vrai = Utilisateur.objects.create_user("776001122", "Mot-de-passe-eleve-1", prenom="E", nom="R", statut="actif")
    Inscription.objects.create(utilisateur=vrai, groupe=Groupe.objects.get(nom="Terminale S2"), role="eleve")
    with pytest.raises(CommandError, match="données réelles"):
        preparer("--production-avant-bascule")
    assert not Utilisateur.objects.filter(telephone="+221771000000").exists()


def test_relancer_repart_de_zero(installation):
    preparer("--production-avant-bascule")
    prof = Utilisateur.objects.get(telephone="+221771000000")
    Devoir.objects.create(groupe=Groupe.objects.get(nom="Parcours prépa"), cree_par=prof, titre="Ancien essai")
    valeurs = preparer("--production-avant-bascule")
    assert not Devoir.objects.exists()
    assert Utilisateur.objects.get(telephone="+221771000000").check_password(valeurs["MDP_ADMIN"])
    assert Utilisateur.objects.count() == 5


def test_effacer_retire_tout_ce_que_les_comptes_ont_produit(installation, django_capture_on_commit_callbacks):
    preparer("--production-avant-bascule")
    prof = Utilisateur.objects.get(telephone="+221771000000")
    eleve = Utilisateur.objects.get(telephone="+221772223344")
    devoir = Devoir.objects.create(groupe=Groupe.objects.get(nom="Parcours prépa"), cree_par=prof, titre="Essai")
    rendu = Rendu.objects.create(devoir=devoir, eleve=eleve)
    nom = stockage_prive().save("copies/essai", ContentFile(b"\xff\xd8\xff" + b"x" * 50))
    Photo.objects.create(rendu=rendu, type_mime="image/jpeg", taille=53, fichier=nom)

    with django_capture_on_commit_callbacks(execute=True):   # le fichier part après la validation
        call_command("preparer_essai_v1", "--effacer", stdout=io.StringIO())

    assert list(Utilisateur.objects.values_list("telephone", flat=True)) == ["+221775550000"]
    assert not Devoir.objects.exists() and not Photo.objects.exists()
    assert not stockage_prive().exists(nom)
    assert set(Groupe.objects.values_list("nom", flat=True)) == {"Parcours prépa", "Terminale S2", "Recherche MCS Alseny DIALLO"}
    assert JournalAudit.objects.filter(action="comptes_essai_effaces").exists()


def test_n_efface_jamais_le_compte_admin_du_env(installation, monkeypatch):
    Utilisateur.objects.create_superuser("771000000", "Mot-de-passe-admin-2", prenom="Admin", nom="Homonyme")
    monkeypatch.setenv("ADMIN_TELEPHONE", "771000000")
    call_command("preparer_essai_v1", "--effacer", stdout=io.StringIO())
    assert Utilisateur.objects.filter(telephone="+221771000000").exists()
