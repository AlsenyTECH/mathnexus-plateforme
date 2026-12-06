"""Séries d'exercices (lot 10) : le prof dépose un énoncé PDF (et son corrigé) pour un parcours de sa classe.

Les fichiers vont dans le dossier privé du lot 1c (jamais servis directement) ; le corrigé n'est servi aux élèves
qu'à partir de `corrige_publie_le` (bouton « publier » = maintenant, ou une date choisie).
"""
import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone

from devoirs.stockage import stockage_prive


def chemin_document(instance, _nom):
    return f"series/{uuid.uuid4().hex}"


class Document(models.Model):
    """Un PDF du dossier privé (énoncé ou corrigé)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    type_mime = models.CharField(max_length=40)
    taille = models.PositiveIntegerField()
    fichier = models.FileField(storage=stockage_prive, upload_to=chemin_document, max_length=200, blank=True)
    cree_le = models.DateTimeField(auto_now_add=True)


class Serie(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    groupe = models.ForeignKey("organisations.Groupe", on_delete=models.CASCADE, related_name="series")
    parcours = models.ForeignKey("contenus.Parcours", on_delete=models.CASCADE, related_name="series")
    titre = models.CharField(max_length=200)
    description = models.CharField(max_length=500, blank=True)
    enonce = models.OneToOneField(Document, on_delete=models.PROTECT, related_name="+")
    corrige = models.OneToOneField(Document, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    corrige_publie_le = models.DateTimeField(null=True, blank=True)
    cree_par = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    cree_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["cree_le"]
        verbose_name = "série d'exercices"
        verbose_name_plural = "séries d'exercices"

    def __str__(self):
        return self.titre

    @property
    def corrige_disponible(self):
        return bool(self.corrige_id and self.corrige_publie_le and self.corrige_publie_le <= timezone.now())
