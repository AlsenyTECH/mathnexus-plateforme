from collections.abc import Mapping

from django.contrib.auth import password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from organisations.models import Groupe

from .identifiant import lire_saisie
from .models import Utilisateur
from .telephone import normaliser_telephone


def _telephone(valeur):
    try:
        return normaliser_telephone(valeur)
    except DjangoValidationError as e:
        raise serializers.ValidationError(e.messages)


class InscriptionSerializer(serializers.Serializer):
    """Le formulaire public d'inscription.

    Avec un code de classe valide, l'élève est rattaché au bon groupe ; sinon il choisit
    seulement son niveau, et c'est l'admin qui l'affecte en validant le compte.
    """

    prenom = serializers.CharField(max_length=80)
    nom = serializers.CharField(max_length=80)
    telephone = serializers.CharField(max_length=30)
    email = serializers.EmailField(required=False, allow_blank=True)
    mot_de_passe = serializers.CharField(write_only=True, trim_whitespace=False)
    niveau_declare = serializers.CharField(max_length=80, required=False, allow_blank=True)
    etablissement_frequente = serializers.CharField(max_length=150, required=False, allow_blank=True)
    est_mineur = serializers.BooleanField()
    telephone_parent = serializers.CharField(max_length=30, required=False, allow_blank=True)
    code_classe = serializers.CharField(max_length=24, required=False, allow_blank=True)
    accepte_conditions = serializers.BooleanField()

    def validate_telephone(self, valeur):
        tel = _telephone(valeur)
        if Utilisateur.objects.filter(telephone=tel).exists():
            raise serializers.ValidationError("Un compte existe déjà avec ce numéro.")
        return tel

    def validate_accepte_conditions(self, valeur):
        if not valeur:
            raise serializers.ValidationError("Il faut accepter les conditions d'utilisation.")
        return valeur

    def validate_code_classe(self, valeur):
        valeur = (valeur or "").strip().upper()
        if not valeur:
            return None
        from organisations.models import InvitationProf

        if valeur.startswith(InvitationProf.PREFIXE):  # lot 19 : code d'invitation d'un prof
            invitation = InvitationProf.valide(valeur)
            if invitation is None:
                raise serializers.ValidationError("Code d'invitation inconnu, déjà utilisé ou expiré.")
            return invitation
        groupe = Groupe.objects.filter(code_inscription=valeur, archive=False, inscriptions_ouvertes=True).first()
        if groupe is None:
            raise serializers.ValidationError("Code de classe inconnu ou fermé.")
        return groupe

    def to_internal_value(self, donnees):
        """Lot 40 : toutes les erreurs au premier envoi.

        DRF n'appelle `validate` (parent, solidité du mot de passe) que si chaque champ pris seul est bon : l'élève
        corrigeait donc ses erreurs en deux ou trois fois. En cas d'erreur, on ajoute ici ces contrôles-là.
        """
        try:
            return super().to_internal_value(donnees)
        except serializers.ValidationError as e:
            if not isinstance(donnees, Mapping):
                raise
            erreurs = dict(e.detail)
            mineur = donnees.get("est_mineur") in (True, "true", "True", "1", 1)
            if mineur and not donnees.get("telephone_parent"):
                erreurs.setdefault("telephone_parent", ["Obligatoire pour un élève mineur."])
            mot_de_passe = donnees.get("mot_de_passe")
            if isinstance(mot_de_passe, str) and mot_de_passe:
                try:
                    password_validation.validate_password(mot_de_passe)
                except DjangoValidationError as faible:
                    erreurs.setdefault("mot_de_passe", faible.messages)
            raise serializers.ValidationError(erreurs)

    def validate(self, donnees):
        from organisations.models import InvitationProf

        erreurs = {}
        if isinstance(donnees.get("code_classe"), InvitationProf) and donnees["est_mineur"]:
            raise serializers.ValidationError({"est_mineur": "Un compte de prof ne peut pas être celui d'un mineur."})
        if donnees["est_mineur"]:
            if not donnees.get("telephone_parent"):
                erreurs["telephone_parent"] = ["Obligatoire pour un élève mineur."]
        if donnees.get("telephone_parent"):
            try:
                donnees["telephone_parent"] = _telephone(donnees["telephone_parent"])
            except serializers.ValidationError as e:
                erreurs["telephone_parent"] = e.detail
        provisoire = Utilisateur(
            telephone=donnees["telephone"], prenom=donnees["prenom"], nom=donnees["nom"],
            email=donnees.get("email", ""),
        )
        try:
            password_validation.validate_password(donnees["mot_de_passe"], provisoire)
        except DjangoValidationError as e:
            erreurs["mot_de_passe"] = e.messages
        if erreurs:
            raise serializers.ValidationError(erreurs)
        return donnees


class ConnexionSerializer(serializers.Serializer):
    """`identifiant` : le numéro de téléphone ou l'identifiant (lot 41b), rendu dans `saisie`.

    `telephone` est l'ancien nom du champ : une application restée en cache sur un téléphone l'envoie encore.
    """

    identifiant = serializers.CharField(max_length=60, required=False)
    telephone = serializers.CharField(max_length=60, required=False)
    mot_de_passe = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, donnees):
        donnees["saisie"] = donnees.get("identifiant") or donnees.get("telephone")
        if lire_saisie(donnees["saisie"]) is None:
            # Même message qu'un mauvais mot de passe : on ne révèle pas si le compte existe.
            raise serializers.ValidationError("Identifiants incorrects.")
        return donnees


class ChangementMotDePasseSerializer(serializers.Serializer):
    actuel = serializers.CharField(write_only=True, trim_whitespace=False)
    nouveau = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, donnees):
        utilisateur = self.context["request"].user
        if not utilisateur.check_password(donnees["actuel"]):
            raise serializers.ValidationError({"actuel": "Mot de passe actuel incorrect."})
        try:
            password_validation.validate_password(donnees["nouveau"], utilisateur)
        except DjangoValidationError as e:
            raise serializers.ValidationError({"nouveau": e.messages})
        return donnees


class MoiSerializer(serializers.ModelSerializer):
    classes_eleve = serializers.SerializerMethodField()
    enseigne = serializers.SerializerMethodField()
    totp_active = serializers.SerializerMethodField()
    totp_requis = serializers.SerializerMethodField()

    class Meta:
        model = Utilisateur
        fields = [
            "id", "prenom", "nom", "telephone", "identifiant", "email", "statut", "doit_changer_mot_de_passe", "est_admin",
            "classes_eleve", "enseigne", "totp_active", "totp_requis",
        ]
        read_only_fields = fields

    def get_totp_active(self, u):
        from .totp import active

        return active(u)

    def get_totp_requis(self, u):
        from .totp import requise

        return requise(u)

    def get_classes_eleve(self, u):
        """Les classes où le compte travaille comme élève : sert au bouton « Espace élève »."""
        from devoirs.regles import groupes_comme_eleve

        return [{"id": str(g.id), "nom": g.nom} for g in groupes_comme_eleve(u)]

    def get_enseigne(self, u):
        from organisations.acces import groupes_enseignes

        return u.est_admin or groupes_enseignes(u).exists()


class CompteEnAttenteSerializer(serializers.ModelSerializer):
    demandes = serializers.SerializerMethodField()

    class Meta:
        model = Utilisateur
        fields = [
            "id", "prenom", "nom", "telephone", "email", "niveau_declare",
            "etablissement_frequente", "telephone_parent", "date_joined", "demandes",
        ]

    def get_demandes(self, obj):
        return [
            {"inscription": str(i.id), "groupe": str(i.groupe_id), "groupe_nom": str(i.groupe)}
            for i in obj.inscriptions.filter(statut="en_attente").select_related("groupe__annee")
        ]
