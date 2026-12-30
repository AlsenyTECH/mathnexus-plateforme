"""Les exercices suivis (format 4 des paquets) : l'élève répond AVANT de voir la correction.

- Exercice : le contenu, importé avec une version de parcours. La bonne réponse, le retour de chaque choix,
  le barème et la correction ne quittent le serveur qu'après une réponse de l'élève.
- ReponseExercice : une ligne par essai, accrochée à la clé stable de l'exercice (comme la progression).
- Revision : un exercice raté revient à 1, 3, 7 puis 30 jours ; réussi quatre fois de suite, il est maîtrisé.
"""
import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


class Exercice(models.Model):
    class Type(models.TextChoices):
        CHOIX = "choix", "Choix (chaque mauvais choix a son explication)"
        NOMBRE = "nombre", "Nombre"
        REDACTION = "redaction", "Rédaction (l'élève s'évalue au barème)"
        CONSTRUCTION = "construction", "Construction de géométrie"
        PROGRAMME = "programme", "Programme Python (essayé dans le navigateur)"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    version = models.ForeignKey("contenus.VersionParcours", on_delete=models.CASCADE, related_name="exercices")
    etape = models.ForeignKey("contenus.Etape", on_delete=models.CASCADE, related_name="exercices")
    cle = models.CharField(max_length=60, help_text="Stable d'une version à l'autre")
    ordre = models.PositiveIntegerField()
    titre = models.CharField(max_length=200, blank=True)
    enonce = models.TextField("énoncé")
    niveau = models.PositiveSmallIntegerField(default=1, help_text="1 application, 2 entraînement, 3 type examen")
    savoir_faire = models.CharField(max_length=60, blank=True)
    source = models.CharField(max_length=200, blank=True, help_text="Par exemple « Bac S2 2025, problème, B.1 »")
    figure = models.CharField(max_length=60, blank=True, help_text="Clé d'un graphique ou d'une construction de l'étape")
    type = models.CharField(max_length=12, choices=Type.choices)
    reponse = models.JSONField(help_text="Bonne réponse, retours, barème : jamais envoyés avant la réponse de l'élève")
    indices = models.JSONField(default=list, blank=True)
    correction = models.TextField()

    class Meta:
        ordering = ["version", "etape__ordre", "ordre"]
        constraints = [models.UniqueConstraint(fields=["version", "cle"], name="exercice_unique_par_version")]

    def __str__(self):
        return self.titre or self.cle


class ReponseExercice(models.Model):
    class Auto(models.TextChoices):
        TOUT = "tout", "J'ai tout"
        PARTIE = "partie", "J'ai une partie"
        RIEN = "rien", "Je n'ai pas réussi"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    utilisateur = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reponses_exercices")
    groupe = models.ForeignKey("organisations.Groupe", on_delete=models.CASCADE, related_name="+")
    parcours = models.ForeignKey("contenus.Parcours", on_delete=models.CASCADE, related_name="+")
    cle_exercice = models.CharField(max_length=60)
    exercice = models.ForeignKey(Exercice, null=True, on_delete=models.SET_NULL, related_name="reponses")
    savoir_faire = models.CharField(max_length=60, blank=True)
    niveau = models.PositiveSmallIntegerField(default=1)
    donnee = models.JSONField(null=True, blank=True, help_text="Ce que l'élève a répondu (indice du choix, nombre, programme…)")
    juste = models.BooleanField(null=True, blank=True, help_text="Vide : rédaction pas encore auto-évaluée")
    auto = models.CharField(max_length=6, choices=Auto.choices, blank=True)
    indices_vus = models.PositiveSmallIntegerField(default=0)
    cree_le = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-cree_le"]
        indexes = [models.Index(fields=["utilisateur", "parcours", "cle_exercice"]),
                   models.Index(fields=["groupe", "parcours", "savoir_faire"])]
        verbose_name = "réponse à un exercice"
        verbose_name_plural = "réponses aux exercices"


class Revision(models.Model):
    """Un exercice à revoir : raté, il revient demain ; réussi, il s'éloigne (1, 3, 7, 30 jours)."""

    utilisateur = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="revisions_exercices")
    groupe = models.ForeignKey("organisations.Groupe", on_delete=models.CASCADE, related_name="+")
    parcours = models.ForeignKey("contenus.Parcours", on_delete=models.CASCADE, related_name="+")
    cle_exercice = models.CharField(max_length=60)
    ajoutee_le = models.DateTimeField(default=timezone.now)
    a_revoir_le = models.DateTimeField(default=timezone.now)
    reussites_de_suite = models.PositiveSmallIntegerField(default=0)
    maitrisee_le = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["a_revoir_le"]
        constraints = [models.UniqueConstraint(fields=["utilisateur", "parcours", "cle_exercice"], name="revision_unique_par_exercice")]
        verbose_name = "révision d'exercice"
        verbose_name_plural = "révisions d'exercices"
