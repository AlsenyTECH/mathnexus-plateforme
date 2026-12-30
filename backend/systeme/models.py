"""Module systeme (lot 6) : journal des tâches planifiées et rappels dans l'application."""
import uuid

from django.conf import settings
from django.db import models


class JournalTache(models.Model):
    """Chaque passage d'une tâche planifiée : quand, combien de temps, ce qu'elle a fait (ou son erreur)."""

    nom = models.CharField(max_length=60)
    debut = models.DateTimeField(auto_now_add=True)
    fin = models.DateTimeField(null=True, blank=True)
    statut = models.CharField(max_length=10, default="en_cours")  # en_cours, ok, erreur
    resume = models.CharField(max_length=300, blank=True)

    class Meta:
        ordering = ["-debut"]
        verbose_name = "passage d'une tâche"


class Rappel(models.Model):
    """Un rappel pour un élève (devoir à rendre, révisions du jour), affiché dans l'application."""

    class Type(models.TextChoices):
        DEVOIR = "devoir", "Devoir à rendre"
        REVISION = "revision", "Révisions du jour"
        QUESTION = "question", "Réponse à une question"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    utilisateur = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="rappels")
    type = models.CharField(max_length=10, choices=Type.choices)
    cle = models.CharField(max_length=120, help_text="Évite les doublons : un rappel par objet et par jour")
    texte = models.CharField(max_length=200)
    lien = models.CharField(max_length=200)
    cree_le = models.DateTimeField(auto_now_add=True)
    lu_le = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-cree_le"]
        constraints = [models.UniqueConstraint(fields=["utilisateur", "cle"], name="rappel_unique")]
