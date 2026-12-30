from django.contrib import admin
from django.contrib.admin.forms import AdminAuthenticationForm
from django.contrib.auth.admin import UserAdmin
from django.core.exceptions import PermissionDenied, ValidationError

from . import limites, totp
from .models import JournalAudit, SessionAppareil, Utilisateur


@admin.register(Utilisateur)
class UtilisateurAdmin(UserAdmin):
    ordering = ["nom", "prenom"]
    list_display = ["prenom", "nom", "telephone", "identifiant", "statut", "date_joined"]
    list_filter = ["statut", "is_staff"]
    search_fields = ["prenom", "nom", "telephone", "identifiant", "email"]
    fieldsets = [
        (None, {"fields": ["telephone", "identifiant", "password"]}),
        ("Identité", {"fields": ["prenom", "nom", "email", "etablissement_frequente", "niveau_declare", "telephone_parent"]}),
        ("Compte", {"fields": ["statut", "doit_changer_mot_de_passe", "cgu_acceptees_le", "dernier_groupe"]}),
        ("Droits", {"fields": ["is_active", "is_staff", "is_superuser", "groups", "user_permissions"]}),
    ]
    add_fieldsets = [(None, {"classes": ["wide"],
                             "fields": ["telephone", "identifiant", "prenom", "nom", "password1", "password2"]})]

    # Lot 41c : même règle que l'API (EstAdminAvecDoubleAuthentification), sinon on la contournerait par ici.
    def has_add_permission(self, request):
        return super().has_add_permission(request) and totp.active(request.user)

    def user_change_password(self, request, id, form_url=""):
        if not totp.active(request.user):
            raise PermissionDenied
        return super().user_change_password(request, id, form_url)


@admin.register(JournalAudit)
class JournalAuditAdmin(admin.ModelAdmin):
    list_display = ["cree_le", "acteur", "action", "cible"]
    list_filter = ["action"]

    def has_change_permission(self, request, obj=None):
        return False  # le journal ne se modifie pas

    def has_delete_permission(self, request, obj=None):
        return False


admin.site.register(SessionAppareil)


class ConnexionGestion(AdminAuthenticationForm):
    """Lot 41a : /gestion/login/ ne passe pas par l'API ; sans ceci, on y devinerait un mot de passe sans limite."""

    def clean(self):
        if not (self.cleaned_data.get("username") and self.cleaned_data.get("password")):
            return super().clean()      # rien à vérifier : ni un échec, ni une réussite
        essai = limites.Essai(self.request, self.cleaned_data["username"])
        try:
            essai.verifier()
        except limites.TropDEssais as e:
            raise ValidationError(str(e)) from None
        try:
            donnees = super().clean()
        except ValidationError:
            essai.echec()
            raise
        essai.reussite()
        return donnees


admin.site.login_form = ConnexionGestion
