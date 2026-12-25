"""Lot 5 : retirer la double authentification d'un compte qui a perdu son téléphone et ses codes de secours.

À lancer sur le serveur (accès SSH = preuve d'identité) : le compte refera l'enrôlement à sa prochaine connexion.
    docker compose exec api python manage.py reinitialiser_totp 775148833
"""
from django.core.management.base import BaseCommand, CommandError

from comptes.models import DoubleAuthentification, JournalAudit, Utilisateur


class Command(BaseCommand):
    help = "Retire la double authentification d'un compte (téléphone perdu)."

    def add_arguments(self, parser):
        parser.add_argument("compte", help="Numéro de téléphone ou identifiant")
        parser.add_argument("--oui", action="store_true", help="Ne pas demander de confirmation")

    def handle(self, compte, oui=False, **_):
        try:
            u = Utilisateur.objects.get_by_natural_key(compte)
        except Utilisateur.DoesNotExist:
            raise CommandError("Aucun compte avec ce numéro ou cet identifiant.") from None
        if not oui and input(f"Retirer la double authentification de {u.prenom} {u.nom} ? [oui/non] ").strip() != "oui":
            raise CommandError("Annulé.")
        n, _ = DoubleAuthentification.objects.filter(utilisateur=u).delete()
        JournalAudit.objects.create(acteur=None, action="totp_reinitialise", cible=str(u.id), details={"par": "commande"})
        self.stdout.write(self.style.SUCCESS("Double authentification retirée." if n else "Ce compte n'en avait pas."))
