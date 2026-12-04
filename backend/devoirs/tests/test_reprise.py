"""Lot 1c, étape 3 : « manage.py sortir_fichiers_de_la_base » reprend les photos et sujets restés en base.

Cas réel : au lot 1f, la base de Vercel est restaurée sur le serveur ; ses photos sont dans la colonne « donnees ».
La commande est lancée à chaque démarrage du conteneur (demarrer.sh) : elle doit être rejouable sans risque.
"""
import io

import pytest
from django.core.management import call_command

from comptes.models import JournalAudit
from devoirs.models import Devoir, PieceJointe, Photo, Rendu
from devoirs.tests.test_fichiers import DQT, JFIF, _exif, _segment, jpeg

pytestmark = pytest.mark.django_db

JPEG_GPS = jpeg(JFIF, _segment(0xE1, _exif(orientation=6)), DQT)
PDF = b"%PDF-1.4\n" + b"0" * 100
ABIMEE = b"\xff\xd8\xff\xe0" + b"\x00" * 50  # une ancienne « photo » illisible : on ne la perd pas pour autant


@pytest.fixture
def anciennes(terminale, creer_eleve):
    """Ce qu'on trouve dans une base restaurée de Vercel : tout dans « donnees », aucun fichier."""
    prof, eleve = creer_eleve(terminale, role="prof"), creer_eleve(terminale)
    devoir = Devoir.objects.create(groupe=terminale, cree_par=prof, type="libre", titre="Ancien devoir",
                                   date_limite="2026-12-01T20:00:00Z")
    rendu = Rendu.objects.create(devoir=devoir, eleve=eleve)
    return {
        "photo": Photo.objects.create(rendu=rendu, type_mime="image/jpeg", taille=len(JPEG_GPS), donnees=JPEG_GPS),
        "abimee": Photo.objects.create(rendu=rendu, type_mime="image/jpeg", taille=len(ABIMEE), donnees=ABIMEE),
        "sujet": PieceJointe.objects.create(devoir=devoir, nom="td.pdf", type_mime="application/pdf", taille=len(PDF), donnees=PDF),
    }


def reprendre(*options):
    sortie = io.StringIO()
    call_command("sortir_fichiers_de_la_base", *options, stdout=sortie)
    return sortie.getvalue()


def test_les_fichiers_sortent_de_la_base(anciennes, _fichiers_temporaires):
    texte = reprendre()
    photo = Photo.objects.get(pk=anciennes["photo"].pk)
    assert photo.donnees is None and photo.fichier.name.startswith("copies/")
    sur_disque = (_fichiers_temporaires / photo.fichier.name).read_bytes()
    assert b"TELEPHONE-ESSAI" not in sur_disque, "les métadonnées sont retirées à la reprise aussi"
    assert photo.taille == len(sur_disque)
    sujet = PieceJointe.objects.get(pk=anciennes["sujet"].pk)
    assert sujet.donnees is None and (_fichiers_temporaires / sujet.fichier.name).read_bytes() == PDF
    assert "3 fichier(s) sorti(s) de la base" in texte


def test_une_ancienne_photo_illisible_est_gardee_telle_quelle(anciennes, _fichiers_temporaires):
    texte = reprendre()
    abimee = Photo.objects.get(pk=anciennes["abimee"].pk)
    assert abimee.donnees is None and (_fichiers_temporaires / abimee.fichier.name).read_bytes() == ABIMEE
    assert "1 gardé(s) tel(s) quel(s)" in texte


def test_rejouable_sans_rien_changer(anciennes):
    reprendre()
    noms = sorted(Photo.objects.values_list("fichier", flat=True))
    assert "rien à reprendre" in reprendre()
    assert sorted(Photo.objects.values_list("fichier", flat=True)) == noms


def test_essai_ne_change_rien(anciennes, _fichiers_temporaires):
    assert "3 fichier(s) à sortir" in reprendre("--essai")
    assert Photo.objects.filter(donnees__isnull=False).count() == 2
    assert not _fichiers_temporaires.exists() or not any(p.is_file() for p in _fichiers_temporaires.rglob("*"))


def test_sur_vercel_la_commande_ne_fait_rien(settings, anciennes):
    settings.FICHIERS_EN_BASE = True
    assert "fichiers gardés en base" in reprendre()
    assert Photo.objects.filter(donnees__isnull=False).count() == 2


def test_si_le_fichier_relu_differe_la_base_garde_l_original(monkeypatch, anciennes, _fichiers_temporaires):
    """Vérification par empreinte SHA-256 : on ne vide « donnees » qu'après avoir relu le fichier écrit."""
    from devoirs.management.commands import sortir_fichiers_de_la_base as commande

    monkeypatch.setattr(commande, "_relire", lambda nom: b"autre chose")
    texte = reprendre()
    assert Photo.objects.filter(donnees__isnull=False).count() == 2 and PieceJointe.objects.get().donnees is not None
    assert not any(p.is_file() for p in _fichiers_temporaires.rglob("*")), "les fichiers douteux sont effacés"
    assert "3 échec(s)" in texte


def test_la_reprise_est_notee_au_journal_d_audit_sans_donnee_personnelle(anciennes):
    reprendre()
    entree = JournalAudit.objects.get(action="fichiers_sortis_de_la_base")
    assert entree.details == {"sortis": 3, "gardes_tels_quels": 1, "echecs": 0, "octets": entree.details["octets"]}
    reprendre()
    assert JournalAudit.objects.filter(action="fichiers_sortis_de_la_base").count() == 1, "rien noté quand rien n'est fait"


def test_les_photos_reprises_restent_lisibles_par_l_api(anciennes, terminale):
    from rest_framework.test import APIClient

    from conftest import connecter

    reprendre()
    eleve = anciennes["photo"].rendu.eleve
    r = connecter(APIClient(), eleve).get(f"/api/photos/{anciennes['photo'].pk}/")
    assert r.status_code == 200 and b"".join(r.streaming_content).startswith(b"\xff\xd8")
