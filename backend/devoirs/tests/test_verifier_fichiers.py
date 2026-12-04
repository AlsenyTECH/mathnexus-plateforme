"""Lot 1e : « manage.py verifier_fichiers » contrôle qu'une base restaurée retrouve ses fichiers sur le disque.

Après une restauration (base et volume « fichiers » remis séparément), chaque photo de copie et chaque sujet joint
qui pointe vers un fichier doit le trouver, avec la taille enregistrée. Un fichier manquant ou tronqué fait échouer
la commande (et donc l'essai de restauration). Les fichiers encore en base (Vercel) et ceux du disque qu'aucune ligne
ne cite sont seulement comptés.
"""
import io

import pytest
from django.core.files.base import ContentFile
from django.core.management import call_command
from django.core.management.base import CommandError

from devoirs.models import Devoir, PieceJointe, Photo, Rendu
from devoirs.stockage import stockage_prive

pytestmark = pytest.mark.django_db

PHOTO = b"\xff\xd8\xff" + b"p" * 300
PDF = b"%PDF-1.4\n" + b"0" * 100


@pytest.fixture
def donnees(terminale, creer_eleve):
    prof, eleve = creer_eleve(terminale, role="prof"), creer_eleve(terminale)
    devoir = Devoir.objects.create(groupe=terminale, cree_par=prof, type="libre", titre="Devoir",
                                   date_limite="2026-12-01T20:00:00Z")
    rendu = Rendu.objects.create(devoir=devoir, eleve=eleve)
    stockage = stockage_prive()
    nom_photo = stockage.save("copies/aaaa", ContentFile(PHOTO))
    nom_sujet = stockage.save("sujets/bbbb", ContentFile(PDF))
    return {
        "photo": Photo.objects.create(rendu=rendu, type_mime="image/jpeg", taille=len(PHOTO), fichier=nom_photo),
        "sujet": PieceJointe.objects.create(devoir=devoir, nom="td.pdf", type_mime="application/pdf",
                                            taille=len(PDF), fichier=nom_sujet),
        "rendu": rendu,
        "devoir": devoir,
    }


def verifier():
    sortie = io.StringIO()
    call_command("verifier_fichiers", stdout=sortie)
    return sortie.getvalue()


def test_tout_est_la(donnees):
    sortie = verifier()
    assert "2 fichier(s) vérifié(s)" in sortie
    assert "manquant" not in sortie


def test_un_fichier_manquant_fait_echouer(donnees):
    stockage_prive().delete(donnees["photo"].fichier.name)
    with pytest.raises(CommandError, match="1 fichier"):
        verifier()


def test_un_fichier_tronque_fait_echouer(donnees):
    stockage = stockage_prive()
    nom = donnees["sujet"].fichier.name
    stockage.delete(nom)
    stockage.save(nom, ContentFile(PDF[:20]))
    with pytest.raises(CommandError, match="1 fichier"):
        verifier()


def test_les_fichiers_encore_en_base_sont_comptes_sans_echec(donnees):
    Photo.objects.create(rendu=donnees["rendu"], type_mime="image/jpeg", taille=len(PHOTO), donnees=PHOTO)
    assert "1 encore en base" in verifier()


def test_un_fichier_que_rien_ne_cite_est_compte_sans_echec(donnees):
    stockage_prive().save("copies/orphelin", ContentFile(b"x"))
    assert "1 fichier(s) du disque cité(s) par aucune ligne" in verifier()


def test_rien_ne_revele_de_donnee_personnelle(donnees):
    stockage_prive().delete(donnees["photo"].fichier.name)
    with pytest.raises(CommandError) as erreur:
        verifier()
    assert "td.pdf" not in str(erreur.value)
    assert donnees["rendu"].eleve.telephone not in str(erreur.value)


def test_base_vide_et_disque_vide(_fichiers_temporaires):
    assert "0 fichier(s) vérifié(s)" in verifier()
