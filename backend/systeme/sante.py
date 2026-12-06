"""État de santé (lot 1g) : base, cache (Redis en production), place sur le disque des fichiers."""
import shutil
import uuid

from django.conf import settings
from django.core.cache import cache
from django.db import connection

SEUIL_DISQUE = 1024 ** 3  # 1 Gio, comme le refus 507 des envois de photos (lot 1c)


def verifier_base():
    with connection.cursor() as curseur:
        curseur.execute("SELECT 1")
        curseur.fetchone()


def verifier_cache():
    cle = f"sante:{uuid.uuid4().hex}"
    cache.set(cle, "1", 10)
    if cache.get(cle) != "1":
        raise RuntimeError("cache illisible")
    cache.delete(cle)


def octets_libres():
    from pathlib import Path

    dossier = Path(settings.FICHIERS_RACINE)
    while not dossier.exists() and dossier != dossier.parent:
        dossier = dossier.parent
    return shutil.disk_usage(dossier).free


def verifier_disque():
    if octets_libres() < SEUIL_DISQUE:
        raise RuntimeError("disque presque plein")


def etat():
    """{'etat', 'base', 'cache', 'disque'} : chaque partie « ok » ou « erreur », sans détail."""
    resultat = {}
    for nom, verifier in (("base", verifier_base), ("cache", verifier_cache), ("disque", verifier_disque)):
        try:
            verifier()
            resultat[nom] = "ok"
        except Exception:  # noqa: BLE001 — on ne dit jamais pourquoi à l'extérieur
            resultat[nom] = "erreur"
    resultat = {"etat": "ok" if all(v == "ok" for v in resultat.values()) else "erreur", **resultat}
    return resultat
