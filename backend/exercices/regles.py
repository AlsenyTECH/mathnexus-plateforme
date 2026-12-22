"""Les règles des exercices suivis : ce qu'on montre avant et après la réponse, la correction, les révisions."""
from datetime import timedelta

from django.utils import timezone

from .models import Exercice, ReponseExercice, Revision

INTERVALLES_JOURS = (1, 3, 7, 30)   # après 1, 2, 3, 4 réussites de suite
MAITRISE = len(INTERVALLES_JOURS)


class ReponseInvalide(ValueError):
    pass


def enonce_public(x):
    """Ce que l'élève voit AVANT d'avoir répondu : jamais la bonne réponse, les retours, le barème ni la correction."""
    r = x.reponse
    if x.type == Exercice.Type.CHOIX:
        reponse = {"type": "choix", "choix": [c["texte"] for c in r["choix"]]}
    elif x.type == Exercice.Type.NOMBRE:
        reponse = {"type": "nombre", "unite": r.get("unite", "")}
    elif x.type == Exercice.Type.CONSTRUCTION:
        reponse = {"type": "construction", "construction": r["construction"]}
    else:
        reponse = {"type": "redaction"}
    return {
        "cle": x.cle, "titre": x.titre, "enonce": x.enonce, "niveau": x.niveau, "savoir_faire": x.savoir_faire,
        "source": x.source, "figure": x.figure, "nombre_indices": len(x.indices), "reponse": reponse,
    }


def lire_nombre(brut):
    """« 2,5 », « -3 », « 5/2 », 1.25 → nombre ; sinon ReponseInvalide. La virgule française est acceptée."""
    if isinstance(brut, bool):
        raise ReponseInvalide("Écris un nombre.")
    if isinstance(brut, (int, float)):
        valeur = float(brut)
    elif isinstance(brut, str) and len(brut) <= 30:
        # Lot 40 : une fraction (« 5/2 ») est une réponse normale au collège ; une seule barre, pas de division par zéro.
        haut, barre, bas = brut.replace(" ", "").replace(",", ".").replace("−", "-").partition("/")
        try:
            valeur = float(haut)
            if barre:
                valeur /= float(bas)
        except (ValueError, ZeroDivisionError):
            raise ReponseInvalide("Écris un nombre, par exemple 2,5 ou 5/2.")
    else:
        raise ReponseInvalide("Écris un nombre.")
    if valeur != valeur or abs(valeur) > 1e12:
        raise ReponseInvalide("Écris un nombre.")
    return valeur


def corriger(x, corps):
    """(donnée gardée, juste ou None) à partir de ce qu'envoie le navigateur. Lève ReponseInvalide."""
    r = x.reponse
    if x.type == Exercice.Type.CHOIX:
        choix = corps.get("choix")
        if isinstance(choix, bool) or not isinstance(choix, int) or not 0 <= choix < len(r["choix"]):
            raise ReponseInvalide("Choisis une des réponses proposées.")
        return choix, r["choix"][choix]["juste"]
    if x.type == Exercice.Type.NOMBRE:
        valeur = lire_nombre(corps.get("nombre"))
        return valeur, abs(valeur - r["valeur"]) <= r.get("tolerance", 0) + 1e-9
    if x.type == Exercice.Type.CONSTRUCTION:
        # La figure est vérifiée dans le navigateur (rien de secret : c'est de l'entraînement) ; il dit si elle est juste.
        if not isinstance(corps.get("reussie"), bool):
            raise ReponseInvalide("Vérifie d'abord ta construction.")
        return None, corps["reussie"]
    if corps.get("fait") is not True:
        raise ReponseInvalide("Rédige ta réponse sur ta feuille, puis dis que tu as fini.")
    return None, None   # rédaction : l'élève s'évalue ensuite au barème


def correction(x, reponse=None):
    """Ce qu'on montre APRÈS la réponse : la bonne réponse, le retour du choix fait, le barème, la correction."""
    r = x.reponse
    detail = {"correction": x.correction, "indices": x.indices}
    if x.type == Exercice.Type.CHOIX:
        detail["bonne"] = next(i for i, c in enumerate(r["choix"]) if c["juste"])
        detail["retours"] = [c.get("retour", "") for c in r["choix"]]
    elif x.type == Exercice.Type.NOMBRE:
        detail["valeur"] = r["valeur"]
    elif x.type == Exercice.Type.REDACTION:
        detail["bareme"] = r["bareme"]
    if reponse is not None:
        detail.update({"donnee": reponse.donnee, "juste": reponse.juste, "auto": reponse.auto or None,
                       "repondu_le": reponse.cree_le})
    return detail


def noter_revision(utilisateur, groupe, parcours, cle, juste, maintenant=None):
    """Raté : l'exercice revient demain. Réussi alors qu'il était à revoir : il s'éloigne, puis il est maîtrisé."""
    maintenant = maintenant or timezone.now()
    revision = Revision.objects.filter(utilisateur=utilisateur, parcours=parcours, cle_exercice=cle).first()
    if not juste:
        if revision is None:
            revision = Revision(utilisateur=utilisateur, groupe=groupe, parcours=parcours, cle_exercice=cle, ajoutee_le=maintenant)
        revision.groupe, revision.reussites_de_suite, revision.maitrisee_le = groupe, 0, None
        revision.a_revoir_le = maintenant + timedelta(days=INTERVALLES_JOURS[0])
        revision.save()
    elif revision is not None and revision.maitrisee_le is None:
        revision.reussites_de_suite += 1
        if revision.reussites_de_suite >= MAITRISE:
            revision.maitrisee_le = maintenant
        else:
            revision.a_revoir_le = maintenant + timedelta(days=INTERVALLES_JOURS[revision.reussites_de_suite])
        revision.save()
    return revision


def nombre_a_revoir(utilisateur, groupe, maintenant=None):
    """Combien d'exercices sont à refaire aujourd'hui dans cette classe (séance du jour)."""
    return Revision.objects.filter(
        utilisateur=utilisateur, groupe=groupe, maitrisee_le__isnull=True, a_revoir_le__lte=maintenant or timezone.now()
    ).count()


def derniere_reponse(utilisateur, parcours, cle):
    return ReponseExercice.objects.filter(utilisateur=utilisateur, parcours=parcours, cle_exercice=cle).first()
