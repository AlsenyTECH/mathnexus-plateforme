"""Lot 15 : séance en direct et « Je ne comprends pas ».

Une séance est menée par un prof sur une étape ; les élèves la suivent par interrogation toutes les 2 à 3 s
(pas de WebSocket : Caddy, gunicorn et le proxy restent simples). Une question éclair n'a que des choix en texte ;
la bonne réponse n'est montrée qu'après que le prof l'a décidé.
"""
import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q


class Seance(models.Model):
    class Mode(models.TextChoices):
        SUIVRE = "suivre", "Les écrans suivent le prof"
        LIBRE = "libre", "Les élèves sont libres"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    groupe = models.ForeignKey("organisations.Groupe", on_delete=models.CASCADE, related_name="seances")
    parcours = models.ForeignKey("contenus.Parcours", on_delete=models.CASCADE, related_name="+")
    cle_etape = models.CharField(max_length=60)
    mode = models.CharField(max_length=8, choices=Mode.choices, default=Mode.SUIVRE)
    lancee_par = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    debut = models.DateTimeField(auto_now_add=True)
    fin = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["groupe"], condition=Q(fin__isnull=True), name="une_seance_active_par_groupe")]


class Presence(models.Model):
    seance = models.ForeignKey(Seance, on_delete=models.CASCADE, related_name="presences")
    eleve = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    cle_etape = models.CharField(max_length=60, blank=True)
    vu_le = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["seance", "eleve"], name="presence_unique")]


class QuestionEclair(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    seance = models.ForeignKey(Seance, on_delete=models.CASCADE, related_name="questions")
    enonce = models.CharField(max_length=300)
    choix = models.JSONField()
    bonne = models.PositiveSmallIntegerField(null=True, blank=True)
    ouverte = models.BooleanField(default=True)
    correction_montree = models.BooleanField(default=False)
    lancee_le = models.DateTimeField(auto_now_add=True)


class ReponseEclair(models.Model):
    question = models.ForeignKey(QuestionEclair, on_delete=models.CASCADE, related_name="reponses")
    eleve = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    choix = models.PositiveSmallIntegerField()
    repondu_le = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["question", "eleve"], name="une_reponse_eclair_par_eleve")]


class QuestionEleve(models.Model):
    """« Je ne comprends pas » sur une étape : arrive au prof de la classe (tableau de bord, Aujourd'hui, séance)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    groupe = models.ForeignKey("organisations.Groupe", on_delete=models.CASCADE, related_name="questions_eleves")
    parcours = models.ForeignKey("contenus.Parcours", on_delete=models.CASCADE, related_name="+")
    cle_etape = models.CharField(max_length=60)
    eleve = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    texte = models.CharField(max_length=500, blank=True)
    cree_le = models.DateTimeField(auto_now_add=True)
    resolue_le = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-cree_le"]
