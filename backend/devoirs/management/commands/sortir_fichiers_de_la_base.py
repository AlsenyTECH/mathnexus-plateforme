"""Sortir de la base les photos de copies et les sujets joints, vers le dossier privé du serveur (lot 1c).

    python manage.py sortir_fichiers_de_la_base           # reprend tout ce qui reste en base
    python manage.py sortir_fichiers_de_la_base --essai   # compte seulement, ne change rien

Lancée à chaque démarrage du conteneur (demarrer.sh) : quand il n'y a rien à faire, elle le dit et s'arrête.
Le cas réel est le lot 1f : la base de Vercel, restaurée sur le serveur, a toutes ses photos dans « donnees ».

Pour chaque fichier, dans cet ordre (jamais de perte) :
1. les métadonnées des photos sont retirées (une ancienne photo illisible est gardée telle quelle) ;
2. le fichier est écrit sur le disque, puis **relu** : son empreinte SHA-256 doit être celle des octets écrits ;
3. seulement alors, dans une transaction, la ligne pointe vers le fichier et « donnees » est vidé.
Si une étape échoue, le fichier écrit est effacé et la ligne garde ses octets (la double lecture les sert toujours).
La commande ne fait jamais échouer le démarrage : elle compte les échecs et les signale.
"""
import hashlib
import logging

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from django.db import transaction

from comptes.models import JournalAudit
from devoirs.fichiers import ESPACE_MINIMUM, place_libre
from devoirs.metadonnees import sans_metadonnees
from devoirs.models import PieceJointe, Photo
from devoirs.stockage import stockage_prive

journal = logging.getLogger(__name__)


def _relire(nom: str) -> bytes:
    with stockage_prive().open(nom, "rb") as f:
        return f.read()


def _a_reprendre(modele):
    return modele.objects.filter(donnees__isnull=False, fichier="")


class Command(BaseCommand):
    help = "Sort de la base les photos de copies et les sujets joints, vers le dossier privé du serveur."

    def add_arguments(self, parser):
        parser.add_argument("--essai", action="store_true", help="Compter seulement, sans rien changer.")

    def handle(self, *args, essai=False, **options):
        if settings.FICHIERS_EN_BASE:
            self.stdout.write("Hébergement sans disque durable (FICHIERS_EN_BASE) : fichiers gardés en base.")
            return
        total = sum(_a_reprendre(m).count() for m in (Photo, PieceJointe))
        if total == 0:
            self.stdout.write("Fichiers : rien à reprendre, tout est déjà sur le disque.")
            return
        if essai:
            self.stdout.write(f"Essai : {total} fichier(s) à sortir de la base (rien n'a été changé).")
            return

        compte = {"sortis": 0, "gardes_tels_quels": 0, "echecs": 0, "octets": 0}
        for modele in (Photo, PieceJointe):
            # Une ligne à la fois : on ne charge jamais tous les fichiers en mémoire.
            for pk in list(_a_reprendre(modele).values_list("pk", flat=True)):
                self._reprendre(modele, pk, compte)

        self.stdout.write(
            f"Fichiers : {compte['sortis']} fichier(s) sorti(s) de la base ({compte['octets'] / 1e6:.1f} Mo), "
            f"dont {compte['gardes_tels_quels']} gardé(s) tel(s) quel(s) (illisibles) ; {compte['echecs']} échec(s)."
        )
        if compte["echecs"]:
            self.stderr.write("Des fichiers sont restés en base (toujours lisibles) : voir le journal, puis relancer.")
        if compte["sortis"]:
            JournalAudit.noter(None, "fichiers_sortis_de_la_base", **compte)

    def _reprendre(self, modele, pk, compte):
        objet = modele.objects.get(pk=pk)
        brut, tel_quel = bytes(objet.donnees), False
        try:
            donnees = sans_metadonnees(brut, objet.type_mime)
        except ValueError:
            donnees, tel_quel = brut, True  # ancienne photo illisible : on la garde plutôt que de la perdre
        if place_libre() - len(donnees) < getattr(settings, "FICHIERS_ESPACE_MINIMUM", ESPACE_MINIMUM):
            journal.error("Reprise : disque presque plein, %s %s laissé en base", modele.__name__, pk)
            compte["echecs"] += 1
            return

        nom = objet.fichier.field.generate_filename(objet, "reprise")
        nom = stockage_prive().save(nom, ContentFile(donnees))
        try:
            if hashlib.sha256(_relire(nom)).digest() != hashlib.sha256(donnees).digest():
                raise OSError("le fichier relu ne correspond pas à ce qui a été écrit")
            with transaction.atomic():
                lignes = modele.objects.filter(pk=pk, donnees__isnull=False, fichier="").update(
                    fichier=nom, donnees=None, taille=len(donnees)
                )
            if lignes != 1:
                raise RuntimeError("ligne modifiée pendant la reprise")
        except Exception as e:  # tout échec : on efface le fichier, la base garde l'original
            stockage_prive().delete(nom)
            journal.error("Reprise de %s %s impossible : %s", modele.__name__, pk, e)
            compte["echecs"] += 1
            return
        compte["sortis"] += 1
        compte["gardes_tels_quels"] += tel_quel
        compte["octets"] += len(donnees)
