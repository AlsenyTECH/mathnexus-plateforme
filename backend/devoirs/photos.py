"""Photos de copies et sujets : vérifiés à l'octet près, gardés petits, sans métadonnées."""
from django.conf import settings

from .metadonnees import sans_metadonnees

TAILLE_MAX = getattr(settings, "PHOTO_TAILLE_MAX", 3 * 1024 * 1024)
NOMBRE_MAX = 8
SIGNATURES = (
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
)


def type_image(donnees: bytes):
    """Le vrai type d'une image, lu dans ses premiers octets (jamais dans son nom ni son en-tête HTTP)."""
    for signature, mime in SIGNATURES:
        if donnees.startswith(signature):
            return mime
    if len(donnees) > 12 and donnees[:4] == b"RIFF" and donnees[8:12] == b"WEBP":
        return "image/webp"
    return None


def verifier(fichier):
    """Renvoie (données, type) ou lève ValueError avec un message pour l'utilisateur."""
    if fichier is None:
        raise ValueError("Aucune photo reçue.")
    if fichier.size > TAILLE_MAX:
        raise ValueError(f"Photo trop lourde (au plus {TAILLE_MAX // (1024 * 1024)} Mo).")
    donnees = fichier.read()
    mime = type_image(donnees)
    if mime is None:
        raise ValueError("Seules les photos JPEG, PNG ou WebP sont acceptées.")
    try:
        return sans_metadonnees(donnees, mime), mime
    except ValueError:
        raise ValueError("Photo illisible : reprends-la, ou envoie-la en JPEG.") from None


TAILLE_MAX_SUJET = 5 * 1024 * 1024
NOMBRE_MAX_SUJET = 6


def verifier_sujet(fichier):
    """Un sujet : photo (JPEG, PNG, WebP) ou PDF, 5 Mo au plus."""
    if fichier is None:
        raise ValueError("Aucun fichier reçu.")
    if fichier.size > TAILLE_MAX_SUJET:
        raise ValueError("Fichier trop lourd (au plus 5 Mo).")
    donnees = fichier.read()
    mime = type_image(donnees) or ("application/pdf" if donnees.startswith(b"%PDF-") else None)
    if mime is None:
        raise ValueError("Seuls les PDF et les photos JPEG, PNG ou WebP sont acceptés.")
    try:
        return sans_metadonnees(donnees, mime), mime
    except ValueError:
        raise ValueError("Fichier illisible : reprends la photo, ou envoie un PDF.") from None
