from django.apps import AppConfig


class IaConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "ia"
    verbose_name = "Aide à la correction par IA (éteinte par défaut)"
