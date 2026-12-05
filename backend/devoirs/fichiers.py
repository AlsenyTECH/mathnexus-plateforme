"""Écrire, servir et effacer les fichiers des devoirs (photos de copies, sujets joints) — lot 1c.

Les vues ne touchent jamais au disque elles-mêmes : elles vérifient les droits, puis appellent ces fonctions.

- ``creer`` : écrit le fichier, puis la ligne en base ; si la base refuse, le fichier est effacé (pas d'orphelin).
- ``reponse`` : renvoie le contenu, lu sur le disque par morceaux (``FileResponse``).
- la suppression d'une ligne efface son fichier, une fois la transaction validée (signal en bas de ce fichier).
- ``ranger_ancien_contenu`` : écrit sur le disque le contenu d'une ligne venue d'une ancienne base (colonne
  « donnees » de Vercel, copiée au lot 1f par importer_base) et y fait pointer la ligne.
"""
import hashlib
import logging
import os
import shutil

from django.conf import settings
from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models.signals import post_delete
from django.dispatch import receiver
from django.http import FileResponse, Http404
from rest_framework.exceptions import APIException

from .metadonnees import sans_metadonnees
from .models import PieceJointe, Photo
from .stockage import stockage_prive

journal = logging.getLogger(__name__)

# En dessous de cette place libre, on refuse les envois plutôt que de remplir le disque (la base y vit aussi).
ESPACE_MINIMUM = 1024 * 1024 * 1024


class DisquePlein(APIException):
    """DRF la transforme en réponse 507 (« espace insuffisant ») avec ce message."""

    status_code = 507
    default_detail = "Espace disque du serveur presque plein : préviens l'administrateur."


def place_libre() -> int:
    stockage = stockage_prive()
    dossier = stockage.location
    while dossier and not os.path.isdir(dossier):  # le dossier n'existe pas encore : son parent
        dossier = os.path.dirname(dossier)
    return shutil.disk_usage(dossier or "/").free


def creer(modele, donnees: bytes, **champs):
    """Crée une Photo ou une PieceJointe avec son contenu ; lève DisquePlein si le serveur manque de place."""
    objet = modele(taille=len(donnees), **champs)
    if place_libre() - len(donnees) < getattr(settings, "FICHIERS_ESPACE_MINIMUM", ESPACE_MINIMUM):
        journal.error("Disque presque plein : envoi de fichier refusé")
        raise DisquePlein()
    objet.fichier.save("envoi", ContentFile(donnees), save=False)  # le nom réel vient de upload_to (UUID)
    try:
        objet.save()
    except Exception:
        objet.fichier.delete(save=False)
        raise
    return objet


def ranger_ancien_contenu(modele, pk, brut: bytes) -> str:
    """Contenu d'une ligne venue de l'ancienne base (Vercel) → fichier du dossier privé ; renvoie son nom.

    Métadonnées retirées des photos (une photo illisible est gardée telle quelle plutôt que perdue) ; fichier relu
    et comparé (SHA-256) avant de faire pointer la ligne. Appelée DANS la transaction de l'import : si elle
    échoue, l'appelant efface les fichiers déjà écrits (effacer_noms) et la transaction annule tout.
    """
    objet = modele.objects.get(pk=pk)
    try:
        donnees = sans_metadonnees(brut, objet.type_mime) if modele is Photo else brut
    except ValueError:
        donnees = brut
    if place_libre() - len(donnees) < getattr(settings, "FICHIERS_ESPACE_MINIMUM", ESPACE_MINIMUM):
        raise DisquePlein()
    nom = stockage_prive().save(objet.fichier.field.generate_filename(objet, "reprise"), ContentFile(donnees))
    with stockage_prive().open(nom, "rb") as f:
        relu = f.read()
    if hashlib.sha256(relu).digest() != hashlib.sha256(donnees).digest():
        stockage_prive().delete(nom)
        raise OSError(f"{modele.__name__} {pk} : le fichier relu ne correspond pas à ce qui a été écrit")
    modele.objects.filter(pk=pk).update(fichier=nom, taille=len(donnees))
    return nom


def effacer_noms(noms):
    for nom in noms:
        stockage_prive().delete(nom)


def reponse(objet):
    """Le contenu d'une Photo ou d'une PieceJointe, à n'appeler qu'après vérification des droits."""
    if not objet.fichier:
        raise Http404
    try:
        flux = objet.fichier.open("rb")
    except FileNotFoundError:
        journal.error("Fichier absent du disque : %s %s", type(objet).__name__, objet.pk)
        raise Http404 from None
    r = FileResponse(flux, content_type=objet.type_mime)
    r["Cache-Control"] = "private, max-age=3600"  # jamais dans un cache partagé
    r["X-Content-Type-Options"] = "nosniff"  # le navigateur ne devine pas un autre type
    r["Content-Disposition"] = "inline"  # sans nom de fichier
    return r


@receiver(post_delete, sender=Photo)
@receiver(post_delete, sender=PieceJointe)
def _effacer_le_fichier(sender, instance, **kwargs):
    """Aussi appelé pour les suppressions en cascade (un devoir, un rendu, un compte supprimé).

    On attend la validation de la transaction : si elle est annulée, la ligne revient et son fichier doit être là.
    """
    nom = instance.fichier.name
    if nom:
        transaction.on_commit(lambda: stockage_prive().delete(nom))
