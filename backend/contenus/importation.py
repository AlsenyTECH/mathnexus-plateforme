from django.db import transaction
from django.db.models import Max

from evaluations.importation import enregistrer_evaluations

from exercices.importation import enregistrer_exercices

from .models import Etape, Figure, Matiere, Parcours, Partie, Retrait, SavoirFaire, VersionParcours
from .paquet import lire_paquet


class PaquetDejaImporte(Exception):
    def __init__(self, version):
        self.version = version
        super().__init__(f"Ce paquet est identique à la version {version.numero}.")


class ParcoursSupprime(Exception):
    """Lot 46 : l'admin a supprimé ce parcours ; un envoi automatique ne le recrée pas."""

    def __init__(self, titre):
        super().__init__(f"« {titre} » a été supprimé par l'administration : envoi automatique ignoré. "
                         "Pour le remettre, importer le paquet à la main (Parcours › Avancé).")


@transaction.atomic
def importer_paquet(donnees: bytes, par=None, automatique=False) -> VersionParcours:
    """Valide le paquet puis crée une nouvelle version en brouillon.

    Lève PaquetInvalide (problèmes de contenu) ou PaquetDejaImporte ; et ParcoursSupprime si l'import est
    automatique (moteur, paquets préchargés) alors que l'admin a supprimé ce parcours.
    Rien n'est écrit si le paquet est refusé.
    """
    lu = lire_paquet(donnees)
    supprime = Retrait.objects.filter(slug=lu.slug, groupe=None)
    if automatique and supprime.exists():
        raise ParcoursSupprime(lu.titre)
    supprime.delete()  # importé à la main : l'admin le veut de nouveau
    matiere, _ = Matiere.objects.get_or_create(nom=lu.matiere)
    parcours, cree = Parcours.objects.select_for_update().get_or_create(
        slug=lu.slug,
        defaults={"titre": lu.titre, "matiere": matiere, "cycle": lu.cycle, "description": lu.description},
    )
    if not cree:
        derniere = parcours.versions.order_by("-numero").first()
        if derniere and derniere.empreinte == lu.empreinte:
            raise PaquetDejaImporte(derniere)
        parcours.titre, parcours.matiere, parcours.cycle, parcours.description = (
            lu.titre, matiere, lu.cycle, lu.description,
        )
        parcours.save()
    # Format 3 : thème, niveau et couverture. Un paquet plus ancien (sans eux) ne les efface pas.
    if lu.theme or lu.niveau or lu.couverture:
        parcours.theme = lu.theme or parcours.theme
        parcours.niveau = lu.niveau or parcours.niveau
        if lu.couverture:
            parcours.couverture_symbole, parcours.couverture_couleur = lu.couverture["symbole"], lu.couverture["couleur"]
        parcours.save(update_fields=["theme", "niveau", "couverture_symbole", "couverture_couleur"])

    numero = (parcours.versions.aggregate(m=Max("numero"))["m"] or 0) + 1
    version = VersionParcours.objects.create(
        parcours=parcours, numero=numero, empreinte=lu.empreinte, manifeste=lu.manifeste,
        importee_par=par if par and par.is_authenticated else None,
    )
    SavoirFaire.objects.bulk_create([
        SavoirFaire(version=version, cle=s["cle"], titre=s["titre"], ordre=k) for k, s in enumerate(lu.savoir_faire, 1)
    ])
    ordre = 0
    for i, pl in enumerate(lu.parties, 1):
        partie = Partie.objects.create(version=version, cle=pl.cle, titre=pl.titre, ordre=i)
        for el in pl.etapes:
            ordre += 1
            etape = Etape.objects.create(
                version=version, partie=partie, cle=el.cle, titre=el.titre, ordre=ordre,
                duree_min=el.duree_min, acces=el.acces, html=el.html,
                savoir_faire=el.savoir_faire, rattrapage_de=el.rattrapage_de,
            )
            enregistrer_evaluations(etape, el.evaluations)  # format 2 ; liste vide au format 1
            # Format 4 : figures (graphiques, constructions) et exercices ; listes vides avant.
            Figure.objects.bulk_create([
                Figure(version=version, etape=etape, cle=f.cle, genre=f.genre, donnees=f.donnees) for f in el.figures
            ])
            enregistrer_exercices(etape, el.exercices)
    return version
