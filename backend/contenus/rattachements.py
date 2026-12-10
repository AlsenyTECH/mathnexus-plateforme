"""Lot 16 : copier les parcours rattachés d'une classe dans une autre (duplication d'une classe).

L'ordre et le mode d'ouverture sont repris ; les étapes déjà ouvertes à la main (ouverture progressive) ne le
sont pas : une nouvelle classe repart du début du cours.
"""
from .models import Rattachement


def copier_rattachements(source, cible):
    Rattachement.objects.bulk_create([
        Rattachement(groupe=cible, parcours_id=r.parcours_id, ordre=r.ordre, ouverture=r.ouverture)
        for r in Rattachement.objects.filter(groupe=source)
    ])
