"""Vérifier que chaque photo de copie et chaque sujet joint retrouve son fichier sur le disque (lot 1e).

    python manage.py verifier_fichiers

Lancée par l'essai de restauration (deploiement/serveur/restaurer.sh) : la base et le volume « fichiers » sont
sauvegardés et remis séparément ; cette commande vérifie qu'ils vont bien ensemble. Lecture seule.

Échoue (code 1) si une ligne n'a pas de fichier, ou si son fichier manque ou n'a pas la taille enregistrée. Compte
sans échouer les fichiers du disque qu'aucune ligne ne cite.
N'affiche que des nombres et des identifiants internes : aucun nom de fichier envoyé, aucune donnée d'élève.
"""
import os

from django.core.management.base import BaseCommand, CommandError

from devoirs.models import PieceJointe, Photo
from devoirs.stockage import stockage_prive
from seances.models import PieceQuestion


def _fichiers_du_disque(racine):
    if not os.path.isdir(racine):
        return set()
    noms = set()
    for dossier, _, fichiers in os.walk(racine):
        for nom in fichiers:
            noms.add(os.path.relpath(os.path.join(dossier, nom), racine).replace(os.sep, "/"))
    return noms


class Command(BaseCommand):
    help = "Vérifie que chaque photo de copie et chaque sujet joint retrouve son fichier sur le disque."

    def handle(self, *args, **options):
        stockage = stockage_prive()
        sur_disque = _fichiers_du_disque(stockage.location)
        cites, verifies, problemes = set(), 0, []

        for modele in (Photo, PieceJointe, PieceQuestion):
            for id_ in modele.objects.filter(fichier="").values_list("id", flat=True):
                problemes.append(f"{modele.__name__} {id_} : aucun fichier")
            for id_, nom, taille in modele.objects.exclude(fichier="").values_list("id", "fichier", "taille"):
                cites.add(nom)
                verifies += 1
                if nom not in sur_disque:
                    problemes.append(f"{modele.__name__} {id_} : fichier manquant")
                elif stockage.size(nom) != taille:
                    problemes.append(f"{modele.__name__} {id_} : {stockage.size(nom)} octets au lieu de {taille}")

        self.stdout.write(f"{verifies} fichier(s) vérifié(s).")
        orphelins = len(sur_disque - cites)
        if orphelins:
            self.stdout.write(f"{orphelins} fichier(s) du disque cité(s) par aucune ligne (sans gravité).")
        if problemes:
            for probleme in problemes:
                self.stderr.write(probleme)
            raise CommandError(f"{len(problemes)} fichier(s) manquant(s) ou abîmé(s).")
