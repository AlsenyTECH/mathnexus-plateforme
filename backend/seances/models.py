"""Lot 15 : séance en direct et « Je ne comprends pas ».

Une séance est menée par un prof sur une étape ; les élèves la suivent par interrogation toutes les 2 à 3 s
(pas de WebSocket : Caddy, gunicorn et le proxy restent simples). Une question éclair n'a que des choix en texte ;
la bonne réponse n'est montrée qu'après que le prof l'a décidé.
"""
import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from devoirs.stockage import chemin_question, stockage_prive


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
    """La question d'un élève sur une leçon, et le fil de la conversation qui suit (lot 50 ; « Je ne comprends pas » au lot 15).

    Elle garde son contexte : la partie ou l'exercice visé, son titre et le passage du cours. Le passage est découpé par
    le serveur (reperes.py) puis copié ici : la question reste lisible même si une nouvelle version change la leçon.
    """

    class Cible(models.TextChoices):
        LECON = "lecon", "Toute la leçon"
        SECTION = "section", "Une partie de la leçon"
        EXERCICE = "exercice", "Un exercice"

    class Hibou(models.TextChoices):
        REFLECHIT = "reflechit", "Prépare sa réponse"
        ERREUR = "erreur", "N'a pas pu répondre"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    groupe = models.ForeignKey("organisations.Groupe", on_delete=models.CASCADE, related_name="questions_eleves")
    parcours = models.ForeignKey("contenus.Parcours", on_delete=models.CASCADE, related_name="+")
    cle_etape = models.CharField(max_length=60)
    eleve = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    texte = models.CharField(max_length=2000, blank=True, help_text="La question de départ (aussi le premier message)")
    cible = models.CharField(max_length=10, choices=Cible.choices, default=Cible.LECON)
    cible_cle = models.CharField(max_length=60, blank=True, help_text="Clé de l'exercice suivi, s'il y en a une")
    cible_titre = models.CharField(max_length=200, blank=True)
    extrait = models.TextField(blank=True, help_text="Le passage visé, tel que l'élève le lisait (HTML du paquet)")
    cree_le = models.DateTimeField(auto_now_add=True)
    active_le = models.DateTimeField(default=timezone.now, help_text="Dernier message")
    # Qui doit agir ? `pour_prof` : elle a été adressée au prof au moins une fois ; `attend_prof` : il doit répondre.
    pour_prof = models.BooleanField(default=True)
    attend_prof = models.BooleanField(default=True)
    comprise_le = models.DateTimeField(null=True, blank=True, help_text="L'élève a dit « J'ai compris »")
    resolue_le = models.DateTimeField(null=True, blank=True, help_text="Close (par le prof ou par l'élève)")
    # Lot 51 : la réponse de l'IA se prépare hors de la requête (Celery).
    hibou_etat = models.CharField(max_length=10, choices=Hibou.choices, blank=True)
    hibou_depuis = models.DateTimeField(null=True, blank=True)
    conseille_prof = models.BooleanField(default=False, help_text="Le hibou conseille de demander au prof")

    class Meta:
        ordering = ["-active_le"]
        indexes = [models.Index(fields=["eleve", "groupe", "-active_le"], name="question_eleve_idx"),
                   models.Index(fields=["groupe", "attend_prof"], name="question_attente_idx")]


class MessageQuestion(models.Model):
    class Auteur(models.TextChoices):
        ELEVE = "eleve", "Élève"
        PROF = "prof", "Prof"
        HIBOU = "hibou", "Hibou (IA)"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    question = models.ForeignKey(QuestionEleve, on_delete=models.CASCADE, related_name="messages")
    auteur = models.CharField(max_length=6, choices=Auteur.choices)
    par = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    texte = models.TextField(blank=True)
    cree_le = models.DateTimeField(default=timezone.now)
    lu_le = models.DateTimeField(null=True, blank=True, help_text="Réponse lue par l'élève")
    fausse = models.BooleanField(default=False, help_text="Réponse du hibou que le prof a signalée comme fausse")

    class Meta:
        ordering = ["cree_le"]


class PieceQuestion(models.Model):
    """Une photo ou un vocal d'un message ; le fichier vit dans le dossier privé (devoirs/stockage.py)."""

    class Type(models.TextChoices):
        PHOTO = "photo", "Photo"
        VOCAL = "vocal", "Message vocal"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    message = models.ForeignKey(MessageQuestion, on_delete=models.CASCADE, related_name="pieces")
    type = models.CharField(max_length=5, choices=Type.choices)
    type_mime = models.CharField(max_length=20)
    taille = models.PositiveIntegerField()
    duree_s = models.PositiveSmallIntegerField(null=True, blank=True)
    fichier = models.FileField(storage=stockage_prive, upload_to=chemin_question, max_length=200, blank=True)
    cree_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["cree_le"]
