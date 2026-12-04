"""Bilan d'une base (lot 1f, bascule) : nombre de lignes par modèle et verdict « données réelles ».

    python manage.py bilan_base             tableau lisible + verdict
    python manage.py bilan_base --comptes   une ligne « app.modele|nombre » par modèle (comparaison de deux bases)

Lecture seule. Lancée par deploiement/serveur/bascule.sh contre la base de Vercel (Neon), puis contre la base du
serveur après la copie : les deux listes doivent être identiques. Rien que des nombres (voir comptes/bilan.py).
"""
from django.core.management.base import BaseCommand

from comptes.bilan import compter, donnees_reelles


class Command(BaseCommand):
    help = "Nombre de lignes par modèle et verdict « données réelles » (lecture seule)."

    def add_arguments(self, parser):
        parser.add_argument("--comptes", action="store_true", help="Sortie brute « app.modele|nombre ».")

    def handle(self, *args, comptes=False, **options):
        nombres = compter()
        if comptes:
            for label, n in nombres.items():
                self.stdout.write(f"{label}|{n}")
            return
        for label, n in nombres.items():
            self.stdout.write(f"  {label:<32} {n:>7}")
        raisons = donnees_reelles()
        if raisons:
            self.stdout.write("Données réelles : oui (" + " ; ".join(raisons) + ")")
        else:
            self.stdout.write("Données réelles : non (installation seule : admin, classes du pilote, parcours préchargés)")
