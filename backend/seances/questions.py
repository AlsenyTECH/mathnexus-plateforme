"""Les questions d'élèves en liste : pour la vue « Aujourd'hui » (suivi/tableaux.py), le prof et l'élève."""
from django.db.models import Count, Q

from .conversations import etat, questions_du_prof
from .models import MessageQuestion


def titre_etape(parcours, cle):
    v = parcours.version_publiee()
    e = v.etapes.filter(cle=cle).first() if v else None
    return e.titre if e else cle


def resume(q):
    return {"id": str(q.id), "groupe": str(q.groupe_id), "classe": q.groupe.nom, "eleve": f"{q.eleve.prenom} {q.eleve.nom}",
            "parcours": q.parcours.slug, "parcours_titre": q.parcours.titre, "cle_etape": q.cle_etape,
            "etape_titre": titre_etape(q.parcours, q.cle_etape), "cible": q.cible, "cible_titre": q.cible_titre,
            "texte": q.texte, "etat": etat(q), "pour_prof": q.pour_prof, "cree_le": q.cree_le, "active_le": q.active_le,
            "non_lus": getattr(q, "non_lus", 0)}


def avec_non_lus(qs):
    """Réponses (prof ou hibou) que l'élève n'a pas encore ouvertes, la conversation la plus récente d'abord. L'ordre est
    écrit ici : Django ignore celui du modèle dès qu'une requête compte par groupe."""
    return qs.order_by("-active_le").annotate(non_lus=Count("messages", filter=Q(messages__lu_le__isnull=True) & ~Q(messages__auteur=MessageQuestion.Auteur.ELEVE)))


def lister(qs, maximum=50):
    return [resume(q) for q in qs.select_related("groupe", "eleve", "parcours")[:maximum]]


def questions_ouvertes_pour(utilisateur, groupe=None):
    """Celles qui attendent une réponse du prof, les plus anciennes d'abord."""
    qs = questions_du_prof(utilisateur).filter(attend_prof=True)
    if groupe is not None:
        qs = qs.filter(groupe=groupe)
    return lister(qs.order_by("active_le"))
