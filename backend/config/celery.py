"""Celery (lot 6) : la file de tâches de la plateforme.

Comment ça marche, en trois pièces :
- **Redis** sert de « boîte aux lettres » (le broker) : on y dépose un message « fais telle tâche » ;
- le **worker** (conteneur `worker`) lit la boîte et exécute les tâches, à côté de l'API (une requête n'attend jamais) ;
- **Celery Beat** (conteneur `beat`) est un réveil : à heure fixe, il dépose les tâches planifiées dans la boîte.
Les tâches vivent dans `systeme/taches.py`. Dans les tests, elles s'exécutent tout de suite, sans Redis.
"""
import os

from celery import Celery
from celery.schedules import crontab

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

app = Celery("mathnexus")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks(["systeme", "contenus", "ia"], related_name="taches")

app.conf.beat_schedule = {
    # La nuit, avant la sauvegarde de 03 h 35 : carnets d'erreurs à jour pour la séance du jour.
    "preparer-la-nuit": {"task": "systeme.taches.preparer_nuit", "schedule": crontab(hour=2, minute=10)},
    # Le matin, avant l'école : devoirs à rendre dans les 24 h, révisions du jour.
    "rappels-du-matin": {"task": "systeme.taches.creer_rappels", "schedule": crontab(hour=6, minute=30)},
    # Le ménage : essais des profs, rappels lus anciens, présences des séances finies.
    "menage": {"task": "systeme.taches.menage", "schedule": crontab(hour=2, minute=40)},
    # Lot 7 : encodage des vidéos Bunny (ne fait rien tant que Bunny n'est pas configuré)
    "videos": {"task": "contenus.taches.verifier_videos", "schedule": crontab(minute="*/15")},
}
