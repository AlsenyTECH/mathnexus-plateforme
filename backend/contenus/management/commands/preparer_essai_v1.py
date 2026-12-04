"""Comptes et classe d'essai du scénario de bout en bout de la V1 (frontend/e2e/v1.mjs), puis leur effacement.

    python manage.py preparer_essai_v1             crée (ou recrée à neuf) les comptes d'essai
    python manage.py preparer_essai_v1 --effacer   efface les comptes d'essai et tout ce qu'ils ont produit

Crée : un prof d'essai (admin) 771000000, « Élève Prépa » 772223344 (parent 776665544) et « Awa » 773334455 dans
« Parcours prépa », la classe « Démo évaluations » avec son parcours d'essai et l'élève de démonstration 770000001.
Mots de passe tirés au hasard, écrits sur UNE ligne « MDP_ADMIN=… MDP_ELEVE=… MDP_AWA=… MDP_DEMO=… GROUPE_DEMO=… »
que lit deploiement/serveur/bascule.sh (jamais affichée par lui).

En développement (DJANGO_DEBUG=1) : librement. En production : seulement avec --production-avant-bascule, et
seulement sur une base sans données réelles (le serveur avant la copie de la base de Vercel) ; bascule.sh efface
les comptes juste après le scénario. Chaque création et chaque effacement va au journal d'audit.
"""
import os
import secrets

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from comptes.bilan import donnees_reelles
from comptes.models import JournalAudit, Utilisateur
from comptes.telephone import normaliser_telephone
from contenus.demo import NOM_CLASSE, SLUG_PARCOURS, preparer_classe_demo
from contenus.models import Parcours
from devoirs.models import Devoir
from organisations.models import Groupe, Inscription

PROF, ELEVE, AWA, DEMO = "771000000", "772223344", "773334455", "770000001"
TELEPHONES = [PROF, ELEVE, AWA, DEMO]
PARENT = "776665544"


def comptes_essai():
    """Les comptes d'essai ; jamais le compte admin déclaré dans .env (ADMIN_TELEPHONE), même s'il en a le numéro."""
    comptes = Utilisateur.objects.filter(telephone__in=[normaliser_telephone(t) for t in TELEPHONES])
    if os.environ.get("ADMIN_TELEPHONE"):
        comptes = comptes.exclude(telephone=normaliser_telephone(os.environ["ADMIN_TELEPHONE"]))
    return comptes


class Command(BaseCommand):
    help = "Comptes d'essai du scénario V1 (e2e/v1.mjs), ou leur effacement (--effacer)."

    def add_arguments(self, parser):
        parser.add_argument("--effacer", action="store_true", help="Efface les comptes d'essai et leurs traces.")
        parser.add_argument("--production-avant-bascule", action="store_true",
                            help="Permet la production, sur une base sans données réelles seulement.")

    @transaction.atomic
    def handle(self, *args, effacer=False, production_avant_bascule=False, **options):
        if effacer:
            n = self.effacer()
            self.stdout.write(f"Comptes d'essai effacés : {n}.")
            return
        if not settings.DEBUG:
            if not production_avant_bascule:
                raise CommandError("En production : --production-avant-bascule (base sans données réelles seulement).")
            telephones = list(comptes_essai().values_list("telephone", flat=True))
            raisons = donnees_reelles(telephones, ignorer_classes=[NOM_CLASSE], ignorer_parcours=[SLUG_PARCOURS])
            if raisons:
                raise CommandError("Cette base contient des données réelles (" + " ; ".join(raisons)
                                   + ") : pas de comptes d'essai ici.")
        prepa = Groupe.objects.filter(nom="Parcours prépa").first()
        if prepa is None:
            raise CommandError("Classe « Parcours prépa » absente : lancer d'abord preparer_pilote.")

        self.effacer()   # toujours repartir de zéro : le scénario attend exactement 2 copies à corriger
        mdp = {cle: secrets.token_urlsafe(12) for cle in ("ADMIN", "ELEVE", "AWA", "DEMO")}
        prof = Utilisateur.objects.create_superuser(PROF, mdp["ADMIN"], prenom="Prof", nom="Essai")
        for telephone, cle, prenom, nom, parent in ((ELEVE, "ELEVE", "Élève", "Prépa", normaliser_telephone(PARENT)),
                                                    (AWA, "AWA", "Awa", "Essai", "")):
            eleve = Utilisateur.objects.create_user(telephone, mdp[cle], prenom=prenom, nom=nom, statut="actif",
                                                    telephone_parent=parent)
            Inscription.objects.create(utilisateur=eleve, groupe=prepa, role="eleve").valider(par=prof)
        groupe, _, _ = preparer_classe_demo(DEMO, mdp["DEMO"])
        JournalAudit.noter(None, "comptes_essai_crees", nombre=4)
        self.stdout.write(" ".join(f"MDP_{cle}={valeur}" for cle, valeur in mdp.items()) + f" GROUPE_DEMO={groupe.id}")

    def effacer(self):
        comptes = list(comptes_essai())
        if not comptes and not Groupe.objects.filter(nom=NOM_CLASSE).exists():
            return 0
        # Devoirs donnés par le prof d'essai (rendus et photos partent avec, fichiers compris), puis les comptes
        # (inscriptions, tentatives, carnet, progression), puis la classe et le parcours de démonstration.
        Devoir.objects.filter(cree_par__in=comptes).delete()
        for compte in comptes:
            compte.delete()
        Groupe.objects.filter(nom=NOM_CLASSE).delete()
        Parcours.objects.filter(slug=SLUG_PARCOURS).delete()
        JournalAudit.noter(None, "comptes_essai_effaces", nombre=len(comptes))
        return len(comptes)
