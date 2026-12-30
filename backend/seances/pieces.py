"""Lot 50 : les photos et les vocaux des questions. Même contrôle que les copies : le vrai type est lu dans les octets."""
from django.http import Http404, HttpResponse

from devoirs import fichiers, photos

PHOTOS_MAX = 3
VOCAL_TAILLE_MAX = 2 * 1024 * 1024
VOCAL_DUREE_MAX = 60
MARGE_S = 5   # le téléphone s'arrête à 60 s ; quelques secondes de marge pour l'arrondi


def type_audio(donnees: bytes):
    """WebM (Chrome, Firefox), Ogg ou MP4 (iPhone, Safari). Le reste est refusé."""
    if donnees.startswith(b"\x1a\x45\xdf\xa3"):
        return "audio/webm"
    if donnees.startswith(b"OggS"):
        return "audio/ogg"
    if donnees[4:8] == b"ftyp":
        return "audio/mp4"
    return None


def verifier_vocal(fichier, duree):
    """(données, type, durée) ou ValueError avec un message pour l'utilisateur."""
    if fichier.size > VOCAL_TAILLE_MAX:
        raise ValueError("Message vocal trop lourd : enregistre un message plus court.")
    try:
        duree = round(float(duree))
    except (TypeError, ValueError, OverflowError):
        raise ValueError("Durée du message vocal manquante.") from None
    if not 0 <= duree <= VOCAL_DUREE_MAX + MARGE_S:
        raise ValueError("Un message vocal dure une minute au plus.")
    donnees = fichier.read()
    mime = type_audio(donnees)
    if mime is None:
        raise ValueError("Ce fichier n'est pas un message vocal.")
    return donnees, mime, max(1, min(duree, VOCAL_DUREE_MAX))


def lire_envoi(request):
    """Les pièces d'un message, toutes contrôlées avant d'en écrire une seule : [(type, données, mime, durée)]."""
    envoyees = request.FILES.getlist("photos")
    if len(envoyees) > PHOTOS_MAX:
        raise ValueError(f"Au plus {PHOTOS_MAX} photos par message.")
    pieces = [("photo", *photos.verifier(f), None) for f in envoyees]
    vocal = request.FILES.get("vocal")
    if vocal is not None:
        pieces.append(("vocal", *verifier_vocal(vocal, request.data.get("duree"))))
    return pieces


def reponse(piece, request):
    """Le contenu d'une pièce, après vérification des droits. Safari ne lit un son que si le serveur sait envoyer un
    morceau du fichier (en-tête Range) : Django ne le fait pas, on répond donc nous-mêmes à « bytes=a-b »."""
    demande = request.headers.get("Range", "")
    plage = _plage(demande, piece.taille) if piece.type == "vocal" and piece.fichier else None
    if plage is None:
        r = fichiers.reponse(piece)
        r["Accept-Ranges"] = "bytes" if piece.type == "vocal" else "none"
        return r
    a, b = plage
    if a > b:
        r = HttpResponse(status=416)
        r["Content-Range"] = f"bytes */{piece.taille}"
        return r
    try:
        with piece.fichier.open("rb") as f:   # au plus 2 Mo
            f.seek(a)
            contenu = f.read(b - a + 1)
    except FileNotFoundError:
        raise Http404 from None
    r = HttpResponse(contenu, status=206, content_type=piece.type_mime)
    r["Content-Range"] = f"bytes {a}-{b}/{piece.taille}"
    r["Accept-Ranges"], r["Cache-Control"] = "bytes", "private, max-age=3600"
    r["X-Content-Type-Options"], r["Content-Disposition"] = "nosniff", "inline"
    return r


def _plage(demande, taille):
    """« bytes=0-1 », « bytes=10- », « bytes=-4 » → (premier, dernier octet) ; None si on doit envoyer tout le fichier."""
    if not demande.startswith("bytes=") or "," in demande:
        return None
    debut, _, fin = demande[6:].strip().partition("-")
    if not (debut or fin) or not (debut + fin).isdecimal():
        return None
    if not debut:
        return max(0, taille - int(fin)), taille - 1
    return int(debut), min(int(fin), taille - 1) if fin else taille - 1
