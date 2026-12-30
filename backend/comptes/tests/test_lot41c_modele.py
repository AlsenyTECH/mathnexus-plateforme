"""Lot 41c : l'accord du parent gardé sur le compte ; un mot de passe égal au nom de connexion est refusé."""
import io

import pytest
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.db import IntegrityError
from django.utils import timezone
from rest_framework.test import APIClient

from comptes import identifiant as module
from comptes.models import Utilisateur
from conftest import MDP, connecter

pytestmark = pytest.mark.django_db


@pytest.fixture
def awa(db):
    return Utilisateur.objects.create_user(identifiant="awa-k7m4", password=MDP, prenom="Awa", nom="Essai", statut="actif")


# --- Mot de passe trop facile -----------------------------------------------------------------------------------

@pytest.mark.parametrize("mdp", ["awa-k7m4", "AWA-K7M4", "awak7m4", "Awa K7m4"])
def test_l_identifiant_n_est_pas_un_mot_de_passe(awa, mdp):
    with pytest.raises(ValidationError) as e:
        validate_password(mdp, awa)
    assert "pour te connecter" in " ".join(e.value.messages)


@pytest.mark.parametrize("mdp", ["+221771234567", "77 123 45 67", "00221-77-123-45-67"])
def test_le_numero_n_est_pas_un_mot_de_passe(creer_eleve, mdp):
    with pytest.raises(ValidationError) as e:
        validate_password(mdp, creer_eleve(telephone="771234567"))
    assert "pour te connecter" in " ".join(e.value.messages)


def test_un_autre_mot_de_passe_reste_accepte(awa):
    validate_password("baobab-k7m4", awa)
    validate_password("bobo-k7m4")          # sans compte (contrôle de l'inscription avant la création) : rien à comparer


def test_l_api_refuse_l_identifiant_comme_nouveau_mot_de_passe(awa):
    r = connecter(APIClient(), awa).post("/api/moi/mot-de-passe/", {"actuel": MDP, "nouveau": "Awa-K7m4"}, format="json")
    assert r.status_code == 400 and "pour te connecter" in " ".join(r.data["nouveau"])
    awa.refresh_from_db()
    assert awa.check_password(MDP)


# --- Accord du parent -------------------------------------------------------------------------------------------

def test_l_accord_du_parent_survit_a_l_admin_qui_l_a_note(awa, admin):
    awa.noter_accord_parent(admin)
    awa.save()
    awa.refresh_from_db()
    assert awa.accord_parent_par == admin and timezone.now() - awa.accord_parent_le < timezone.timedelta(minutes=1)
    admin.delete()
    awa.refresh_from_db()
    assert awa.accord_parent_par is None and awa.accord_parent_le is not None


# --- Deux tirages identiques au même moment : la base refuse, on retire -------------------------------------------

def test_un_identifiant_deja_pris_entre_temps_est_retire(awa, monkeypatch):
    tirages = iter(["awa-k7m4", "awa-k7m4", "awa-p9r2"])
    monkeypatch.setattr(module, "nouvel_identifiant", lambda prenom: next(tirages))
    u = module.avec_nouvel_identifiant("Awa", lambda i: Utilisateur.objects.create_user(
        identifiant=i, password=MDP, prenom="Awa", nom="Autre"))
    assert u.identifiant == "awa-p9r2" and Utilisateur.objects.count() == 2


def test_une_autre_erreur_de_la_base_n_est_pas_cachee(awa, monkeypatch):
    monkeypatch.setattr(module, "nouvel_identifiant", lambda prenom: "awa-k7m4")
    with pytest.raises(IntegrityError):
        module.avec_nouvel_identifiant("Awa", lambda i: Utilisateur.objects.create_user(
            identifiant=i, password=MDP, prenom="Awa", nom="Autre"))
    assert Utilisateur.objects.count() == 1        # la transaction du test n'est pas cassée


@pytest.mark.django_db(transaction=True)      # importer_base vide toute la base
def test_la_copie_de_la_base_garde_l_accord(awa, admin, tmp_path):
    """Le compte désigne un autre compte (l'admin) : la copie doit retrouver ce lien, dans n'importe quel ordre."""
    awa.noter_accord_parent(admin)
    awa.save()
    sortie = io.StringIO()
    call_command("exporter_base", stdout=sortie)
    fichier = tmp_path / "base.json"
    fichier.write_text(sortie.getvalue(), encoding="utf-8")
    call_command("importer_base", str(fichier), "--remplacer", stdout=io.StringIO())
    copie = Utilisateur.objects.get(identifiant="awa-k7m4")
    assert copie.accord_parent_par_id == admin.id and copie.accord_parent_le is not None
