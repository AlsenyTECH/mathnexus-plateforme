import datetime


import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

MDP = "Cahier-quadrille-2026"


@pytest.fixture(autouse=True)
def _cache_vide():
    cache.clear()  # la limitation des tentatives repart de zéro à chaque test
    yield
    cache.clear()


@pytest.fixture(autouse=True)
def _fichiers_temporaires(settings, tmp_path):
    """Lot 1c : chaque test range ses fichiers dans son propre dossier, sur disque (comme le serveur)."""
    settings.FICHIERS_RACINE = str(tmp_path / "fichiers")
    return tmp_path / "fichiers"


@pytest.fixture
def client_api():
    return APIClient()


@pytest.fixture
def organisation(db):
    from organisations.models import Organisation

    return Organisation.objects.create(nom="Mathnexus Education", slug="mathnexus")


@pytest.fixture
def annee(db):
    from organisations.models import AnneeScolaire

    return AnneeScolaire.objects.create(
        libelle="2026-2027", debut=datetime.date(2026, 10, 1), fin=datetime.date(2027, 7, 31), en_cours=True
    )


@pytest.fixture
def terminale(organisation, annee):
    from organisations.models import Groupe

    return Groupe.objects.create(organisation=organisation, annee=annee, nom="Terminale S2", cycle="lycee")


@pytest.fixture
def prepa(organisation, annee):
    from organisations.models import Groupe

    return Groupe.objects.create(organisation=organisation, annee=annee, nom="ECG 1", cycle="prepa")


@pytest.fixture
def admin(db):
    from comptes.models import Utilisateur

    return Utilisateur.objects.create_superuser("771000000", MDP, prenom="Alseny", nom="Diallo")


@pytest.fixture
def creer_eleve(db):
    """Fabrique un élève actif inscrit (et validé) dans les groupes donnés."""
    from comptes.models import Utilisateur
    from organisations.models import Inscription

    compteur = {"n": 0}

    def fabrique(*groupes, telephone=None, role="eleve", statut="actif", matieres=None):
        """Un prof (lot 19) est affecté aux matières données, sinon à celles des parcours déjà rattachés au groupe."""
        from contenus.models import Matiere
        from organisations.models import Enseignement

        compteur["n"] += 1
        tel = telephone or f"77200{compteur['n']:04d}"
        u = Utilisateur.objects.create_user(tel, MDP, prenom=f"Élève{compteur['n']}", nom="Test", statut=statut)
        for g in groupes:
            Inscription.objects.create(utilisateur=u, groupe=g, role=role).valider(par=None)
            if role == "prof":
                liste = matieres if matieres is not None else Matiere.objects.filter(parcours__rattachements__groupe=g).distinct()
                for m in liste:
                    Enseignement.objects.get_or_create(utilisateur=u, groupe=g, matiere=m)
        return u

    return fabrique


def connecter(client, utilisateur):
    client.force_login(utilisateur)
    return client


def connecter_avec_code(client, utilisateur):
    """Lot 41c : un compte à double authentification active, dont la session a donné son code."""
    from django.utils import timezone

    from comptes import totp
    from comptes.models import DoubleAuthentification

    DoubleAuthentification.objects.update_or_create(
        utilisateur=utilisateur, defaults={"secret": totp.nouveau_secret(), "active_le": timezone.now()})
    client.force_login(utilisateur)
    session = client.session
    session[totp.SESSION_OK] = True
    session.save()
    return client
