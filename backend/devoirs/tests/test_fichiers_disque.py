"""Lot 1c, étape 2 : photos et sujets sur le disque, servis seulement après vérification des droits."""
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from conftest import connecter
from devoirs.models import Devoir, PieceJointe, Photo
from devoirs.tests.test_fichiers import DQT, JFIF, _exif, _segment, jpeg

pytestmark = pytest.mark.django_db

JPEG = jpeg(JFIF, DQT)
JPEG_GPS = jpeg(JFIF, _segment(0xE1, _exif(orientation=6)), DQT)
PDF = b"%PDF-1.4\n" + b"0" * 100


@pytest.fixture
def prof(terminale, creer_eleve):
    return connecter(APIClient(), creer_eleve(terminale, role="prof"))


@pytest.fixture
def eleve_u(terminale, creer_eleve):
    return creer_eleve(terminale)


@pytest.fixture
def eleve(eleve_u):
    return connecter(APIClient(), eleve_u)


@pytest.fixture
def devoir(prof, terminale):
    r = prof.post(f"/api/groupes/{terminale.id}/devoirs/", {"type": "libre", "titre": "Exercice 4"}, format="json")
    return r.json()


def envoyer_photo(eleve, devoir, donnees=JPEG, nom="copie.jpg"):
    r = eleve.post(f"/api/devoirs/{devoir['id']}/rendu/photos/", {"photo": SimpleUploadedFile(nom, donnees)})
    assert r.status_code == 201, r.content
    return r.json()["rendu"]["photos"][-1]


def lire(reponse):
    return b"".join(reponse.streaming_content) if reponse.streaming else reponse.content


def test_la_photo_va_sur_le_disque_sans_metadonnees(eleve, devoir, _fichiers_temporaires):
    infos = envoyer_photo(eleve, devoir, JPEG_GPS, nom="Diallo_copie.jpg")
    photo = Photo.objects.get(pk=infos["id"])
    assert photo.donnees is None, "plus rien dans la base"
    assert photo.fichier.name.startswith("copies/") and "Diallo" not in photo.fichier.name
    sur_disque = (_fichiers_temporaires / photo.fichier.name).read_bytes()
    assert b"TELEPHONE-ESSAI" not in sur_disque and photo.taille == len(sur_disque)


def test_la_photo_est_servie_en_flux_avec_les_bons_en_tetes(eleve, devoir):
    infos = envoyer_photo(eleve, devoir)
    r = eleve.get(infos["url"])
    assert r.status_code == 200 and r.streaming, "FileResponse : lue par morceaux, pas chargée en mémoire"
    assert lire(r) == JPEG
    assert r["Content-Type"] == "image/jpeg" and r["X-Content-Type-Options"] == "nosniff"
    assert r["Cache-Control"] == "private, max-age=3600" and r["Content-Disposition"] == "inline"


def test_les_droits_restent_verifies_pour_un_fichier_sur_disque(prof, eleve, devoir, terminale, prepa, creer_eleve):
    url = envoyer_photo(eleve, devoir)["url"]
    assert lire(prof.get(url)) == JPEG
    for intrus in (creer_eleve(terminale), creer_eleve(prepa), creer_eleve(prepa, role="prof")):
        assert connecter(APIClient(), intrus).get(url).status_code == 404
    assert APIClient().get(url).status_code in (401, 403)


def test_le_sujet_va_dans_sujets(prof, devoir, _fichiers_temporaires):
    prof.post(f"/api/devoirs/{devoir['id']}/sujet/", {"fichier": SimpleUploadedFile("td.pdf", PDF)}, format="multipart")
    piece = PieceJointe.objects.get(devoir_id=devoir["id"])
    assert piece.donnees is None and piece.fichier.name.startswith("sujets/")
    assert lire(prof.get(f"/api/pieces/{piece.id}/")) == PDF
    assert piece.nom == "td.pdf", "le nom d'origine reste affiché au prof, mais n'est pas le nom sur le disque"


def test_retirer_une_photo_efface_le_fichier(eleve, devoir, _fichiers_temporaires, django_capture_on_commit_callbacks):
    infos = envoyer_photo(eleve, devoir)
    chemin = _fichiers_temporaires / Photo.objects.get(pk=infos["id"]).fichier.name
    with django_capture_on_commit_callbacks(execute=True):
        assert eleve.delete(infos["url"]).status_code == 204
    assert not chemin.exists()


def test_supprimer_un_devoir_efface_ses_fichiers(prof, eleve, devoir, _fichiers_temporaires, django_capture_on_commit_callbacks):
    envoyer_photo(eleve, devoir)
    prof.post(f"/api/devoirs/{devoir['id']}/sujet/", {"fichier": SimpleUploadedFile("td.pdf", PDF)}, format="multipart")
    chemins = [_fichiers_temporaires / o.fichier.name for o in (*Photo.objects.all(), *PieceJointe.objects.all())]
    assert len(chemins) == 2 and all(c.exists() for c in chemins)
    with django_capture_on_commit_callbacks(execute=True):
        Devoir.objects.get(pk=devoir["id"]).delete()
    assert not any(c.exists() for c in chemins)


def test_un_fichier_absent_du_disque_donne_404_et_non_500(eleve, devoir, _fichiers_temporaires):
    infos = envoyer_photo(eleve, devoir)
    (_fichiers_temporaires / Photo.objects.get(pk=infos["id"]).fichier.name).unlink()
    assert eleve.get(infos["url"]).status_code == 404


def test_ancienne_photo_en_base_toujours_lisible(eleve, eleve_u, devoir):
    """Double lecture : une photo d'avant le lot 1c (restaurée depuis Vercel) se lit en attendant la reprise."""
    infos = envoyer_photo(eleve, devoir)
    Photo.objects.filter(pk=infos["id"]).update(fichier="", donnees=JPEG)
    r = eleve.get(infos["url"])
    assert r.status_code == 200 and lire(r) == JPEG


def test_sans_disque_durable_les_fichiers_restent_en_base(settings, eleve, devoir, _fichiers_temporaires):
    settings.FICHIERS_EN_BASE = True  # Vercel, jusqu'à la bascule
    infos = envoyer_photo(eleve, devoir)
    photo = Photo.objects.get(pk=infos["id"])
    assert bytes(photo.donnees) == JPEG and not photo.fichier
    assert not _fichiers_temporaires.exists() or not any(_fichiers_temporaires.rglob("*.*"))
    assert lire(eleve.get(infos["url"])) == JPEG


def test_disque_presque_plein_refus_net_et_rien_d_ecrit(monkeypatch, settings, eleve, devoir):
    import shutil
    from collections import namedtuple

    Usage = namedtuple("Usage", "total used free")
    monkeypatch.setattr(shutil, "disk_usage", lambda _chemin: Usage(100, 100, 10))
    r = eleve.post(f"/api/devoirs/{devoir['id']}/rendu/photos/", {"photo": SimpleUploadedFile("c.jpg", JPEG)})
    assert r.status_code == 507 and "espace" in r.json()["detail"].lower()
    assert not Photo.objects.exists()


def test_si_la_base_refuse_le_fichier_ecrit_est_efface(monkeypatch, eleve, devoir, _fichiers_temporaires):
    from django.db import DatabaseError

    def panne(*args, **kwargs):
        raise DatabaseError("panne simulée")

    monkeypatch.setattr(Photo, "save", panne)
    with pytest.raises(DatabaseError):
        eleve.post(f"/api/devoirs/{devoir['id']}/rendu/photos/", {"photo": SimpleUploadedFile("c.jpg", JPEG)})
    assert not any(p.is_file() for p in _fichiers_temporaires.rglob("*")), "aucun fichier orphelin"
