from django.apps import AppConfig


class DevoirsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "devoirs"
    verbose_name = "Devoirs et corrections"

    def ready(self):
        from . import fichiers  # noqa: F401  (enregistre l'effacement des fichiers à la suppression)
