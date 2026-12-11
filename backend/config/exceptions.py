"""Messages d'erreur de l'API en français (lot 22).

`get_object_or_404` lève « No Etape matches the given query. » : on ne montre jamais ce texte (anglais, et qui nomme
une table) ; l'élève lit « Cette page n'existe pas ou ne t'est pas ouverte. ». Le statut reste 404 (règle d'accès :
on ne révèle pas l'existence).

Lot 25 : « pas connecté » (NotAuthenticated) porte le code `non_connecte`, que le client (api/client.ts) reconnaît.
"""
from django.http import Http404
from rest_framework import exceptions
from rest_framework.views import exception_handler

INTROUVABLE = "Cette page n'existe pas ou ne t'est pas ouverte."


NON_CONNECTE = "Tu n'es plus connecté : reconnecte-toi."


def gestionnaire(exc, context):
    if isinstance(exc, Http404):
        exc = exceptions.NotFound(INTROUVABLE)
    reponse = exception_handler(exc, context)
    if isinstance(exc, exceptions.NotAuthenticated) and reponse is not None:
        # Lot 25 : la session a disparu (expirée, fermée depuis un autre appareil) ; le statut reste 403 (DRF, sessions
        # sans en-tête WWW-Authenticate), le code permet à l'application de renvoyer vers la connexion.
        reponse.data = {"detail": NON_CONNECTE, "code": "non_connecte"}
    return reponse
