"""Classe de démonstration des évaluations : partagée par preparer_demo (local) et preparer_essai_v1 (scénario V1)."""
import datetime
import secrets

from comptes.models import Utilisateur
from contenus.exemple import paquet_exemple
from contenus.importation import importer_paquet
from contenus.models import Parcours, Rattachement
from organisations.models import AnneeScolaire, Groupe, Inscription, Organisation

NOM_CLASSE = "Démo évaluations"
SLUG_PARCOURS = "demo-evaluations"


def preparer_classe_demo(telephone="770000001", mot_de_passe=None):
    """Crée (si absents) la classe, le parcours d'essai publié et rattaché, et l'élève de démonstration inscrit.

    Renvoie (groupe, eleve, mot_de_passe) ; mot_de_passe vaut None si l'élève existait déjà (inchangé).
    """
    organisation, _ = Organisation.objects.get_or_create(slug="mathnexus", defaults={"nom": "Mathnexus Education"})
    annee = AnneeScolaire.objects.filter(en_cours=True).first() or AnneeScolaire.objects.create(
        libelle="2026-2027", debut=datetime.date(2026, 10, 1), fin=datetime.date(2027, 7, 31), en_cours=True)
    groupe, _ = Groupe.objects.get_or_create(
        organisation=organisation, annee=annee, nom=NOM_CLASSE, defaults={"cycle": "lycee"})

    parcours = Parcours.objects.filter(slug=SLUG_PARCOURS).first()
    if parcours is None:
        importer_paquet(paquet_exemple()).publier()
        parcours = Parcours.objects.get(slug=SLUG_PARCOURS)
    elif parcours.version_publiee() is None:
        parcours.versions.order_by("-numero").first().publier()
    Rattachement.objects.get_or_create(groupe=groupe, parcours=parcours)

    eleve = Utilisateur.objects.filter(telephone__endswith=telephone[-9:]).first()
    if eleve is None:
        mot_de_passe = mot_de_passe or secrets.token_urlsafe(9)
        eleve = Utilisateur.objects.create_user(telephone, mot_de_passe, prenom="Élève", nom="Démo", statut="actif")
    else:
        mot_de_passe = None
    if not Inscription.objects.filter(utilisateur=eleve, groupe=groupe).exists():
        Inscription.objects.create(utilisateur=eleve, groupe=groupe, role="eleve").valider(par=None)
    return groupe, eleve, mot_de_passe
