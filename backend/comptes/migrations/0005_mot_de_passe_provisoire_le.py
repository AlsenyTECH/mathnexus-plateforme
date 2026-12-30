"""Lot 41a : la date du mot de passe provisoire, pour qu'il n'en reste pas un valable pour toujours."""
from django.db import migrations, models
from django.utils import timezone


def dater(apps, schema_editor):
    """Les comptes qui n'ont pas encore changé le leur ont 7 jours à partir de la mise en ligne (la vraie date n'a
    jamais été notée ; les fermer d'un coup bloquerait des élèves sans prévenir)."""
    apps.get_model("comptes", "Utilisateur").objects.filter(doit_changer_mot_de_passe=True).update(
        mot_de_passe_provisoire_le=timezone.now())


class Migration(migrations.Migration):
    dependencies = [("comptes", "0004_demandes_mot_de_passe")]

    operations = [
        migrations.AddField(
            model_name="utilisateur",
            name="mot_de_passe_provisoire_le",
            field=models.DateTimeField(blank=True, null=True, verbose_name="mot de passe provisoire donné le"),
        ),
        migrations.RunPython(dater, migrations.RunPython.noop),
    ]
