import datetime
import uuid

from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.utils import timezone

from .adresse import adresse_client
from .identifiant import lire_saisie, valider_identifiant
from .telephone import normaliser_telephone


class UtilisateurManager(BaseUserManager):
    use_in_migrations = True

    def _creer(self, telephone, password, identifiant=None, **champs):
        if not telephone and not identifiant:
            raise ValueError("Il faut un numéro de téléphone ou un identifiant.")
        telephone = normaliser_telephone(telephone) if telephone else None
        if identifiant:
            valider_identifiant(identifiant)
        email = champs.pop("email", "") or ""
        utilisateur = self.model(telephone=telephone, identifiant=identifiant or None,
                                 email=self.normalize_email(email), **champs)
        utilisateur.set_password(password)
        utilisateur.save(using=self._db)
        return utilisateur

    def create_user(self, telephone=None, password=None, **champs):
        champs.setdefault("is_staff", False)
        champs.setdefault("is_superuser", False)
        return self._creer(telephone, password, **champs)

    def create_superuser(self, telephone, password=None, **champs):
        champs.update(is_staff=True, is_superuser=True, statut=Utilisateur.Statut.ACTIF)
        return self._creer(telephone, password, **champs)

    def get_by_natural_key(self, saisie):
        """Retrouve un compte par son numéro ou son identifiant, quelle que soit la façon dont il est tapé.

        Django passe par cette méthode pour la connexion à l'admin (ModelBackend) et pour
        vérifier dans createsuperuser qu'un numéro n'est pas déjà pris. Sans normalisation,
        « 775148833 » ne retrouvait pas le compte enregistré « +221775148833 ».
        """
        lu = lire_saisie(saisie)
        if lu is None:      # ne peut être le nom d'aucun compte ; surtout ne pas chercher « telephone = NULL »
            raise self.model.DoesNotExist
        champ, valeur = lu
        return self.get(**{champ: valeur})


class Utilisateur(AbstractBaseUser, PermissionsMixin):
    """Un compte de la plateforme : élève, prof, parent ou admin.

    On se connecte avec son numéro de téléphone (beaucoup d'élèves n'ont pas d'e-mail qu'ils consultent) ou,
    sans téléphone, avec un identifiant (lot 41b). Un champ absent vaut NULL, jamais "" : la base accepte plusieurs
    NULL dans une colonne unique, mais une seule chaîne vide. Le rôle dans une classe est porté par l'inscription,
    pas par le compte : un même compte peut être élève dans un groupe et prof dans un autre.
    """

    class Statut(models.TextChoices):
        EN_ATTENTE = "en_attente", "En attente de validation"
        ACTIF = "actif", "Actif"
        SUSPENDU = "suspendu", "Suspendu"
        ARCHIVE = "archive", "Archivé"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    telephone = models.CharField("téléphone", max_length=20, unique=True, null=True, blank=True)
    identifiant = models.CharField(max_length=30, unique=True, null=True, blank=True, validators=[valider_identifiant],
                                   help_text="Pour un élève sans téléphone, comme « awa-k7m4 ».")
    email = models.EmailField("e-mail", blank=True)
    prenom = models.CharField("prénom", max_length=80)
    nom = models.CharField("nom", max_length=80)
    statut = models.CharField(max_length=12, choices=Statut.choices, default=Statut.EN_ATTENTE)

    # Informations demandées à l'inscription
    etablissement_frequente = models.CharField("établissement fréquenté", max_length=150, blank=True)
    niveau_declare = models.CharField("niveau déclaré", max_length=80, blank=True)
    telephone_parent = models.CharField("téléphone d'un parent", max_length=20, blank=True)
    # Lot 41c : l'accord du parent, noté par l'admin (obligatoire pour un mineur sans téléphone). La date reste si
    # le compte de l'admin disparaît.
    accord_parent_le = models.DateTimeField("accord du parent noté le", null=True, blank=True)
    accord_parent_par = models.ForeignKey("self", null=True, blank=True, on_delete=models.SET_NULL, related_name="+",
                                          verbose_name="accord du parent noté par")
    cgu_acceptees_le = models.DateTimeField("conditions acceptées le", null=True, blank=True)

    doit_changer_mot_de_passe = models.BooleanField(default=False)
    mot_de_passe_provisoire_le = models.DateTimeField("mot de passe provisoire donné le", null=True, blank=True)
    dernier_groupe = models.ForeignKey(
        "organisations.Groupe", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    is_staff = models.BooleanField("accès à l'administration", default=False)
    is_active = models.BooleanField(default=True)
    date_joined = models.DateTimeField(default=timezone.now)

    objects = UtilisateurManager()

    USERNAME_FIELD = "telephone"
    REQUIRED_FIELDS = ["prenom", "nom"]

    class Meta:
        verbose_name = "utilisateur"
        ordering = ["nom", "prenom"]
        constraints = [
            # « isnull » est écrit : en SQL, une contrainte dont le résultat est NULL est acceptée.
            models.CheckConstraint(
                name="telephone_ou_identifiant",
                condition=(models.Q(telephone__isnull=False) | models.Q(identifiant__isnull=False))
                & ~models.Q(telephone="") & ~models.Q(identifiant=""),
                violation_error_message="Un téléphone ou un identifiant est obligatoire.",
            ),
        ]

    def __str__(self):
        return f"{self.prenom} {self.nom} ({self.nom_de_connexion})"

    @property
    def nom_de_connexion(self):
        """Ce que la personne tape pour se connecter : son numéro si elle en a un, sinon son identifiant."""
        return self.telephone or self.identifiant

    def natural_key(self):
        """Désigne le compte dans les exports (exporter_base) ; Django prendrait le téléphone, parfois absent."""
        return (self.nom_de_connexion,)

    @property
    def est_admin(self):
        return self.is_superuser

    @property
    def peut_utiliser(self):
        """Un compte suspendu ou archivé ne peut plus rien faire."""
        return self.is_active and self.statut in {self.Statut.ACTIF, self.Statut.EN_ATTENTE}

    def donner_mot_de_passe_provisoire(self, mdp):
        """Lot 41a : la seule façon de donner un mot de passe provisoire (valable 7 jours). `save()` reste à faire."""
        self.set_password(mdp)
        self.doit_changer_mot_de_passe = True
        self.mot_de_passe_provisoire_le = timezone.now()

    def noter_accord_parent(self, par):
        """Lot 41c : date et auteur vont toujours ensemble. `save()` reste à faire."""
        self.accord_parent_le, self.accord_parent_par = timezone.now(), par

    def retirer_accord_parent(self):
        self.accord_parent_le = self.accord_parent_par = None

    @property
    def mot_de_passe_perime(self):
        le = self.mot_de_passe_provisoire_le
        duree = datetime.timedelta(days=settings.MOT_DE_PASSE_PROVISOIRE_JOURS)
        return bool(self.doit_changer_mot_de_passe and le and timezone.now() - le > duree)


class SessionAppareil(models.Model):
    """Les appareils connectés d'un compte, pour limiter le partage de comptes."""

    utilisateur = models.ForeignKey(Utilisateur, on_delete=models.CASCADE, related_name="appareils")
    cle_session = models.CharField(max_length=40, unique=True)
    navigateur = models.CharField(max_length=255, blank=True)
    cree_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["cree_le"]


class JournalAudit(models.Model):
    """Qui a fait quoi, quand, depuis où : seulement les actions sensibles."""

    acteur = models.ForeignKey(Utilisateur, null=True, on_delete=models.SET_NULL, related_name="+")
    action = models.CharField(max_length=60)
    cible = models.CharField(max_length=120, blank=True)
    details = models.JSONField(default=dict, blank=True)
    adresse_ip = models.GenericIPAddressField(null=True, blank=True)
    cree_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-cree_le"]
        verbose_name = "entrée du journal d'audit"

    @classmethod
    def noter(cls, request, action, cible="", **details):
        acteur = request.user if request and request.user.is_authenticated else None
        ip = adresse_client(request) if request else None   # lot 41a : la personne, pas Caddy
        return cls.objects.create(acteur=acteur, action=action, cible=str(cible), details=details, adresse_ip=ip)


class DoubleAuthentification(models.Model):
    """Lot 5 : le secret TOTP d'un compte (admin, prof). Inactive tant que le premier code n'est pas confirmé."""

    utilisateur = models.OneToOneField(Utilisateur, on_delete=models.CASCADE, primary_key=True,
                                       related_name="double_authentification")
    secret = models.CharField(max_length=64)
    active_le = models.DateTimeField(null=True, blank=True)
    dernier_pas = models.BigIntegerField(default=0, help_text="Dernier pas de 30 s accepté (anti-rejeu)")
    codes_secours = models.JSONField(default=list, blank=True, help_text="Codes de secours hachés, usage unique")
    cree_le = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Double authentification de {self.utilisateur}"


class DemandeMotDePasse(models.Model):
    """Lot 25 : « Mot de passe oublié ? ». L'élève laisse son numéro ; l'admin lui donne un mot de passe provisoire.

    Une seule demande ouverte par compte. Elle est close (`traitee_le`) quand l'admin donne le mot de passe provisoire.
    Rien n'est envoyé automatiquement : l'admin vérifie que c'est bien l'élève (il le connaît) avant de répondre.
    """

    utilisateur = models.ForeignKey(Utilisateur, on_delete=models.CASCADE, related_name="demandes_mot_de_passe")
    cree_le = models.DateTimeField(auto_now_add=True)
    traitee_le = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-cree_le"]
        verbose_name = "demande de mot de passe"
