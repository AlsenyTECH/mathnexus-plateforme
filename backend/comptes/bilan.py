"""Bilan d'une base avant la bascule (lot 1f) : ce qu'elle contient, et si elle contient des données réelles.

Lecture seule. Sert à décider s'il faut copier la base de Vercel (Neon) sur le serveur, puis à vérifier la copie
(mêmes nombres de lignes des deux côtés). On ne lit que des nombres : aucun nom, aucun téléphone, aucune donnée
d'élève ne sort d'ici.

« Données réelles » : tout ce que l'installation ne pose pas elle-même. L'installation (initialiser_plateforme,
preparer_pilote, import des parcours préchargés) crée l'organisation, l'année, les classes du pilote, les
14 parcours, le compte admin et son inscription d'élève dans sa classe privée. Tout le reste a été fait par
quelqu'un : un autre compte, une inscription, une étape ouverte, une progression (celle de l'admin comprise),
une tentative, un devoir, une classe ou un parcours ajoutés.
"""
from pathlib import Path

from django.apps import apps

from organisations.management.commands.preparer_pilote import CLASSES

DOSSIER_PAQUETS = Path(__file__).resolve().parents[1] / "contenus_initiaux"

# Modèles comptés pour comparer deux bases (ce que la copie transporte), dans l'ordre d'affichage.
MODELES = [
    "comptes.utilisateur", "comptes.journalaudit", "comptes.sessionappareil",
    "organisations.organisation", "organisations.anneescolaire", "organisations.groupe", "organisations.inscription",
    "contenus.matiere", "contenus.parcours", "contenus.versionparcours", "contenus.partie", "contenus.etape",
    "contenus.rattachement", "contenus.etapeouverte", "contenus.retrait",
    "progression.progression",
    "evaluations.evaluation", "evaluations.question", "evaluations.tentative", "evaluations.reponse",
    "evaluations.entreecarnet",
    "devoirs.devoir", "devoirs.rendu", "devoirs.photo", "devoirs.piecejointe",
    "auth.group", "admin.logentry",
]

# Toujours le fait de quelqu'un, quel que soit le compte (l'admin travaille aussi comme élève).
TRAVAIL = [
    "contenus.etapeouverte", "progression.progression", "evaluations.tentative", "evaluations.reponse",
    "evaluations.entreecarnet", "devoirs.devoir", "devoirs.rendu", "devoirs.photo", "devoirs.piecejointe",
]


def slugs_precharges():
    return {chemin.stem for chemin in DOSSIER_PAQUETS.glob("*.zip")}


def compter():
    """Nombre de lignes de chaque modèle de MODELES : {« app.modele » : nombre}."""
    return {label: apps.get_model(label).objects.count() for label in MODELES}


def donnees_reelles(ignorer_telephones=(), ignorer_classes=(), ignorer_parcours=()):
    """Liste des raisons de penser que la base contient des données réelles (vide : installation seule).

    ignorer_… : comptes, classe et parcours d'essai à ne pas compter (préparés par preparer_essai_v1).
    """
    Utilisateur = apps.get_model("comptes.utilisateur")
    Inscription = apps.get_model("organisations.inscription")
    Groupe = apps.get_model("organisations.groupe")
    Parcours = apps.get_model("contenus.parcours")

    autres = Utilisateur.objects.filter(is_superuser=False).exclude(telephone__in=ignorer_telephones)
    raisons = []
    if (n := autres.count()):
        raisons.append(f"{n} compte(s) autre(s) que l'admin")
    if (n := Inscription.objects.filter(utilisateur__in=autres).count()):
        raisons.append(f"{n} inscription(s) dans une classe")
    noms_pilote = {modele["nom"] for modele in CLASSES}
    if (n := Groupe.objects.exclude(nom__in=noms_pilote | set(ignorer_classes)).count()):
        raisons.append(f"{n} classe(s) ajoutée(s) en plus du pilote")
    if (n := Parcours.objects.exclude(slug__in=slugs_precharges() | set(ignorer_parcours)).count()):
        raisons.append(f"{n} parcours importé(s) en plus des préchargés")
    for label in TRAVAIL:
        modele = apps.get_model(label)
        requete = modele.objects.all()
        if ignorer_telephones:
            requete = requete.exclude(**{f"{AUTEURS[label]}__telephone__in": ignorer_telephones})
        if (n := requete.count()):
            raisons.append(f"{n} ligne(s) {modele._meta.verbose_name_plural}")
    return raisons


# Le compte à l'origine de chaque ligne de TRAVAIL (pour ignorer les comptes d'essai).
AUTEURS = {
    "contenus.etapeouverte": "ouverte_par", "progression.progression": "utilisateur",
    "evaluations.tentative": "utilisateur", "evaluations.reponse": "tentative__utilisateur",
    "evaluations.entreecarnet": "utilisateur", "devoirs.devoir": "cree_par", "devoirs.rendu": "eleve",
    "devoirs.photo": "rendu__eleve", "devoirs.piecejointe": "devoir__cree_par",
}
