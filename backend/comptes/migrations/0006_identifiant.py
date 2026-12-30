"""Lot 41b : un identifiant à la place du téléphone. Aucune ligne n'est modifiée : les comptes gardent leur numéro."""
import django.core.validators
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("auth", "0012_alter_user_first_name_max_length"),
        ("comptes", "0005_mot_de_passe_provisoire_le"),
        ("organisations", "0003_niveaux_de_classe"),
    ]

    operations = [
        migrations.AddField(
            model_name="utilisateur",
            name="identifiant",
            field=models.CharField(
                blank=True,
                help_text="Pour un élève sans téléphone, comme « awa-k7m4 ».",
                max_length=30,
                null=True,
                unique=True,
                validators=[
                    django.core.validators.RegexValidator(
                        "\\A[a-z]+-[a-z0-9]{4}\\Z",
                        "Identifiant invalide : il s'écrit comme « awa-k7m4 ».",
                    )
                ],
            ),
        ),
        migrations.AlterField(
            model_name="utilisateur",
            name="telephone",
            field=models.CharField(
                blank=True,
                max_length=20,
                null=True,
                unique=True,
                verbose_name="téléphone",
            ),
        ),
        migrations.AddConstraint(
            model_name="utilisateur",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    models.Q(
                        ("telephone__isnull", False),
                        ("identifiant__isnull", False),
                        _connector="OR",
                    ),
                    models.Q(("telephone", ""), _negated=True),
                    models.Q(("identifiant", ""), _negated=True),
                ),
                name="telephone_ou_identifiant",
                violation_error_message="Un téléphone ou un identifiant est obligatoire.",
            ),
        ),
    ]
