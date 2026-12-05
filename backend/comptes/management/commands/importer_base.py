"""Remplacer TOUTE la base par un export d'exporter_base (lot 1f ; resservira pour un changement de serveur).

    python manage.py importer_base --remplacer < base.json

Une seule transaction : la base est vidée (flush) puis remplie ; au moindre échec, rien n'a changé. Le cache
(Redis) est vidé ensuite. Une entrée « base_remplacee_par_import » va au journal d'audit (copié avec le reste). Refuse sans --remplacer. Les fichiers du disque (volume « fichiers ») ne sont pas touchés : ils
voyagent à part (tar), puis verifier_fichiers contrôle que chaque ligne retrouve son fichier. Exception : le
contenu de l'ancienne colonne « donnees » de Vercel (champ ancien_contenu_base64 de l'export) est écrit sur le
disque pendant l'import, dans la même transaction (fichiers effacés si elle est annulée).
"""
import base64
import io
import json
import sys

from django.core.cache import cache
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from comptes.management.commands.exporter_base import CHAMP_ANCIEN
from comptes.models import JournalAudit
from devoirs.fichiers import effacer_noms, ranger_ancien_contenu
from devoirs.models import PieceJointe, Photo

MODELES_FICHIERS = {"devoirs.photo": Photo, "devoirs.piecejointe": PieceJointe}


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
        objets = json.loads(contenu)
        anciens = []   # contenus de l'ancienne colonne « donnees » (Vercel), à écrire sur le disque
        for objet in objets:
            brut = objet.get("fields", {}).pop(CHAMP_ANCIEN, None)
            if brut is not None and objet["model"] in MODELES_FICHIERS:
                anciens.append((MODELES_FICHIERS[objet["model"]], objet["pk"], base64.b64decode(brut)))
        ecrits = []
        try:
            with transaction.atomic():
                call_command("flush", interactive=False, verbosity=0)
                sys.stdin, avant = io.StringIO(json.dumps(objets)), sys.stdin   # loaddata « - » lit l'entrée standard
                try:
                    call_command("loaddata", "-", format="json", verbosity=0)
                finally:
                    sys.stdin = avant
                for modele, pk, brut in anciens:
                    ecrits.append(ranger_ancien_contenu(modele, pk, brut))
                JournalAudit.noter(None, "base_remplacee_par_import", octets=len(contenu.encode()),
                                   fichiers_ranges=len(ecrits))
        except Exception:
            effacer_noms(ecrits)   # la transaction est annulée : pas de fichier orphelin
            raise
        cache.clear()
        self.stdout.write(f"Base remplacée par l'export ; {len(ecrits)} fichier(s) de l'ancienne base rangé(s) sur le disque.")
