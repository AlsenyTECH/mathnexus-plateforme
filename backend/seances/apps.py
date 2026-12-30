from django.apps import AppConfig


class SeancesConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "seances"
    verbose_name = "Séances en direct et questions des élèves"

    def ready(self):
        from . import signaux  # noqa: F401  (fichiers effacés avec leur ligne)
