"""Créer et lire les rappels d'un élève depuis les autres modules (ils n'écrivent pas eux-mêmes dans la table)."""
from django.utils import timezone

from .models import Rappel


def noter_rappel(utilisateur, type_, cle, texte, lien):
    if len(texte) > 200:
        texte = texte[:199] + "…"
    return Rappel.objects.get_or_create(utilisateur=utilisateur, cle=cle, defaults={"type": type_, "texte": texte, "lien": lien})[0]


def marquer_lus(utilisateur, prefixe):
    Rappel.objects.filter(utilisateur=utilisateur, cle__startswith=prefixe, lu_le__isnull=True).update(lu_le=timezone.now())
