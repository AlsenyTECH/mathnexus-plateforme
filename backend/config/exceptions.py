"""Messages d'erreur de l'API en français (lot 22).

`get_object_or_404` lève « No Etape matches the given query. » : on ne montre jamais ce texte (anglais, et qui nomme
une table) ; l'élève lit « Cette page n'existe pas ou ne t'est pas ouverte. ». Le statut reste 404 (règle d'accès :
on ne révèle pas l'existence).
"""
from django.http import Http404
from rest_framework import exceptions
from rest_framework.views import exception_handler

INTROUVABLE = "Cette page n'existe pas ou ne t'est pas ouverte."


def gestionnaire(exc, context):
    if isinstance(exc, Http404):
        exc = exceptions.NotFound(INTROUVABLE)
    return exception_handler(exc, context)
