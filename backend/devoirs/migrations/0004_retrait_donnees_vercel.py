"""Lot 1f : retrait de la colonne « donnees » (photos et sujets gardés en base sur Vercel).

Garde-fou : si une ligne a encore son contenu en base et pas de fichier sur le disque, la migration s'arrête AVANT de
supprimer quoi que ce soit (rien n'est perdu). Le déploiement échoue alors et revient seul à la version d'avant, qui
sait encore sortir ces fichiers vers le disque (sortir_fichiers_de_la_base, lancée à chaque démarrage).
"""
from django.db import migrations


def verifier_rien_en_base(apps, schema_editor):
    restants = sum(
        apps.get_model("devoirs", nom).objects.filter(donnees__isnull=False).count() for nom in ("Photo", "PieceJointe")
    )
    if restants:
        raise RuntimeError(
            f"{restants} photo(s) ou sujet(s) encore dans la colonne « donnees » : colonne gardée. Revenir à la version "
            "précédente, lancer « python manage.py sortir_fichiers_de_la_base » jusqu'à « rien à reprendre », puis "
            "redéployer."
        )


class Migration(migrations.Migration):
    dependencies = [
        ("devoirs", "0003_fichiers_sur_disque"),
    ]

    operations = [
        migrations.RunPython(verifier_rien_en_base, migrations.RunPython.noop),
        migrations.RemoveField(model_name="photo", name="donnees"),
        migrations.RemoveField(model_name="piecejointe", name="donnees"),
    ]
