"""Retirer les métadonnées des photos, sans dépendance (lot 1c).

Une photo de téléphone porte souvent la position GPS, la marque et le modèle de l'appareil, la date, parfois le
nom du propriétaire. Pour des élèves mineurs, on ne garde que l'image.

On ne décode pas l'image : on parcourt la structure du fichier (segments JPEG, blocs PNG, blocs RIFF de WebP) et on
recopie tels quels les morceaux utiles. Aucun décodeur d'image n'est donc exposé aux fichiers envoyés.

Seule exception utile : l'**orientation** EXIF d'un JPEG. Un téléphone enregistre l'image « couchée » et dit au
navigateur de la tourner ; sans elle, les copies s'afficheraient de travers. On la remet dans un bloc EXIF minimal
qui ne contient qu'elle.

Un fichier dont la structure est abîmée est refusé (``ValueError``) : on ne garde pas ce qu'on ne sait pas lire.
"""
import struct

# JPEG : APP0 (JFIF), APP2 (profil de couleurs ICC) et APP14 (Adobe, transformation des couleurs) sont gardés ;
# APP1 (EXIF, XMP), APP13 (Photoshop, IPTC), les autres APPn et les commentaires (COM) sont retirés.
_ORIENTATION = 0x0112


def sans_metadonnees(donnees: bytes, mime: str) -> bytes:
    if mime == "image/jpeg":
        return _jpeg(donnees)
    if mime == "image/png":
        return _png(donnees)
    if mime == "image/webp":
        return _webp(donnees)
    return donnees  # PDF du prof : laissé tel quel


# --- JPEG -----------------------------------------------------------------------------------------


def _segments_jpeg(d: bytes):
    """Parcourt les segments avant l'image : renvoie [(marqueur, segment complet)] et la position du SOS."""
    if not d.startswith(b"\xff\xd8"):
        raise ValueError("JPEG : début de fichier manquant")
    i, segments = 2, []
    while True:
        if i + 4 > len(d) or d[i] != 0xFF:
            raise ValueError("JPEG : structure abîmée")
        marqueur = d[i + 1]
        if marqueur == 0xFF:  # octet de remplissage
            i += 1
            continue
        if marqueur == 0xDA:  # début de l'image compressée : la suite est recopiée telle quelle
            return segments, i
        if marqueur == 0xD9:
            raise ValueError("JPEG : fin de fichier avant l'image")
        if marqueur == 0x01 or 0xD0 <= marqueur <= 0xD7:  # marqueurs sans longueur
            segments.append((marqueur, d[i:i + 2]))
            i += 2
            continue
        longueur = struct.unpack(">H", d[i + 2:i + 4])[0]
        if longueur < 2 or i + 2 + longueur > len(d):
            raise ValueError("JPEG : segment coupé")
        segments.append((marqueur, d[i:i + 2 + longueur]))
        i += 2 + longueur


def _a_garder(marqueur: int, segment: bytes) -> bool:
    charge = segment[4:]
    if marqueur == 0xE0:
        return charge.startswith((b"JFIF\x00", b"JFXX\x00"))
    if marqueur == 0xE2:
        return charge.startswith(b"ICC_PROFILE\x00")
    if marqueur == 0xEE:
        return charge.startswith(b"Adobe")
    return not (0xE0 <= marqueur <= 0xEF or marqueur == 0xFE)


def _orientation_tiff(tiff: bytes):
    """L'orientation (1 à 8) lue dans l'IFD0 d'un bloc TIFF, ou None si absente ou illisible."""
    try:
        boutisme = {b"II": "<", b"MM": ">"}[tiff[:2]]
        (debut,) = struct.unpack(boutisme + "I", tiff[4:8])
        (nombre,) = struct.unpack(boutisme + "H", tiff[debut:debut + 2])
        for k in range(nombre):
            entree = tiff[debut + 2 + 12 * k: debut + 14 + 12 * k]
            etiquette, type_ = struct.unpack(boutisme + "HH", entree[:4])
            if etiquette == _ORIENTATION and type_ == 3:
                (valeur,) = struct.unpack(boutisme + "H", entree[8:10])
                return valeur if 1 <= valeur <= 8 else None
    except (KeyError, struct.error):
        return None
    return None


def _exif_minimal(orientation: int) -> bytes:
    tiff = (b"II*\x00" + struct.pack("<I", 8) + struct.pack("<H", 1)
            + struct.pack("<HHI", _ORIENTATION, 3, 1) + struct.pack("<HH", orientation, 0) + struct.pack("<I", 0))
    charge = b"Exif\x00\x00" + tiff
    return b"\xff\xe1" + struct.pack(">H", len(charge) + 2) + charge


def orientation_jpeg(d: bytes):
    segments, _ = _segments_jpeg(d)
    for marqueur, segment in segments:
        if marqueur == 0xE1 and segment[4:10] == b"Exif\x00\x00":
            return _orientation_tiff(segment[10:])
    return None


def _jpeg(d: bytes) -> bytes:
    segments, debut_image = _segments_jpeg(d)
    if len(d) - debut_image < 4:
        raise ValueError("JPEG : image vide")
    orientation = orientation_jpeg(d)
    gardes = [s for m, s in segments if _a_garder(m, s)]
    if orientation and orientation != 1:
        position = 1 if gardes and gardes[0][:2] == b"\xff\xe0" else 0  # juste après JFIF, sinon en tête
        gardes.insert(position, _exif_minimal(orientation))
    return b"\xff\xd8" + b"".join(gardes) + d[debut_image:]


# --- PNG ------------------------------------------------------------------------------------------

_PNG_A_RETIRER = {b"tEXt", b"zTXt", b"iTXt", b"eXIf", b"tIME"}


def _png(d: bytes) -> bytes:
    signature = b"\x89PNG\r\n\x1a\n"
    if not d.startswith(signature):
        raise ValueError("PNG : signature manquante")
    i, sortie = len(signature), [signature]
    while True:
        if i + 12 > len(d):
            raise ValueError("PNG : bloc coupé")
        (longueur,) = struct.unpack(">I", d[i:i + 4])
        type_ = d[i + 4:i + 8]
        fin = i + 12 + longueur
        if fin > len(d):
            raise ValueError("PNG : bloc coupé")
        if type_ not in _PNG_A_RETIRER:
            sortie.append(d[i:fin])
        i = fin
        if type_ == b"IEND":  # ce qui suit la fin de l'image est jeté
            return b"".join(sortie)


# --- WebP -----------------------------------------------------------------------------------------


def _webp(d: bytes) -> bytes:
    if len(d) < 12 or d[:4] != b"RIFF" or d[8:12] != b"WEBP":
        raise ValueError("WebP : en-tête manquant")
    (taille,) = struct.unpack("<I", d[4:8])
    if taille + 8 > len(d) or taille < 4:
        raise ValueError("WebP : fichier coupé")
    i, fin, blocs = 12, 8 + taille, []
    while i < fin:
        if i + 8 > fin:
            raise ValueError("WebP : bloc coupé")
        type_, (longueur,) = d[i:i + 4], struct.unpack("<I", d[i + 4:i + 8])
        suivant = i + 8 + longueur + (longueur % 2)
        if suivant > fin:
            raise ValueError("WebP : bloc coupé")
        bloc = d[i:suivant]
        if type_ == b"VP8X" and longueur >= 1:  # drapeaux : 0x08 = EXIF présent, 0x04 = XMP présent
            bloc = bloc[:8] + bytes([bloc[8] & ~0x0C & 0xFF]) + bloc[9:]
        if type_ not in (b"EXIF", b"XMP "):
            blocs.append(bloc)
        i = suivant
    corps = b"WEBP" + b"".join(blocs)
    return b"RIFF" + struct.pack("<I", len(corps)) + corps
