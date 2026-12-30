"""L'appel au fournisseur d'IA (API Messages d'Anthropic), avec urllib : aucune dépendance.

Ce qui part : la consigne du devoir, le barème, le texte et les photos de la copie. Ce qui ne part JAMAIS : le nom,
le téléphone, la classe ou l'identifiant de l'élève. (Si l'élève a écrit son nom sur sa copie, il est sur la photo :
c'est dit dans l'accord demandé aux parents.)

Réglages (fichier .env du serveur) : IA_ACTIVE=1, IA_CLE, IA_MODELE ; IA_URL et IA_PAR_JOUR ont une valeur par défaut.
"""
import base64
import json
import urllib.error
import urllib.request

from django.conf import settings

DELAI_S = 25          # sous le délai de gunicorn : le prof attend la réponse à l'écran
PHOTOS_MAX = 6
CONSIGNES = (
    "Tu aides un professeur de mathématiques ou de sciences à corriger la copie manuscrite d'un élève. "
    "Tu proposes, il décide. Lis la copie, puis réponds UNIQUEMENT par un objet JSON de la forme "
    '{"points": [nombre par ligne du barème, dans l\'ordre], "commentaire": "2 à 4 phrases adressées à l\'élève, '
    'en français, en le tutoyant : ce qui est réussi, puis ce qu\'il doit reprendre", "erreurs": ["une erreur précise '
    'par entrée, avec l\'endroit de la copie"], "illisible": true ou false}. '
    "Ne donne jamais plus que les points de la ligne. Si un passage est illisible, ne devine pas : mets 0 pour la "
    "ligne concernée, dis-le dans erreurs et mets illisible à true. N'écris rien en dehors du JSON."
)


class IAIndisponible(Exception):
    """Le fournisseur n'a pas répondu, ou sa réponse n'est pas exploitable. Le message est montré au prof."""


def active():
    return bool(settings.IA_ACTIVE and settings.IA_CLE and settings.IA_MODELE)


def construire_demande(consigne, bareme, texte, photos):
    """Le corps de la requête (fonction pure : c'est elle que les tests relisent pour vérifier ce qui part)."""
    lignes = "\n".join(f"{i}. {ligne.get('intitule', '')} — {ligne.get('points', 0)} point(s)" for i, ligne in enumerate(bareme, 1))
    contenu = [{"type": "text", "text": f"Consigne du devoir :\n{consigne or '(aucune)'}\n\nBarème :\n{lignes}\n\n"
                                        f"Texte saisi par l'élève :\n{texte or '(aucun)'}\n\nPhotos de la copie :"}]
    for mime, donnees in photos[:PHOTOS_MAX]:
        contenu.append({"type": "image", "source": {"type": "base64", "media_type": mime,
                                                    "data": base64.b64encode(donnees).decode("ascii")}})
    return {"model": settings.IA_MODELE, "max_tokens": 1200, "system": CONSIGNES,
            "messages": [{"role": "user", "content": contenu}]}


def lire_reponse(brut, bareme):
    """Valide la réponse du fournisseur : des points par ligne, plafonnés au barème. Lève IAIndisponible sinon."""
    try:
        texte = "".join(b.get("text", "") for b in brut["content"] if b.get("type") == "text")
        d = json.loads(texte[texte.index("{"):texte.rindex("}") + 1])
        points = d["points"]
        if not isinstance(points, list) or len(points) != len(bareme):
            raise ValueError("points")
        propres = []
        for p, ligne in zip(points, bareme):
            if isinstance(p, bool) or not isinstance(p, (int, float)):
                raise ValueError("points")
            propres.append(round(min(max(float(p), 0.0), float(ligne.get("points", 0))) * 4) / 4)
        return {
            "points": propres, "commentaire": str(d.get("commentaire", ""))[:2000],
            "erreurs": [str(e)[:300] for e in d.get("erreurs", []) if isinstance(e, str)][:12],
            "illisible": d.get("illisible") is True,
        }, brut.get("usage", {})
    except (KeyError, ValueError, TypeError, AttributeError):
        raise IAIndisponible("La réponse de l'IA n'est pas exploitable. Réessaie, ou corrige sans elle.")


def envoyer(corps, delai=DELAI_S):
    """Le seul endroit qui parle au fournisseur (remplacé dans les tests)."""
    requete = urllib.request.Request(
        settings.IA_URL, data=json.dumps(corps).encode(), method="POST",
        headers={"content-type": "application/json", "x-api-key": settings.IA_CLE, "anthropic-version": "2023-06-01"},
    )
    try:
        with urllib.request.urlopen(requete, timeout=delai) as reponse:  # noqa: S310 (adresse fixée par le réglage)
            return json.loads(reponse.read().decode())
    except (urllib.error.URLError, TimeoutError, ValueError):
        raise IAIndisponible("L'IA ne répond pas pour le moment. Réessaie plus tard, ou corrige sans elle.")


def proposer(consigne, bareme, texte, photos):
    return lire_reponse(envoyer(construire_demande(consigne, bareme, texte, photos)), bareme)
