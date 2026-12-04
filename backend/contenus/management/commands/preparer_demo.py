"""Prépare une classe de démonstration pour essayer les évaluations en local.

    set DJANGO_DEBUG=1
    python manage.py preparer_demo

Crée (si absents) l'organisation, l'année en cours, la classe « Démo évaluations », le parcours
d'essai au format 2 (importé, publié, rattaché) et un compte élève actif inscrit dans la classe.
Refuse de tourner hors du mode développement : ce n'est pas un outil de production.
"""
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from contenus.demo import preparer_classe_demo


class Command(BaseCommand):
    help = "Classe de démonstration avec le parcours d'essai des évaluations (développement seulement)."

    def add_arguments(self, parser):
        parser.add_argument("--telephone", default="770000001", help="Numéro de l'élève de démonstration")
        parser.add_argument("--mot-de-passe", help="Par défaut : tiré au hasard et affiché une fois")

    @transaction.atomic
    def handle(self, telephone, mot_de_passe, **_):
        if not settings.DEBUG:
            raise CommandError("preparer_demo ne tourne qu'en développement (DJANGO_DEBUG=1).")
        groupe, eleve, mdp = preparer_classe_demo(telephone, mot_de_passe)
        if mdp:
            self.stdout.write(f"Élève créé : {eleve.telephone}, mot de passe : {mdp} (affiché une seule fois)")
        else:
            self.stdout.write(f"Élève existant : {eleve.telephone} (mot de passe inchangé)")

        self.stdout.write(self.style.SUCCESS(
            f"Classe « {groupe.nom} » prête. Étape avec le QCM :\n"
            f"  http://localhost:5173/classe/{groupe.id}/demo-evaluations/module-conjugue"))
