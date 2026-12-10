"""Lot 7 : Bunny Stream, sans bibliothèque (urllib et hashlib).

Les vidéos ne passent jamais par le serveur : le navigateur de l'admin les envoie directement à Bunny (protocole
TUS) avec une signature à durée limitée calculée ici ; la clé API reste sur le serveur. La lecture se fait dans le
lecteur de Bunny (iframe) avec un jeton signé à durée limitée, délivré après le contrôle des droits.

Désactivé tant que BUNNY_BIBLIOTHEQUE, BUNNY_CLE_API et BUNNY_CLE_JETON ne sont pas tous réglés.
"""
import hashlib
import json
import time
import urllib.request

from django.conf import settings

API = "https://video.bunnycdn.com"
ENVOI_TUS = "https://video.bunnycdn.com/tusupload"
LECTEUR = "https://iframe.mediadelivery.net/embed"
# Statuts de Bunny : 0 créée, 1 envoyée, 2 traitement, 3 encodage, 4 terminée, 5 erreur, 6 échec de l'envoi
TERMINEE, ERREURS = 4, (5, 6)


def configure():
    return bool(settings.BUNNY_BIBLIOTHEQUE and settings.BUNNY_CLE_API and settings.BUNNY_CLE_JETON)


def _appel(methode, chemin, corps=None):
    requete = urllib.request.Request(
        f"{API}/library/{settings.BUNNY_BIBLIOTHEQUE}{chemin}", method=methode,
        data=json.dumps(corps).encode() if corps is not None else None,
        headers={"AccessKey": settings.BUNNY_CLE_API, "Accept": "application/json", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(requete, timeout=20) as reponse:  # noqa: S310 (adresse fixe en https)
        contenu = reponse.read()
    return json.loads(contenu) if contenu else {}


def creer_video(titre):
    return _appel("POST", "/videos", {"title": titre})["guid"]


def etat_video(guid):
    return _appel("GET", f"/videos/{guid}")


def supprimer_video(guid):
    _appel("DELETE", f"/videos/{guid}")


def _empreinte(*morceaux):
    return hashlib.sha256("".join(str(m) for m in morceaux).encode()).hexdigest()


def autorisation_envoi(guid, duree=6 * 3600):
    expire = int(time.time()) + duree
    return {
        "endpoint": ENVOI_TUS, "bibliotheque": settings.BUNNY_BIBLIOTHEQUE, "video_id": guid, "expire": expire,
        "signature": _empreinte(settings.BUNNY_BIBLIOTHEQUE, settings.BUNNY_CLE_API, expire, guid),
    }


def url_lecture(guid):
    expire = int(time.time()) + settings.BUNNY_DUREE_JETON
    jeton = _empreinte(settings.BUNNY_CLE_JETON, guid, expire)
    return f"{LECTEUR}/{settings.BUNNY_BIBLIOTHEQUE}/{guid}?token={jeton}&expires={expire}&preload=false", expire
