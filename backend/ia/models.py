"""Aide à la correction par IA — préparée, ÉTEINTE par défaut (voir ia/fournisseur.py et docs/GESTES.md).

Trois garde-fous, chacun avec son test :
- rien ne part tant que `IA_ACTIVE=1`, `IA_CLE` et `IA_MODELE` ne sont pas réglés sur le serveur ;
- rien ne part pour un élève sans accord enregistré par l'admin (AccordIA : l'accord des parents pour un mineur) ;
- l'IA propose, le prof décide : une proposition n'écrit jamais la note ni le commentaire de la copie.
"""
import uuid

from django.conf import settings
from django.db import models


class AccordIA(models.Model):
    """L'accord (des parents, pour un mineur) pour que les copies de cet élève soient lues par le fournisseur d'IA."""

    eleve = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="accord_ia")
    donne_le = models.DateTimeField(auto_now_add=True)
    note_par = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        verbose_name = "accord pour l'aide à la correction par IA"
        verbose_name_plural = "accords pour l'aide à la correction par IA"


class PropositionIA(models.Model):
    """Une proposition de correction : gardée pour que le prof la relise, et pour compter l'usage."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    rendu = models.ForeignKey("devoirs.Rendu", on_delete=models.CASCADE, related_name="propositions_ia")
    demandee_par = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    cree_le = models.DateTimeField(auto_now_add=True)
    modele = models.CharField(max_length=80)
    reussie = models.BooleanField(default=False)
    proposition = models.JSONField(default=dict, blank=True)
    jetons_entree = models.PositiveIntegerField(default=0)
    jetons_sortie = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["-cree_le"]
        verbose_name = "proposition de correction (IA)"
        verbose_name_plural = "propositions de correction (IA)"
