"""Lot 41b : l'identifiant de connexion d'un élève sans téléphone, « awa-k7m4 » (prénom + 4 caractères au hasard).

Il n'est pas secret (c'est le mot de passe qui l'est) : il doit seulement être unique, court et facile à recopier.
Il contient toujours une lettre et un numéro n'en contient jamais : une saisie ne peut pas être les deux à la fois.
"""
import re
import secrets
import unicodedata

from django.core.exceptions import ValidationError
from django.core.validators import RegexValidator
from django.db import IntegrityError, transaction

from .telephone import normaliser_telephone

# Sans voyelle (pas de mot formé par hasard) ni signe qui se confond à la lecture (0 et o, 1 et l).
_ALPHABET = "bcdfghjkmnpqrstvwxz23456789"
LONGUEUR_PRENOM = 20
ESSAIS = 5
valider_identifiant = RegexValidator(r"\A[a-z]+-[a-z0-9]{4}\Z", "Identifiant invalide : il s'écrit comme « awa-k7m4 ».")


def _sans_accent(texte):
    return unicodedata.normalize("NFKD", texte).encode("ascii", "ignore").decode().lower()


def nouvel_identifiant(prenom):
    """Un identifiant libre. Seul le premier prénom sert ; sans lettre latine, « eleve »."""
    from .models import Utilisateur

    mots = re.split(r"[\s-]+", prenom.strip())
    debut = re.sub(r"[^a-z]", "", _sans_accent(mots[0]))[:LONGUEUR_PRENOM] or "eleve"
    while True:
        identifiant = f"{debut}-" + "".join(secrets.choice(_ALPHABET) for _ in range(4))
        if not Utilisateur.objects.filter(identifiant=identifiant).exists():
            return identifiant


def avec_nouvel_identifiant(prenom, enregistrer):
    """Lot 41c : `enregistrer(identifiant)` écrit en base ; si l'identifiant vient d'être pris, on en tire un autre.

    `nouvel_identifiant` vérifie qu'il est libre, mais deux créations simultanées peuvent tirer le même : seule la base
    (colonne unique) peut trancher. `atomic()` : sur PostgreSQL, une erreur condamne sinon toute la transaction.
    """
    for reste in range(ESSAIS - 1, -1, -1):
        try:
            with transaction.atomic():
                return enregistrer(nouvel_identifiant(prenom))
        except IntegrityError:
            if not reste:
                raise


def lire_saisie(saisie):
    """Ce qu'on a tapé pour se connecter : ("telephone", "+221…"), ("identifiant", "awa-k7m4") ou None.

    Tolère majuscules, accents, espaces et tiret oublié ou remplacé : les 4 derniers signes sont toujours le hasard.
    """
    try:
        return "telephone", normaliser_telephone(saisie)
    except ValidationError:
        signes = re.sub(r"[^a-z0-9]", "", _sans_accent(str(saisie or "")))
        trouve = re.fullmatch(r"([a-z]+)([a-z0-9]{4})", signes)
        return ("identifiant", "-".join(trouve.groups())) if trouve else None
