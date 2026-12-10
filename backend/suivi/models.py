"""Données propres au suivi (lot 16). Le reste du suivi se calcule à la demande."""
from django.conf import settings
from django.db import models


class Objectif(models.Model):
    """Lot 16 : l'objectif que l'élève se fixe pour la semaine (nombre d'étapes à valider), dans une classe."""

    eleve = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="objectifs")
    groupe = models.ForeignKey("organisations.Groupe", on_delete=models.CASCADE, related_name="objectifs")
    semaine = models.DateField(help_text="Le lundi de la semaine")
    etapes = models.PositiveSmallIntegerField()
    modifie_le = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["eleve", "groupe", "semaine"], name="un_objectif_par_semaine")]
