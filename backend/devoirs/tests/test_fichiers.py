"""Lot 1c, étape 1 : le stockage privé des fichiers et le retrait des métadonnées des photos."""
import os
import stat
import struct
import zlib

import pytest
from django.core.files.base import ContentFile

from devoirs import metadonnees
from devoirs.stockage import stockage_prive


# --- Fabrication de petites images d'essai, octet par octet ------------------------------------


def _exif(orientation=6, marque=b"TELEPHONE-ESSAI\x00"):
    """Un bloc EXIF (TIFF petit-boutiste) : orientation, marque de l'appareil et position GPS."""
    # IFD0 à l'octet 8 : 3 entrées (12 octets chacune) + compte (2) + IFD suivant (4) = 42 octets → fin à 50
    debut_marque = 50
    debut_gps = debut_marque + len(marque)
    ifd0 = struct.pack("<H", 3)
    ifd0 += struct.pack("<HHI", 0x010F, 2, len(marque)) + struct.pack("<I", debut_marque)  # Make
    ifd0 += struct.pack("<HHI", 0x0112, 3, 1) + struct.pack("<HH", orientation, 0)  # Orientation
    ifd0 += struct.pack("<HHI", 0x8825, 4, 1) + struct.pack("<I", debut_gps)  # pointeur GPS
    ifd0 += struct.pack("<I", 0)
    gps = struct.pack("<H", 1) + struct.pack("<HHI", 0x0001, 2, 2) + b"N\x00\x00\x00" + struct.pack("<I", 0)
    tiff = b"II*\x00" + struct.pack("<I", 8) + ifd0 + marque + gps
    return b"Exif\x00\x00" + tiff


def _segment(marqueur, charge):
    return b"\xff" + bytes([marqueur]) + struct.pack(">H", len(charge) + 2) + charge


IMAGE_COMPRESSEE = b"\x12\x34\xff\x00\x56\xff\xd0\x78"  # données après SOS, avec octets de bourrage


def jpeg(*segments):
    """SOI, segments, SOS (en-tête court), données compressées, EOI."""
    sos = _segment(0xDA, b"\x01\x01\x00\x00\x3f\x00")
    return b"\xff\xd8" + b"".join(segments) + sos + IMAGE_COMPRESSEE + b"\xff\xd9"


JFIF = _segment(0xE0, b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00")
DQT = _segment(0xDB, b"\x00" + bytes(range(64)))


def _chunk_png(type_, donnees):
    return struct.pack(">I", len(donnees)) + type_ + donnees + struct.pack(">I", zlib.crc32(type_ + donnees))


def png(*chunks):
    ihdr = _chunk_png(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
    idat = _chunk_png(b"IDAT", zlib.compress(b"\x00\xff\x00\x00"))
    return b"\x89PNG\r\n\x1a\n" + ihdr + b"".join(chunks) + idat + _chunk_png(b"IEND", b"")


def _chunk_riff(type_, donnees):
    return type_ + struct.pack("<I", len(donnees)) + donnees + (b"\x00" if len(donnees) % 2 else b"")


def webp(*chunks, drapeaux=0x0C):
    vp8x = _chunk_riff(b"VP8X", bytes([drapeaux, 0, 0, 0]) + b"\x00\x00\x00" + b"\x00\x00\x00")
    image = _chunk_riff(b"VP8L", b"\x2f\x00\x00\x00\x00")
    corps = b"WEBP" + vp8x + image + b"".join(chunks)
    return b"RIFF" + struct.pack("<I", len(corps)) + corps


def segments_jpeg(donnees):
    """Les marqueurs présents avant SOS (pour vérifier ce qui reste)."""
    i, vus = 2, []
    while donnees[i + 1] != 0xDA:
        vus.append(donnees[i + 1])
        i += 2 + struct.unpack(">H", donnees[i + 2:i + 4])[0]
    return vus


# --- Le stockage ------------------------------------------------------------------------------


@pytest.fixture
def racine(settings, tmp_path):
    settings.FICHIERS_RACINE = str(tmp_path / "fichiers")
    return tmp_path / "fichiers"


def test_le_stockage_suit_le_reglage_et_n_a_aucune_adresse_publique(racine):
    nom = stockage_prive().save("copies/essai", ContentFile(b"abc"))
    assert (racine / nom).read_bytes() == b"abc"
    with pytest.raises(NotImplementedError):
        stockage_prive().url(nom)


def test_fichiers_lisibles_par_le_seul_proprietaire(racine):
    nom = stockage_prive().save("copies/essai", ContentFile(b"abc"))
    assert stat.S_IMODE(os.stat(racine / nom).st_mode) == 0o600
    assert stat.S_IMODE(os.stat(racine / "copies").st_mode) == 0o700


def test_un_nom_qui_sort_de_la_racine_est_refuse(racine):
    from django.core.exceptions import SuspiciousFileOperation

    with pytest.raises(SuspiciousFileOperation):
        stockage_prive().save("../evasion", ContentFile(b"x"))


# --- JPEG ---------------------------------------------------------------------------------------


def test_jpeg_gps_et_appareil_retires_orientation_gardee():
    commentaire = _segment(0xFE, b"photo prise chez moi")
    xmp = _segment(0xE1, b"http://ns.adobe.com/xap/1.0/\x00<x:xmpmeta>GPS</x:xmpmeta>")
    iptc = _segment(0xED, b"Photoshop 3.0\x00infos")
    entree = jpeg(JFIF, _segment(0xE1, _exif(orientation=6)), xmp, iptc, commentaire, DQT)
    sortie = metadonnees.sans_metadonnees(entree, "image/jpeg")
    assert b"TELEPHONE-ESSAI" not in sortie and b"xmpmeta" not in sortie
    assert b"chez moi" not in sortie and b"Photoshop" not in sortie
    assert metadonnees.orientation_jpeg(sortie) == 6, "sinon les photos de téléphone s'affichent couchées"
    assert sortie.endswith(IMAGE_COMPRESSEE + b"\xff\xd9"), "l'image elle-même n'est pas touchée"
    assert segments_jpeg(sortie) == [0xE0, 0xE1, 0xDB]


def test_jpeg_sans_orientation_ne_garde_aucun_exif():
    sortie = metadonnees.sans_metadonnees(jpeg(JFIF, _segment(0xE1, _exif(orientation=1)), DQT), "image/jpeg")
    assert segments_jpeg(sortie) == [0xE0, 0xDB]


def test_jpeg_propre_inchange():
    entree = jpeg(JFIF, _segment(0xE2, b"ICC_PROFILE\x00\x01\x01profil"), DQT)
    assert metadonnees.sans_metadonnees(entree, "image/jpeg") == entree


@pytest.mark.parametrize("abime", [
    b"\xff\xd8\xff\xe0" + b"\x00" * 200,  # longueur de segment nulle
    b"\xff\xd8" + _segment(0xE0, b"JFIF")[:5],  # coupé au milieu d'un segment
    b"\xff\xd8" + JFIF,  # jamais d'image (pas de SOS)
])
def test_jpeg_abime_refuse(abime):
    with pytest.raises(ValueError):
        metadonnees.sans_metadonnees(abime, "image/jpeg")


# --- PNG et WebP ------------------------------------------------------------------------------


def test_png_textes_et_exif_retires():
    entree = png(_chunk_png(b"tEXt", b"Author\x00Eleve"), _chunk_png(b"eXIf", _exif()[6:]),
                 _chunk_png(b"iTXt", b"XML:com.adobe.xmp\x00\x00\x00\x00\x00GPS"), _chunk_png(b"tIME", b"\x07\xea\x0c\x04\x00\x00\x00"))
    sortie = metadonnees.sans_metadonnees(entree, "image/png")
    assert sortie == png()


def test_png_abime_refuse():
    with pytest.raises(ValueError):
        metadonnees.sans_metadonnees(png()[:-5], "image/png")


def test_webp_exif_et_xmp_retires_drapeaux_et_taille_corriges():
    entree = webp(_chunk_riff(b"EXIF", _exif()[6:]), _chunk_riff(b"XMP ", b"<x:xmpmeta>GPS</x:xmpmeta>"))
    sortie = metadonnees.sans_metadonnees(entree, "image/webp")
    assert sortie == webp(drapeaux=0x00)
    assert struct.unpack("<I", sortie[4:8])[0] == len(sortie) - 8


def test_webp_abime_refuse():
    with pytest.raises(ValueError):
        metadonnees.sans_metadonnees(webp()[:-3], "image/webp")


def test_pdf_laisse_tel_quel():
    assert metadonnees.sans_metadonnees(b"%PDF-1.7\n...", "application/pdf") == b"%PDF-1.7\n..."


# --- Branché sur la vérification des envois -------------------------------------------------


def test_la_verification_rend_une_photo_nettoyee():
    from django.core.files.uploadedfile import SimpleUploadedFile

    from devoirs import photos

    entree = jpeg(JFIF, _segment(0xE1, _exif(orientation=3)), DQT)
    donnees, mime = photos.verifier(SimpleUploadedFile("copie.jpg", entree, content_type="image/png"))
    assert mime == "image/jpeg" and b"TELEPHONE-ESSAI" not in donnees
    donnees, mime = photos.verifier_sujet(SimpleUploadedFile("sujet.jpg", entree))
    assert b"TELEPHONE-ESSAI" not in donnees


def test_une_photo_abimee_est_refusee_avec_un_message_clair():
    from django.core.files.uploadedfile import SimpleUploadedFile

    from devoirs import photos

    with pytest.raises(ValueError, match="illisible"):
        photos.verifier(SimpleUploadedFile("copie.jpg", b"\xff\xd8\xff\xe0" + b"\x00" * 200))
