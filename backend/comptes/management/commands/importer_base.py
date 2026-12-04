"""Remplacer TOUTE la base par un export d'exporter_base (lot 1f : bascule de Vercel vers le serveur).

    python manage.py importer_base --remplacer < base.json

Une seule transaction : la base est vidée (flush) puis remplie ; au moindre échec, rien n'a changé. Le cache
(Redis) est vidé ensuite. Une entrée « base_remplacee_par_import » va au journal d'audit (copié avec le reste). Refuse sans --remplacer. Les fichiers du disque ne sont pas touchés (bascule.sh s'en
occupe, après une copie de sécurité) ; les fichiers encore en base sortent ensuite par sortir_fichiers_de_la_base.
"""
import io
import sys

from django.core.cache import cache
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from comptes.models import JournalAudit


class Command(BaseCommand):
    help = "Remplace toute la base par un export JSON (entrée standard ou fichier)."

    def add_arguments(self, parser):
        parser.add_argument("fichier", nargs="?", default="-", help="Export JSON ; « - » : entrée standard.")
        parser.add_argument("--remplacer", action="store_true", help="Obligatoire : la base actuelle est effacée.")

    def handle(self, *args, fichier="-", remplacer=False, **options):
        if not remplacer:
            raise CommandError("importer_base efface toute la base actuelle : relancer avec --remplacer.")
        contenu = sys.stdin.read() if fichier == "-" else open(fichier, encoding="utf-8").read()
        if not contenu.lstrip().startswith("["):
            raise CommandError("Export illisible (JSON d'exporter_base attendu) : rien n'a changé.")
        with transaction.atomic():
            call_command("flush", interactive=False, verbosity=0)
            sys.stdin, avant = io.StringIO(contenu), sys.stdin   # loaddata « - » lit l'entrée standard
            try:
                call_command("loaddata", "-", format="json", verbosity=0)
            finally:
                sys.stdin = avant
            JournalAudit.noter(None, "base_remplacee_par_import", octets=len(contenu.encode()))
        cache.clear()
        self.stdout.write("Base remplacée par l'export.")
