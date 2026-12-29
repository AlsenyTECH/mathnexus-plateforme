"""Le catalogue des contenus : parcours, versions, parties, étapes, et leur rattachement aux groupes.

Un parcours existe une seule fois ; on le partage en le rattachant à des groupes.
Chaque import du moteur crée une version ; une seule version est publiée à la fois.
Les étapes sont repérées par une clé stable d'une version à l'autre : la progression des
élèves s'y accroche, elle survit donc aux nouvelles versions.
"""
import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone


class Matiere(models.Model):
    nom = models.CharField(max_length=80, unique=True)

    class Meta:
        ordering = ["nom"]
        verbose_name = "matière"

    def __str__(self):
        return self.nom


class Parcours(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    slug = models.SlugField(max_length=60, unique=True)
    titre = models.CharField(max_length=200)
    matiere = models.ForeignKey(Matiere, on_delete=models.PROTECT, related_name="parcours")
    cycle = models.CharField(max_length=12)
    description = models.TextField(blank=True)
    # Catalogue « Mes cours » (format 3, lot 13) : rangement par thème et tuile de couverture.
    theme = models.CharField(max_length=80, blank=True)
    niveau = models.CharField(max_length=40, blank=True)
    couverture_symbole = models.CharField(max_length=24, blank=True)
    couverture_couleur = models.CharField(max_length=7, blank=True)
    cree_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["titre"]
        verbose_name_plural = "parcours"

    def __str__(self):
        return self.titre

    def version_publiee(self):
        return self.versions.filter(statut=VersionParcours.Statut.PUBLIEE).first()


class VersionParcours(models.Model):
    class Statut(models.TextChoices):
        BROUILLON = "brouillon", "Brouillon"
        PUBLIEE = "publiee", "Publiée"
        ARCHIVEE = "archivee", "Archivée"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    parcours = models.ForeignKey(Parcours, on_delete=models.CASCADE, related_name="versions")
    numero = models.PositiveIntegerField()
    statut = models.CharField(max_length=10, choices=Statut.choices, default=Statut.BROUILLON)
    empreinte = models.CharField(max_length=64, help_text="SHA-256 du paquet importé")
    manifeste = models.JSONField()
    importee_par = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    importee_le = models.DateTimeField(auto_now_add=True)
    publiee_le = models.DateTimeField(null=True, blank=True)
    # Lot 21 : la relecture (étape 3 de « rédaction → brouillon → relecture → publié ») a commencé.
    relecture_le = models.DateTimeField(null=True, blank=True)
    relecture_par = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        ordering = ["parcours", "-numero"]
        verbose_name = "version de parcours"
        constraints = [
            models.UniqueConstraint(fields=["parcours", "numero"], name="numero_unique_par_parcours"),
            models.UniqueConstraint(
                fields=["parcours"], condition=Q(statut="publiee"), name="une_seule_version_publiee"
            ),
        ]

    def __str__(self):
        return f"{self.parcours} v{self.numero} ({self.get_statut_display()})"

    def publier(self):
        maintenant = timezone.now()
        self.parcours.versions.filter(statut=self.Statut.PUBLIEE).exclude(pk=self.pk).update(statut=self.Statut.ARCHIVEE)
        self.statut = self.Statut.PUBLIEE
        self.publiee_le = maintenant
        self.save(update_fields=["statut", "publiee_le"])


class Partie(models.Model):
    version = models.ForeignKey(VersionParcours, on_delete=models.CASCADE, related_name="parties")
    cle = models.CharField(max_length=60)
    titre = models.CharField(max_length=200)
    ordre = models.PositiveIntegerField()

    class Meta:
        ordering = ["version", "ordre"]
        constraints = [models.UniqueConstraint(fields=["version", "cle"], name="partie_unique_par_version")]

    def __str__(self):
        return self.titre


class Etape(models.Model):
    class Acces(models.TextChoices):
        PUBLIC = "public", "Public"
        INSCRIT = "inscrit", "Inscrit"
        PREMIUM = "premium", "Premium"

    version = models.ForeignKey(VersionParcours, on_delete=models.CASCADE, related_name="etapes")
    partie = models.ForeignKey(Partie, on_delete=models.CASCADE, related_name="etapes")
    cle = models.CharField(max_length=60)
    titre = models.CharField(max_length=200)
    ordre = models.PositiveIntegerField(help_text="Position dans tout le parcours")
    duree_min = models.PositiveIntegerField(null=True, blank=True)
    acces = models.CharField(max_length=8, choices=Acces.choices, default=Acces.INSCRIT)
    html = models.TextField()
    # Format 4 : les savoir-faire travaillés par l'étape, et l'évaluation dont elle est le rattrapage.
    savoir_faire = models.JSONField(default=list, blank=True)
    rattrapage_de = models.CharField(max_length=60, blank=True)

    class Meta:
        ordering = ["version", "ordre"]
        verbose_name = "étape"
        constraints = [models.UniqueConstraint(fields=["version", "cle"], name="etape_unique_par_version")]

    def __str__(self):
        return self.titre


class SavoirFaire(models.Model):
    """Format 4 : la plus petite chose qu'on sait faire ou non (« trouver le domaine d'une fonction avec une
    racine »). Les exercices et les questions s'y rattachent par sa clé, stable d'une version à l'autre."""

    version = models.ForeignKey(VersionParcours, on_delete=models.CASCADE, related_name="savoir_faire")
    cle = models.CharField(max_length=60)
    titre = models.CharField(max_length=200)
    ordre = models.PositiveIntegerField()

    class Meta:
        ordering = ["version", "ordre"]
        verbose_name = "savoir-faire"
        verbose_name_plural = "savoir-faire"
        constraints = [models.UniqueConstraint(fields=["version", "cle"], name="savoir_faire_unique_par_version")]

    def __str__(self):
        return self.titre


class Figure(models.Model):
    """Format 4 : un graphique ou une construction de géométrie d'une étape, en données (jamais de code).
    Dans le fragment : <div data-composant="graphique" data-cle="…"> ou data-composant="construction"."""

    class Genre(models.TextChoices):
        GRAPHIQUE = "graphique", "Graphique"
        CONSTRUCTION = "construction", "Construction"

    version = models.ForeignKey(VersionParcours, on_delete=models.CASCADE, related_name="figures")
    etape = models.ForeignKey(Etape, on_delete=models.CASCADE, related_name="figures")
    cle = models.CharField(max_length=60)
    genre = models.CharField(max_length=12, choices=Genre.choices)
    donnees = models.JSONField()

    class Meta:
        ordering = ["version", "etape__ordre", "cle"]
        constraints = [models.UniqueConstraint(fields=["version", "cle"], name="figure_unique_par_version")]

    def __str__(self):
        return f"{self.get_genre_display()} {self.cle}"


class Rattachement(models.Model):
    """Un parcours rendu disponible dans un groupe."""

    class Ouverture(models.TextChoices):
        TOUT = "tout", "Toutes les étapes ouvertes"
        PROGRESSIVE = "progressive", "Le prof ouvre les étapes au fil du cours"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    groupe = models.ForeignKey("organisations.Groupe", on_delete=models.CASCADE, related_name="rattachements")
    parcours = models.ForeignKey(Parcours, on_delete=models.CASCADE, related_name="rattachements")
    ordre = models.PositiveIntegerField(default=0)
    ouverture = models.CharField(max_length=12, choices=Ouverture.choices, default=Ouverture.TOUT)
    cree_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["groupe", "ordre"]
        constraints = [models.UniqueConstraint(fields=["groupe", "parcours"], name="rattachement_unique")]

    def __str__(self):
        return f"{self.parcours} → {self.groupe}"

    def cles_ouvertes(self):
        return set(self.ouvertures.values_list("cle_etape", flat=True))


class Retrait(models.Model):
    """Lot 46 : ce que l'admin a retiré, pour que rien ne le ramène tout seul.

    - sans groupe : le parcours a été supprimé ; ni les paquets préchargés (`initialiser_plateforme`) ni l'envoi
      automatique du moteur ne le recréent. L'importer à la main efface ce retrait.
    - avec un groupe : le parcours a été détaché de cette classe ; `preparer_pilote` ne l'y remet pas. Le rattacher
      efface ce retrait.

    Le parcours est désigné par son slug : la ligne doit survivre à sa suppression.
    """

    slug = models.SlugField(max_length=60)
    groupe = models.ForeignKey(
        "organisations.Groupe", null=True, blank=True, on_delete=models.CASCADE, related_name="retraits"
    )
    retire_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["slug", "groupe"], name="retrait_unique_par_classe"),
            # En SQL, deux NULL sont différents : il faut une contrainte à part pour les suppressions.
            models.UniqueConstraint(fields=["slug"], condition=Q(groupe__isnull=True), name="suppression_unique"),
        ]

    def __str__(self):
        return f"{self.slug} retiré de {self.groupe or 'la plateforme'}"


class EtapeOuverte(models.Model):
    """En ouverture progressive : une étape que le prof a ouverte pour son groupe."""

    rattachement = models.ForeignKey(Rattachement, on_delete=models.CASCADE, related_name="ouvertures")
    cle_etape = models.CharField(max_length=60)
    ouverte_par = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    ouverte_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["rattachement", "cle_etape"], name="ouverture_unique")]


class Video(models.Model):
    """Lot 7 : une vidéo hébergée chez Bunny Stream, rattachée à un parcours.

    Dans un fragment : <div data-composant="video" data-video="<bunny_id>"></div>.
    """

    class Statut(models.TextChoices):
        ENVOI = "envoi", "En cours d'envoi"
        ENCODAGE = "encodage", "En cours d'encodage"
        PRETE = "prete", "Prête"
        ECHEC = "echec", "Échec"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    titre = models.CharField(max_length=200)
    parcours = models.ForeignKey(Parcours, null=True, blank=True, on_delete=models.SET_NULL, related_name="videos")
    bunny_id = models.CharField(max_length=64, unique=True)
    statut = models.CharField(max_length=10, choices=Statut.choices, default=Statut.ENVOI)
    duree_s = models.PositiveIntegerField(null=True, blank=True)
    cree_par = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    cree_le = models.DateTimeField(auto_now_add=True)
    prete_le = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-cree_le"]

    def __str__(self):
        return self.titre
