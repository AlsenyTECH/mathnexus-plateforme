from django.db import transaction
from django.db.models.signals import post_delete
from django.dispatch import receiver

from devoirs.stockage import stockage_prive

from .models import Document, Ressource, Serie


@receiver(post_delete, sender=Document)
def _effacer_le_fichier(sender, instance, **kwargs):
    nom = instance.fichier.name
    if nom:
        transaction.on_commit(lambda: stockage_prive().delete(nom))


@receiver(post_delete, sender=Ressource)
@receiver(post_delete, sender=Serie)
def _effacer_les_documents(sender, instance, **kwargs):
    ids = [i for i in (instance.enonce_id, instance.corrige_id) if i]
    Document.objects.filter(pk__in=ids).delete()
