from django.apps import AppConfig


class RessourcesConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "ressources"
    verbose_name = "Ressources (séries d'exercices)"

    def ready(self):
        from . import signaux  # noqa: F401  (fichiers effacés avec leur ligne)
