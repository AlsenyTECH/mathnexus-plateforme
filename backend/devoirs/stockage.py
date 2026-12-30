"""Où vivent les photos de copies et les sujets joints : un dossier privé du serveur (lot 1c).

Privé veut dire :
- aucune adresse publique : Caddy ne sert jamais ce dossier ; un fichier n'est lu que par une vue de l'API,
  après vérification des droits (``devoirs.vues``) ;
- fichiers en 600 et dossiers en 700 : seul l'utilisateur du conteneur (``mathnexus``) peut les lire ;
- noms tirés au hasard (UUID), jamais le nom envoyé par l'utilisateur.

Le dossier vient du réglage ``FICHIERS_RACINE`` (volume Docker ``fichiers`` en production). Il est relu à chaque
accès, ce qui permet aux tests de le rediriger vers un dossier temporaire.

Passer plus tard à un stockage objet (S3, B2) ne changera que ce fichier : les modèles et les vues passent par
l'API de stockage de Django (``save``, ``open``, ``delete``).
"""
import os
import uuid

from django.conf import settings
from django.core.files.storage import FileSystemStorage


class StockagePrive(FileSystemStorage):
    def __init__(self):
        super().__init__(file_permissions_mode=0o600, directory_permissions_mode=0o700)

    @property
    def base_location(self):
        return settings.FICHIERS_RACINE

    @property
    def location(self):
        return os.path.abspath(self.base_location)

    def url(self, name):
        raise NotImplementedError("Fichier privé : servi par l'API après vérification des droits, jamais par une adresse.")


_STOCKAGE = StockagePrive()


def stockage_prive():
    """Appelé par Django (``FileField(storage=stockage_prive)``) : la migration garde une référence à cette fonction."""
    return _STOCKAGE


def chemin_copie(instance, _nom_envoye):
    """``copies/<hex>`` : le nom envoyé par le téléphone est ignoré (il peut contenir le nom de l'élève)."""
    return f"copies/{uuid.uuid4().hex}"


def chemin_sujet(instance, _nom_envoye):
    return f"sujets/{uuid.uuid4().hex}"


def chemin_question(instance, _nom_envoye):
    """Lot 50 : photos et vocaux des questions d'élèves."""
    return f"questions/{uuid.uuid4().hex}"
