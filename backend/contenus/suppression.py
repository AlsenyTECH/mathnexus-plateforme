"""Lot 46 : supprimer un parcours et tout ce qui s'y accroche.

La base efface presque tout en cascade (versions, étapes, rattachements, progression, devoirs, copies, séries, PDF ;
les fichiers partent du disque après la validation, par les signaux existants). Deux exceptions :

- les tentatives sont protégées (PROTECT) : on ne perd pas des notes par accident. On les efface donc d'abord, exprès ;
- les vidéos restent, sans parcours : elles sont chez Bunny et peuvent resservir.
"""
from django.db import transaction

from exercices.models import ReponseExercice

from .models import Retrait


def ce_qui_sera_perdu(parcours):
    """Des nombres seulement, pour prévenir l'admin. Les essais des profs (sans trace) ne comptent pas."""
    tentatives = parcours.tentatives.filter(essai=False)
    reponses = ReponseExercice.objects.filter(parcours=parcours)
    copies = parcours.devoirs.filter(rendus__isnull=False)
    eleves = set()
    for ids in (
        parcours.progressions.values_list("utilisateur", flat=True), tentatives.values_list("utilisateur", flat=True),
        reponses.values_list("utilisateur", flat=True), copies.values_list("rendus__eleve", flat=True),
    ):
        eleves.update(ids)
    return {
        "eleves": len(eleves), "etapes": parcours.progressions.count(), "tests": tentatives.count(),
        "exercices": reponses.count(), "devoirs": parcours.devoirs.count(), "copies": copies.count(),
        "pdf": parcours.series.count() + parcours.ressources.count(),
    }


@transaction.atomic
def supprimer_parcours(parcours):
    # Retenir aussi ses classes : s'il est réimporté un jour à la main, il ne s'y remet pas tout seul.
    for groupe_id in [None, *parcours.rattachements.values_list("groupe_id", flat=True)]:
        Retrait.objects.get_or_create(slug=parcours.slug, groupe_id=groupe_id)
    parcours.tentatives.all().delete()
    parcours.delete()
