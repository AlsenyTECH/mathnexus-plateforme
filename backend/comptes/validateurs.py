"""Lot 41c : un mot de passe qui est aussi le nom de connexion ne protège rien (c'est le premier essai d'un curieux)."""
from django.core.exceptions import ValidationError

from .identifiant import lire_saisie


class DifferentDuNomDeConnexion:
    """Refuse son propre numéro ou identifiant, quelle que soit la façon de l'écrire (majuscules, espaces, tiret).

    `UserAttributeSimilarityValidator`, de Django, ne regarde que les champs standards (nom, e-mail). Ici, le mot de
    passe est lu comme une saisie de connexion : s'il ouvrirait ce compte-là, il est refusé.
    """

    def validate(self, password, user=None):
        lu = lire_saisie(password)
        if user is not None and lu is not None and getattr(user, lu[0], None) == lu[1]:
            raise ValidationError("Ce mot de passe est ce que tu tapes pour te connecter : choisis-en un autre.",
                                  code="password_nom_de_connexion")

    def get_help_text(self):
        return "Le mot de passe ne peut pas être ton numéro ni ton identifiant."
