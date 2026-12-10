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


class Exercice(models.Model):
    """Lot 16 : un exercice de la banque, rangé par notion, partagé entre les profs d'une même organisation.

    Le texte est du texte libre (LaTeX entre $…$), affiché comme une consigne de devoir : jamais du HTML.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organisation = models.ForeignKey("organisations.Organisation", on_delete=models.CASCADE, related_name="exercices")
    notion = models.CharField(max_length=120)
    titre = models.CharField(max_length=200)
    difficulte = models.PositiveSmallIntegerField(default=1)
    enonce = models.TextField()
    corrige = models.TextField(blank=True)
    cree_par = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    cree_le = models.DateTimeField(auto_now_add=True)
    modifie_le = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["notion", "difficulte", "titre"]
        indexes = [models.Index(fields=["organisation", "notion"])]

    def __str__(self):
        return f"{self.notion} — {self.titre}"


class Ressource(models.Model):
    """Lot 20 : un document de la bibliothèque du prof, rangé par matière et par chapitre (parcours).

    Il apparaît chez les élèves de **toutes les classes** qui suivent ce chapitre (ou, sans chapitre, cette
    matière : sujets d'examen et de concours), sauf celles où un prof l'a masqué. Brouillon tant que `publie_le` est
    vide ; corrigé servi aux élèves à partir de `corrige_publie_le`. Les PDF sont des `Document` du dossier privé.
    """

    class Type(models.TextChoices):
        SERIE = "serie", "Série d'exercices"
        FICHE = "fiche", "Fiche de cours"
        RESSOURCE = "ressource", "Ressource"
        SUJET = "sujet", "Sujet d'examen ou de concours"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organisation = models.ForeignKey("organisations.Organisation", on_delete=models.CASCADE, related_name="ressources")
    matiere = models.ForeignKey("contenus.Matiere", on_delete=models.PROTECT, related_name="ressources")
    parcours = models.ForeignKey("contenus.Parcours", null=True, blank=True, on_delete=models.CASCADE,
                                 related_name="ressources")
    type = models.CharField(max_length=10, choices=Type.choices)
    titre = models.CharField(max_length=200)
    description = models.CharField(max_length=500, blank=True)
    examen = models.CharField(max_length=60, blank=True, help_text="Bac, Concours, Devoir commun…")
    annee = models.PositiveSmallIntegerField(null=True, blank=True)
    enonce = models.OneToOneField(Document, on_delete=models.PROTECT, related_name="+")
    corrige = models.OneToOneField(Document, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    corrige_publie_le = models.DateTimeField(null=True, blank=True)
    publie_le = models.DateTimeField(null=True, blank=True)
    masquee_pour = models.ManyToManyField("organisations.Groupe", blank=True, related_name="ressources_masquees")
    cree_par = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    cree_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["type", "-annee", "cree_le"]
        indexes = [models.Index(fields=["organisation", "matiere"])]

    def __str__(self):
        return self.titre

    @property
    def publiee(self):
        return bool(self.publie_le and self.publie_le <= timezone.now())

    @property
    def corrige_disponible(self):
        return bool(self.corrige_id and self.corrige_publie_le and self.corrige_publie_le <= timezone.now())
