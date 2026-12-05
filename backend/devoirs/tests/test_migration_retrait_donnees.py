"""Lot 1f : la migration qui retire la colonne « donnees » s'arrête si un contenu y est encore (rien n'est perdu).

On remonte à la migration 0003 (colonne présente), on y range une photo en base, et la migration 0004 doit refuser
sans rien supprimer ; une fois le contenu sorti, elle passe et la colonne disparaît.
"""
import datetime

import pytest
from django.db import connection
from django.db.migrations.executor import MigrationExecutor

pytestmark = pytest.mark.django_db(transaction=True)

AVANT = [("devoirs", "0003_fichiers_sur_disque")]
APRES = [("devoirs", "0004_retrait_donnees_vercel")]


def migrer(cible):
    executor = MigrationExecutor(connection)
    executor.loader.build_graph()
    executor.migrate(cible)
    return executor.loader.project_state(cible).apps


def colonnes(table):
    with connection.cursor() as curseur:
        return {c.name for c in connection.introspection.get_table_description(curseur, table)}


@pytest.fixture
def photo_en_base():
    apps = migrer(AVANT)
    Organisation = apps.get_model("organisations", "Organisation")
    Annee = apps.get_model("organisations", "AnneeScolaire")
    Groupe = apps.get_model("organisations", "Groupe")
    Utilisateur = apps.get_model("comptes", "Utilisateur")
    Devoir, Rendu, Photo = (apps.get_model("devoirs", n) for n in ("Devoir", "Rendu", "Photo"))
    groupe = Groupe.objects.create(
        organisation=Organisation.objects.create(nom="Org", slug="org"),
        annee=Annee.objects.create(libelle="2026-2027", debut=datetime.date(2026, 10, 1), fin=datetime.date(2027, 7, 31)),
        nom="Classe", cycle="lycee", code_inscription="CODE-ESSAI-1")
    eleve = Utilisateur.objects.create(telephone="+221770001122", password="x", prenom="E", nom="T")
    rendu = Rendu.objects.create(devoir=Devoir.objects.create(groupe=groupe, titre="D"), eleve=eleve)
    photo = Photo.objects.create(rendu=rendu, type_mime="image/jpeg", taille=3, donnees=b"\xff\xd8\xff")
    yield Photo, photo
    Photo.objects.all().delete()   # sinon le garde-fou refuserait aussi de remettre la base à jour
    migrer(MigrationExecutor(connection).loader.graph.leaf_nodes())


def test_refuse_tant_qu_un_contenu_est_en_base(photo_en_base):
    Photo, photo = photo_en_base
    with pytest.raises(RuntimeError, match="encore dans la colonne"):
        migrer(APRES)
    assert "donnees" in colonnes("devoirs_photo")
    assert bytes(Photo.objects.get(pk=photo.pk).donnees) == b"\xff\xd8\xff"


def test_passe_une_fois_le_contenu_sorti(photo_en_base):
    Photo, photo = photo_en_base
    Photo.objects.filter(pk=photo.pk).update(donnees=None, fichier="copies/sorti")
    migrer(APRES)
    assert "donnees" not in colonnes("devoirs_photo") and "donnees" not in colonnes("devoirs_piecejointe")
