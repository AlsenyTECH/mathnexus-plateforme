"""Prépare les classes du pilote, sans jamais rien écraser : on peut le relancer à chaque déploiement.

- « Parcours prépa » : les parcours de prépa (l'ancienne « Prépa ECG1 — … » est renommée sur place :
  même code d'inscription, mêmes élèves) ;
- « Terminale S2 » : maths (complexes, étude de fonction) et physique (P1, P2) ;
- « Recherche MCS Alseny DIALLO » : classe privée où l'admin travaille comme élève (ses parcours du
  master ; l'ancienne « M1 MCS — Alseny » est renommée sur place).

Seules les classes absentes sont créées ; un parcours n'est rattaché que s'il existe et ne l'est
pas déjà, et si l'admin ne l'a pas détaché (lot 46). Les élèves rejoignent une classe avec son code d'inscription (visible dans « Classes »).
"""
from django.core.management.base import BaseCommand
from django.db import transaction

from comptes.models import JournalAudit, Utilisateur
from contenus.models import Parcours, Rattachement, Retrait
from organisations.models import AnneeScolaire, Groupe, Inscription, Organisation

CLASSES = [
    {
        "nom": "Parcours prépa", "cycle": "prepa", "privee": False, "ancien_prefixe": "Prépa ECG1",
        "parcours": ["prepa-algebre-lineaire", "prepa-suites-fonctions", "prepa-limites-suites"],
    },
    {
        "nom": "Terminale S2", "cycle": "lycee", "privee": False,
        "parcours": ["nombres-complexes", "etude-de-fonction", "physique-p1-cinematique", "physique-p2-dynamique"],
    },
    {
        "nom": "Recherche MCS Alseny DIALLO", "cycle": "universite", "privee": True, "ancien_prefixe": "M1 MCS — Alseny",
        "parcours": [
            "complexite-algorithmes", "mcs-fondements-niveau-0", "mcs-fondements-niveau-1", "mcs-fondements-niveau-2",
            "mcs-fondements-niveau-3", "mcs-fondements-niveau-4", "reseaux-securite-s2",
        ],
    },
]


class Command(BaseCommand):
    help = "Crée les classes du pilote (Parcours prépa, Terminale S2, Recherche MCS) et y rattache les parcours, sans rien écraser."

    @transaction.atomic
    def handle(self, **_):
        from contenus.catalogue import appliquer_catalogue_initial

        n = appliquer_catalogue_initial()  # lot 13 : thème et couverture des parcours préchargés (une fois)
        if n:
            self.stdout.write(f"Catalogue : thème et couverture posés sur {n} parcours.")
        organisation = Organisation.objects.order_by("cree_le").first()
        annee = AnneeScolaire.objects.filter(en_cours=True).first() or AnneeScolaire.objects.first()
        if organisation is None or annee is None:
            self.stdout.write("Lancer d'abord initialiser_plateforme (organisation et année).")
            return
        admin = Utilisateur.objects.filter(is_superuser=True).order_by("date_joined").first()
        for modele in CLASSES:
            if "ancien_prefixe" in modele:
                self.renommer_ancienne(organisation, annee, modele)
            groupe, cree = Groupe.objects.get_or_create(
                organisation=organisation, annee=annee, nom=modele["nom"],
                defaults={"cycle": modele["cycle"], "inscriptions_ouvertes": not modele["privee"]},
            )
            if cree:
                self.stdout.write(f"Classe « {groupe.nom} » créée (code {groupe.code_inscription}).")
            detaches = set(Retrait.objects.filter(groupe=groupe).values_list("slug", flat=True))
            for ordre, slug in enumerate(modele["parcours"]):
                if slug in detaches:
                    continue
                parcours = Parcours.objects.filter(slug=slug).first()
                if parcours and not Rattachement.objects.filter(groupe=groupe, parcours=parcours).exists():
                    Rattachement.objects.create(groupe=groupe, parcours=parcours, ordre=ordre)
                    self.stdout.write(f"  + {parcours.titre}")
            if modele["privee"] and admin and not Inscription.objects.filter(utilisateur=admin, groupe=groupe).exists():
                Inscription.objects.create(utilisateur=admin, groupe=groupe, role=Inscription.Role.ELEVE).valider(par=admin)
                self.stdout.write(f"  {admin.prenom} inscrit comme élève.")

    def renommer_ancienne(self, organisation, annee, modele):
        """Donne son nouveau nom à une classe créée sous un ancien nom, plutôt que d'en créer une seconde.

        Rien n'est fait si la classe au nouveau nom existe déjà, ou si plusieurs anciennes correspondent
        (cas ambigu : on laisse l'admin trancher). L'ancien nom n'est pas recopié dans le journal.
        """
        classes = Groupe.objects.filter(organisation=organisation, annee=annee)
        if classes.filter(nom=modele["nom"]).exists():
            return
        anciennes = list(classes.filter(cycle=modele["cycle"], nom__startswith=modele["ancien_prefixe"])[:2])
        if len(anciennes) != 1:
            return
        groupe = anciennes[0]
        groupe.nom = modele["nom"]
        groupe.save(update_fields=["nom"])
        JournalAudit.noter(None, "classe_renommee", cible=groupe.pk, nouveau_nom=groupe.nom)
        self.stdout.write(f"Classe renommée en « {groupe.nom} » (code {groupe.code_inscription} inchangé).")
