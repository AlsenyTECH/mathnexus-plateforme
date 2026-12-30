"""Lot 41a : un mot de passe provisoire vaut 7 jours et n'ouvre que la page pour le changer.

L'admin le connaît et il a voyagé (WhatsApp, papier) : tant que la personne n'a pas choisi le sien, son compte ne
doit rien montrer. Avant ce lot, seul l'écran l'imposait ; en appelant l'API directement, on passait à côté.

Un middleware plutôt qu'une permission par vue : plusieurs vues remplacent les permissions par défaut (`EstAdmin`,
`AllowAny`…), et une vue ajoutée demain pourrait l'oublier. Ici, tout est fermé sauf la liste ci-dessous.
"""
from django.http import HttpResponseRedirect, JsonResponse

CHEMINS_LIBRES = ("/api/auth/", "/api/moi/mot-de-passe/", "/api/sante/", "/api/erreurs-client/")
CHEMIN_EXACT = "/api/moi/"      # « qui suis-je ? », sans ouvrir /api/moi/groupe-courant/ et les autres
PERIME = ("Ce mot de passe provisoire n’est plus valable : il durait 7 jours. Touche « Mot de passe oublié » "
          "pour en demander un nouveau.")


class Middleware:
    """Placé après la double authentification : une session sans code est d'abord fermée."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        u = getattr(request, "user", None)
        if u is not None and u.is_authenticated and u.doit_changer_mot_de_passe:
            chemin = request.path
            if chemin.startswith("/gestion/"):
                return HttpResponseRedirect("/mot-de-passe")
            if chemin.startswith("/api/") and chemin != CHEMIN_EXACT and not chemin.startswith(CHEMINS_LIBRES):
                return JsonResponse({"detail": "Choisis d’abord ton mot de passe.", "code": "mot_de_passe_a_changer"},
                                    status=403)
        return self.get_response(request)
