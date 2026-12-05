"""Exporter toute la base en JSON sur la sortie standard (lot 1f ; resservira pour un changement de serveur).

    DATABASE_URL=<base d'origine> python manage.py exporter_base > base.json

Lecture seule. Indépendant de la version de PostgreSQL des deux côtés (au lot 1f, Neon était plus récent que le
PostgreSQL 16 du serveur, ce que pg_dump / pg_restore refusent) ; les deux bases doivent avoir les mêmes migrations
(même code des deux côtés). Les identifiants sont gardés tels quels ; les types de
contenus et les permissions sont désignés par leur nom (recréés à l'identique de l'autre côté) ; les sessions ne
sont pas copiées (chacun se reconnecte une fois).

Ancienne base de Vercel : ses photos et sujets sont dans une colonne « donnees » que le code ne connaît plus
(retirée au lot 1f). Si la colonne existe, son contenu est ajouté à l'export (champ ancien_contenu_base64), lu en
SQL brut ; importer_base l'écrit sur le disque.
"""
import base64
import io
import json
import uuid

from django.db import connection

from devoirs.models import PieceJointe, Photo

CHAMP_ANCIEN = "ancien_contenu_base64"
from django.core.management import call_command
from django.core.management.base import BaseCommand

EXCLUS = ["contenttypes", "auth.permission", "sessions"]


class Command(BaseCommand):
    help = "Toute la base en JSON sur la sortie standard (pour importer_base)."

    def handle(self, *args, **options):
        tampon = io.StringIO()
        call_command("dumpdata", natural_foreign=True, exclude=EXCLUS, stdout=tampon)
        anciens = anciens_contenus()
        if not anciens:
            self.stdout.write(tampon.getvalue())
            return
        objets = json.loads(tampon.getvalue())
        for objet in objets:
            contenu = anciens.get((objet["model"], str(objet["pk"])))
            if contenu is not None:
                objet["fields"][CHAMP_ANCIEN] = base64.b64encode(contenu).decode("ascii")
        self.stdout.write(json.dumps(objets, ensure_ascii=False))


def anciens_contenus():
    """{(« devoirs.photo », pk) : octets} pour les lignes dont la colonne « donnees » (Vercel) est remplie."""
    trouves = {}
    with connection.cursor() as curseur:
        for modele in (Photo, PieceJointe):
            table = modele._meta.db_table
            colonnes = {c.name for c in connection.introspection.get_table_description(curseur, table)}
            if "donnees" not in colonnes:
                continue
            curseur.execute(f"SELECT id, donnees FROM {connection.ops.quote_name(table)} WHERE donnees IS NOT NULL")
            for pk, donnees in curseur.fetchall():
                trouves[(modele._meta.label_lower, str(uuid.UUID(str(pk))))] = bytes(donnees)
    return trouves
