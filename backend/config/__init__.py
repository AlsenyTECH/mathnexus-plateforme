# Celery est chargé avec Django : les tâches (@shared_task) trouvent leur application (lot 6).
from .celery import app as celery_app

__all__ = ("celery_app",)
