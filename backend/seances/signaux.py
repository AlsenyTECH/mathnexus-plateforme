"""Lot 50 : une photo ou un vocal supprimé (seul, ou avec sa question, sa classe, son compte) emporte son fichier."""
from django.db import transaction
from django.db.models.signals import post_delete
from django.dispatch import receiver

from devoirs.stockage import stockage_prive

from .models import PieceQuestion


@receiver(post_delete, sender=PieceQuestion)
def _effacer_le_fichier(sender, instance, **kwargs):
    nom = instance.fichier.name
    if nom:
        transaction.on_commit(lambda: stockage_prive().delete(nom))
