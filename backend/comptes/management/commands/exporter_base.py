"""Exporter toute la base en JSON sur la sortie standard (lot 1f : copie de la base de Vercel vers le serveur).

    DATABASE_URL=<base de Vercel> python manage.py exporter_base > base.json

Lecture seule. Indépendant de la version de PostgreSQL des deux côtés (Neon peut être plus récent que le
PostgreSQL 16 du serveur, ce que pg_dump / pg_restore refusent) ; les deux bases doivent avoir les mêmes migrations
(même code : Vercel et le serveur déploient le même main). Les identifiants sont gardés tels quels ; les types de
contenus et les permissions sont désignés par leur nom (recréés à l'identique de l'autre côté) ; les sessions ne
sont pas copiées (chacun se reconnecte une fois).
"""
from django.core.management import call_command
from django.core.management.base import BaseCommand

EXCLUS = ["contenttypes", "auth.permission", "sessions"]


class Command(BaseCommand):
    help = "Toute la base en JSON sur la sortie standard (pour importer_base)."

    def handle(self, *args, **options):
        call_command("dumpdata", natural_foreign=True, exclude=EXCLUS, stdout=self.stdout)
