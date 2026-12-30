"""Lot 41c : créer des comptes d'élèves sans téléphone, 1 à 60 à la fois (une classe et ses fiches à imprimer).

- L'identifiant (« awa-k7m4 ») est tiré par le serveur ; le mot de passe provisoire vaut 7 jours.
- Mineur : téléphone d'un parent et accord coché, obligatoires ; « mineur » doit être dit, jamais supposé.
- Tout ou rien : une ligne fausse, et aucun compte n'est créé (sinon on ne sait plus qui l'a été).
- Homonyme dans la classe : sans numéro, rien d'autre ne montre qu'un élève a déjà un compte. On demande confirmation.
"""
import unicodedata

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from comptes.identifiant import avec_nouvel_identifiant
from comptes.models import JournalAudit, Utilisateur
from comptes.telephone import normaliser_telephone

from .models import Groupe, Inscription
from .vues import mot_de_passe_provisoire

MAX_ELEVES = 60
PARENT_OBLIGATOIRE = "Obligatoire pour un élève mineur."
ACCORD_OBLIGATOIRE = "Coche l'accord du parent : obligatoire pour un élève mineur sans téléphone."


class Homonymes(Exception):
    def __init__(self, lignes):
        self.lignes = lignes        # rangs dans la liste envoyée, à partir de 0


class _NouvelEleve(serializers.Serializer):
    prenom = serializers.CharField(max_length=80)
    nom = serializers.CharField(max_length=80)
    mineur = serializers.BooleanField()
    telephone_parent = serializers.CharField(max_length=30, required=False, allow_blank=True)
    accord_parent = serializers.BooleanField(required=False, default=False)

    def validate(self, d):
        if not d["mineur"]:
            return {**d, "telephone_parent": "", "accord_parent": False}
        erreurs = {}
        parent = d.get("telephone_parent", "")
        if not parent:
            erreurs["telephone_parent"] = PARENT_OBLIGATOIRE
        else:
            try:
                d["telephone_parent"] = normaliser_telephone(parent)
            except DjangoValidationError as e:
                erreurs["telephone_parent"] = e.messages
        if not d["accord_parent"]:
            erreurs["accord_parent"] = ACCORD_OBLIGATOIRE
        if erreurs:
            raise serializers.ValidationError(erreurs)
        return d


class CreationSerializer(serializers.Serializer):
    # pk_field : un identifiant mal formé donne une erreur 400 et non une erreur du serveur.
    groupe = serializers.PrimaryKeyRelatedField(queryset=Groupe.objects.filter(archive=False),
                                                pk_field=serializers.UUIDField())
    eleves = _NouvelEleve(many=True, min_length=1, max_length=MAX_ELEVES)
    confirmer_homonymes = serializers.BooleanField(required=False, default=False)


def _cle(prenom, nom):
    """Compare deux noms sans tenir compte des accents, des majuscules ni des espaces en trop."""
    lettres = "".join(c for c in unicodedata.normalize("NFKD", f"{prenom} {nom}") if not unicodedata.combining(c))
    return " ".join(lettres.casefold().split())


def _homonymes(groupe, lignes):
    deja = {_cle(*noms) for noms in Inscription.objects.filter(groupe=groupe, role=Inscription.Role.ELEVE)
            .values_list("utilisateur__prenom", "utilisateur__nom")}
    trouves = []
    for rang, ligne in enumerate(lignes):
        cle = _cle(ligne["prenom"], ligne["nom"])
        if cle in deja:
            trouves.append(rang)
        deja.add(cle)
    return trouves


def creer(request, groupe, lignes, confirmer_homonymes=False):
    """Crée les comptes et renvoie [(compte, mot de passe provisoire)], dans l'ordre de la liste."""
    crees = []
    with transaction.atomic():
        # Verrou : si le bouton est touché deux fois, la seconde demande attend la première, puis voit les homonymes.
        Groupe.objects.select_for_update().get(pk=groupe.pk)
        if not confirmer_homonymes and (rangs := _homonymes(groupe, lignes)):
            raise Homonymes(rangs)
        for d in lignes:
            mdp = mot_de_passe_provisoire()
            accord = {"accord_parent_le": timezone.now(), "accord_parent_par": request.user} if d["accord_parent"] else {}
            compte = avec_nouvel_identifiant(d["prenom"], lambda identifiant: Utilisateur.objects.create_user(
                identifiant=identifiant, password=mdp, prenom=d["prenom"], nom=d["nom"],
                statut=Utilisateur.Statut.ACTIF, telephone_parent=d["telephone_parent"],
                doit_changer_mot_de_passe=True, mot_de_passe_provisoire_le=timezone.now(), **accord))
            Inscription.objects.create(utilisateur=compte, groupe=groupe).valider(par=request.user)
            JournalAudit.noter(request, "eleve_cree_sans_telephone", compte.id, groupe=str(groupe.id),
                               accord_parent=d["accord_parent"])
            crees.append((compte, mdp))
    return crees
