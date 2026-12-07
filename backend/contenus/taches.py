"""Lot 7 : suivre l'encodage des vidéos chez Bunny (Celery).

`suivre_encodage` est lancée dès que le navigateur a fini l'envoi, puis se relance toutes les minutes (2 h au
plus) ; `verifier_videos` (toutes les 15 minutes, Celery Beat) rattrape celles qu'un redémarrage aurait oubliées.
"""
from datetime import timedelta

from celery import shared_task
from django.utils import timezone

from systeme.taches import journalisee

from . import bunny
from .models import Video

ESSAIS_MAX = 120


def _mettre_a_jour(video):
    etat = bunny.etat_video(video.bunny_id)
    statut = etat.get("status")
    if statut == bunny.TERMINEE:
        video.statut, video.duree_s, video.prete_le = Video.Statut.PRETE, etat.get("length") or None, timezone.now()
    elif statut in bunny.ERREURS:
        video.statut = Video.Statut.ECHEC
    else:
        return False
    video.save(update_fields=["statut", "duree_s", "prete_le"])
    return True


@shared_task
def suivre_encodage(video_id, essai=0):
    video = Video.objects.filter(pk=video_id, statut=Video.Statut.ENCODAGE).first()
    if not video or not bunny.configure():
        return
    if not _mettre_a_jour(video) and essai < ESSAIS_MAX:
        suivre_encodage.apply_async((video_id, essai + 1), countdown=60)


@shared_task
@journalisee
def verifier_videos():
    if not bunny.configure():
        return "Bunny n'est pas configuré"
    finies = 0
    for video in Video.objects.filter(statut=Video.Statut.ENCODAGE, cree_le__gte=timezone.now() - timedelta(days=2)):
        finies += _mettre_a_jour(video)
    return f"{finies} vidéo(s) prête(s) ou en échec"
