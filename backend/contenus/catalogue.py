"""Catalogue « Mes cours » (lot 13) : thème, niveau et couverture des parcours.

Les paquets au format 3 les apportent eux-mêmes. Pour les 14 parcours préchargés (paquets au format 1 ou 2,
construits avant le format 3), les valeurs sont ici ; `appliquer_catalogue_initial` (lancée par
`preparer_pilote` à chaque démarrage) ne les pose que sur un parcours qui n'a pas encore de thème : un thème
venu d'un paquet au format 3, ou changé dans l'admin, n'est jamais écrasé. Couleurs vérifiées : symbole blanc
lisible (contraste ≥ 4,5:1).
"""
import hashlib

from .models import Parcours

CATALOGUE_INITIAL = {
    # Parcours prépa (ECG1)
    "prepa-algebre-lineaire": {"theme": "Algèbre", "niveau": "ECG1", "symbole": "A·X = B", "couleur": "#1c3bb0"},
    "prepa-limites-suites": {"theme": "Analyse", "niveau": "ECG1", "symbole": "lim uₙ", "couleur": "#2a55c4"},
    "prepa-suites-fonctions": {"theme": "Analyse", "niveau": "ECG1", "symbole": "uₙ₊₁", "couleur": "#12408f"},
    # Terminale S2
    "nombres-complexes": {"theme": "Nombres complexes et géométrie", "niveau": "Terminale", "symbole": "z = a + ib", "couleur": "#0f6e78"},
    "etude-de-fonction": {"theme": "Analyse", "niveau": "Terminale", "symbole": "f′(x)", "couleur": "#12408f"},
    "physique-p1-cinematique": {"theme": "Mécanique", "niveau": "Terminale", "symbole": "v = dx/dt", "couleur": "#b4530c"},
    "physique-p2-dynamique": {"theme": "Mécanique", "niveau": "Terminale", "symbole": "ΣF = ma", "couleur": "#9c4609"},
    # M1 MCS
    "complexite-algorithmes": {"theme": "Algorithmique", "niveau": "M1", "symbole": "O(n log n)", "couleur": "#5a35a0"},
    "mcs-fondements-niveau-0": {"theme": "Fondements", "niveau": "M1", "symbole": "∀ ∃ ⇒", "couleur": "#3d4fa8"},
    "mcs-fondements-niveau-1": {"theme": "Fondements", "niveau": "M1", "symbole": "ℤ/nℤ", "couleur": "#3d4fa8"},
    "mcs-fondements-niveau-2": {"theme": "Fondements", "niveau": "M1", "symbole": "A[X]", "couleur": "#3d4fa8"},
    "mcs-fondements-niveau-3": {"theme": "Fondements", "niveau": "M1", "symbole": "𝔽_q", "couleur": "#3d4fa8"},
    "mcs-fondements-niveau-4": {"theme": "Fondements", "niveau": "M1", "symbole": "∮", "couleur": "#3d4fa8"},
    "reseaux-securite-s2": {"theme": "Réseau et sécurité", "niveau": "M1", "symbole": "TLS 1.3", "couleur": "#14606a"},
}

# Tuiles par défaut (parcours sans couverture) : couleurs de la maquette, toutes lisibles avec du blanc.
PALETTE = ["#1c3bb0", "#0f6e78", "#6a3fb5", "#b4530c", "#12408f", "#14606a", "#5a35a0", "#3d4fa8"]


def couverture_par_defaut(titre: str) -> dict:
    """Une tuile stable pour un parcours sans couverture : initiales du titre, couleur tirée de son nom."""
    mots = [m for m in titre.replace("—", " ").split() if m[:1].isalnum()]
    symbole = "".join(m[0] for m in mots[:2]).upper() or "Mn"
    indice = int(hashlib.sha256(titre.encode()).hexdigest(), 16) % len(PALETTE)
    return {"symbole": symbole, "couleur": PALETTE[indice]}


def couverture(parcours: Parcours) -> dict:
    if parcours.couverture_symbole and parcours.couverture_couleur:
        return {"symbole": parcours.couverture_symbole, "couleur": parcours.couverture_couleur}
    return couverture_par_defaut(parcours.titre)


def appliquer_catalogue_initial() -> int:
    """Pose thème, niveau et couverture sur les parcours préchargés qui n'ont pas encore de thème."""
    n = 0
    for p in Parcours.objects.filter(slug__in=CATALOGUE_INITIAL, theme=""):
        v = CATALOGUE_INITIAL[p.slug]
        p.theme, p.niveau = v["theme"], v["niveau"]
        if not p.couverture_symbole:
            p.couverture_symbole, p.couverture_couleur = v["symbole"], v["couleur"]
        p.save(update_fields=["theme", "niveau", "couverture_symbole", "couverture_couleur"])
        n += 1
    return n
