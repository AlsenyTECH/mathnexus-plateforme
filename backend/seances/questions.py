"""Questions des élèves ouvertes, pour la vue « Aujourd'hui » (suivi/tableaux.py)."""
from organisations.acces import groupes_enseignes

from .models import QuestionEleve


def titre_etape(parcours, cle):
    v = parcours.version_publiee()
    e = v.etapes.filter(cle=cle).first() if v else None
    return e.titre if e else cle


def resume(q):
    return {"id": str(q.id), "groupe": str(q.groupe_id), "classe": q.groupe.nom, "eleve": f"{q.eleve.prenom} {q.eleve.nom}",
            "parcours": q.parcours.slug, "cle_etape": q.cle_etape, "etape_titre": titre_etape(q.parcours, q.cle_etape),
            "texte": q.texte, "cree_le": q.cree_le}


def questions_ouvertes_pour(utilisateur, groupe=None):
    qs = QuestionEleve.objects.filter(groupe__in=groupes_enseignes(utilisateur), resolue_le__isnull=True)
    if groupe is not None:
        qs = qs.filter(groupe=groupe)
    return [resume(q) for q in qs.select_related("groupe", "eleve", "parcours")[:50]]
