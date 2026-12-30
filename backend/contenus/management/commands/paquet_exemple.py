from pathlib import Path

from django.core.management.base import BaseCommand

from contenus.exemple import paquet_exemple, paquet_exemple4, paquet_exemple5


class Command(BaseCommand):
    help = "Écrit le paquet d'essai au format 2 (QCM de sortie et évaluation chronométrée)."

    def add_arguments(self, parser):
        parser.add_argument("sortie", nargs="?", default="exemple-format2.zip")
        parser.add_argument("--format4", action="store_true",
                            help="Le parcours d'essai du format 4 : exercices suivis, graphique, construction, rattrapage.")
        parser.add_argument("--format5", action="store_true", help="Le parcours d'essai de l'atelier Python (format 5).")

    def handle(self, sortie, format4=False, format5=False, **_):
        donnees = paquet_exemple5() if format5 else paquet_exemple4() if format4 else paquet_exemple()
        Path(sortie).write_bytes(donnees)
        self.stdout.write(self.style.SUCCESS(f"{sortie} : {len(donnees)} octets"))
