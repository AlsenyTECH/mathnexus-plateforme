"""Lot 41a : l'adresse IP de la personne, au même endroit pour le journal d'audit et pour toutes les limites.

En production, chaque requête passe par Caddy : `REMOTE_ADDR` est l'adresse de Caddy, la même pour tout le monde.
Caddy ajoute l'adresse de la personne à la FIN de `X-Forwarded-For` ; ce qui se trouve avant vient du client, qui
peut y écrire n'importe quoi. On lit donc la dernière valeur, jamais la première. Le nombre de mandataires
(`NUM_PROXIES` : 1 en production, 0 en local) est le réglage que DRF utilise déjà pour ses propres limites.
L'API n'est joignable que par Caddy (aucun port publié, `deploiement/tests/test_compose.py`).
"""
import ipaddress

from rest_framework.throttling import BaseThrottle


def adresse_client(request):
    adresse = BaseThrottle().get_ident(request)
    try:
        return str(ipaddress.ip_address(adresse))
    except ValueError:
        # En-tête vide ou illisible : l'adresse de la connexion, toujours vraie (PostgreSQL refuserait le reste).
        return request.META.get("REMOTE_ADDR")
