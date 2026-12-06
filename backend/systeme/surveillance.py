"""Suivi des erreurs (lot 1g) : Sentry, offre gratuite, seulement si SENTRY_DSN est défini.

Rien de personnel ne part : ni cookies, ni corps de requête, ni en-têtes, ni paramètres d'adresse (un code de
classe ou un jeton peut s'y trouver), ni téléphone ; de l'utilisateur on ne garde que l'identifiant interne.
"""


def nettoyer_evenement(evenement, _indice):
    requete = evenement.get("request")
    if isinstance(requete, dict):
        url = str(requete.get("url", "")).split("?", 1)[0]
        evenement["request"] = {"url": url} if url else {}
    utilisateur = evenement.get("user")
    if isinstance(utilisateur, dict):
        evenement["user"] = {"id": utilisateur["id"]} if "id" in utilisateur else {}
    return evenement


def configurer_sentry(dsn, environnement="production"):
    """Branche Sentry si une adresse (DSN) est donnée. Renvoie True si c'est fait."""
    if not dsn:
        return False
    import sentry_sdk

    sentry_sdk.init(
        dsn=dsn,
        environment=environnement,
        send_default_pii=False,
        traces_sample_rate=0,  # pas de mesure des performances (quota gratuit gardé pour les erreurs)
        before_send=nettoyer_evenement,
    )
    return True
