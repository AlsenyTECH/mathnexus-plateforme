"""Donner du travail et corriger.

- Un Devoir est donné par le prof à toute une classe ou à un seul élève : une étape à faire,
  une évaluation à passer, ou un travail libre (exercices sur papier, rédaction…), avec une
  date limite. Plusieurs devoirs par jour sont possibles (évaluations quotidiennes).
- Un Rendu est la réponse d'un élève : un texte et des photos de sa copie. Le prof le corrige
  (note, commentaire, correction rédigée, photos annotées) ; l'élève voit alors sa correction.
- Une évaluation donnée en devoir se corrige toute seule (score de la tentative) ; le prof peut
  quand même ajouter un commentaire.

Les photos de copies et les sujets joints vivent sur le disque du serveur, dans un dossier privé
(lot 1c, voir stockage.py) ; ils ne sont lus que par l'API, après vérification des droits (fichiers.py).
"""
import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone

from .stockage import chemin_copie, chemin_sujet, stockage_prive


class Devoir(models.Model):
    class Type(models.TextChoices):
        ETAPE = "etape", "Étape d'un parcours"
        EVALUATION = "evaluation", "Évaluation"
        LIBRE = "libre", "Travail libre"
        SERIE = "serie", "Série d'exercices"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    groupe = models.ForeignKey("organisations.Groupe", on_delete=models.CASCADE, related_name="devoirs")
    eleve = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE, related_name="devoirs_personnels",
        help_text="Vide : toute la classe.",
    )
    type = models.CharField(max_length=12, choices=Type.choices, default=Type.LIBRE)
    titre = models.CharField(max_length=200)
    consigne = models.TextField(blank=True)
    parcours = models.ForeignKey("contenus.Parcours", null=True, blank=True, on_delete=models.CASCADE, related_name="devoirs")
    cle_etape = models.CharField(max_length=60, blank=True)
    cle_evaluation = models.CharField(max_length=60, blank=True)
    # Lot 9 : barème d'un exercice rédigé : [{"intitule", "points"}] ; la note du prof en découle.
    bareme = models.JSONField(default=list, blank=True)
    serie = models.ForeignKey("ressources.Serie", null=True, blank=True, on_delete=models.SET_NULL, related_name="devoirs")
    date_limite = models.DateTimeField(null=True, blank=True)
    note_sur = models.DecimalField(max_digits=6, decimal_places=2, default=20)
    duree_min = models.PositiveIntegerField(
        "durée (min)", null=True, blank=True,
        help_text="Évaluation chronométrée : le sujet n'apparaît qu'au clic sur « Commencer ». Vide : pas de chronomètre.",
    )
    cree_par = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    cree_le = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-cree_le"]

    def __str__(self):
        return f"{self.titre} ({self.groupe})"

    def en_retard(self, maintenant=None):
        return bool(self.date_limite and (maintenant or timezone.now()) > self.date_limite)


class Rendu(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    devoir = models.ForeignKey(Devoir, on_delete=models.CASCADE, related_name="rendus")
    eleve = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="rendus")
    texte = models.TextField(blank=True)
    commence_le = models.DateTimeField(null=True, blank=True, help_text="Devoir chronométré : début du chronomètre")
    rendu_le = models.DateTimeField(null=True, blank=True, help_text="Vide : brouillon pas encore envoyé")
    note = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    commentaire = models.TextField(blank=True)
    correction = models.TextField(blank=True)
    points_bareme = models.JSONField(default=list, blank=True, help_text="Points donnés, ligne par ligne du barème (lot 9)")
    corrige_par = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    corrige_le = models.DateTimeField(null=True, blank=True)
    modifie_le = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["devoir", "eleve"]
        constraints = [models.UniqueConstraint(fields=["devoir", "eleve"], name="un_rendu_par_eleve")]

    def __str__(self):
        return f"{self.eleve} · {self.devoir}"


# Le contenu vit dans « fichier », un dossier privé du serveur (lot 1c) ; l'ancienne colonne « donnees » (Vercel)
# a été retirée au lot 1f, après la copie de la base de Vercel et la sortie de ses fichiers vers le disque.


class Photo(models.Model):
    class Cote(models.TextChoices):
        ELEVE = "eleve", "Copie de l'élève"
        CORRECTION = "correction", "Correction du prof"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    rendu = models.ForeignKey(Rendu, on_delete=models.CASCADE, related_name="photos")
    cote = models.CharField(max_length=12, choices=Cote.choices, default=Cote.ELEVE)
    type_mime = models.CharField(max_length=20)
    taille = models.PositiveIntegerField()
    fichier = models.FileField(storage=stockage_prive, upload_to=chemin_copie, max_length=200, blank=True)
    cree_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["cree_le"]


class PieceJointe(models.Model):
    """Le sujet d'un devoir donné en photo ou en PDF (exercices photographiés, fiche de TD)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    devoir = models.ForeignKey(Devoir, on_delete=models.CASCADE, related_name="pieces")
    nom = models.CharField(max_length=120, blank=True)
    type_mime = models.CharField(max_length=40)
    taille = models.PositiveIntegerField()
    fichier = models.FileField(storage=stockage_prive, upload_to=chemin_sujet, max_length=200, blank=True)
    cree_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["cree_le"]
        verbose_name = "pièce jointe"
        verbose_name_plural = "pièces jointes"

    def __str__(self):
        return self.nom or str(self.id)
