from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import BasePermission

from . import totp


class EstConnecteEtActif(BasePermission):
    """Par défaut : connecté, et compte ni suspendu ni archivé."""

    message = "Connexion requise."

    def has_permission(self, request, view):
        u = request.user
        return bool(u and u.is_authenticated and u.peut_utiliser)


class EstAdmin(BasePermission):
    message = "Réservé à l'administration."

    def has_permission(self, request, view):
        u = request.user
        return bool(u and u.is_authenticated and u.peut_utiliser and u.est_admin)


class EstAdminAvecDoubleAuthentification(EstAdmin):
    """Lot 41c : pour créer un compte sans téléphone ou redonner un mot de passe.

    Ces deux actions donnent accès au compte d'un élève, souvent mineur : le mot de passe de l'admin ne suffit pas, même
    quand `TOTP_OBLIGATOIRE` est éteint. Que la session ait bien donné son code est vérifié par `totp.Middleware`.
    """

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        if not totp.active(request.user):
            raise PermissionDenied({"detail": totp.A_ACTIVER, "code": "totp_requis"})
        return True
