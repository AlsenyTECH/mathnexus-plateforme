"""Lot 51 : la réponse du hibou se prépare dans le worker. La requête de l'élève revient tout de suite, et sa page
redemande l'état toutes les deux secondes. Sans Redis (en local, dans les tests), Celery l'exécute immédiatement."""
from celery import shared_task

from . import hibou


@shared_task
def repondre_hibou(question_id, appel_id):
    return hibou.repondre(question_id, appel_id)
