"""Le périmètre de chaque compte, calculé côté serveur.

Toutes les vues passent par ces fonctions : un élève ne voit que les groupes où son
inscription est validée, un prof que les groupes où il enseigne, l'admin voit tout.
"""
from .models import Enseignement, Groupe, Inscription


def groupes_visibles(utilisateur):
    if not utilisateur.is_authenticated:
        return Groupe.objects.none()
    if utilisateur.est_admin:
        return Groupe.objects.filter(archive=False)
    if utilisateur.statut != utilisateur.Statut.ACTIF:
        return Groupe.objects.none()
    return Groupe.objects.filter(
        archive=False,
        inscriptions__utilisateur=utilisateur,
        inscriptions__statut=Inscription.Statut.VALIDEE,
    ).distinct()


def groupes_enseignes(utilisateur):
    """Groupes dont le compte peut voir les élèves et leur progression."""
    if utilisateur.est_admin:
        return Groupe.objects.filter(archive=False)
    return groupes_visibles(utilisateur).filter(
        inscriptions__utilisateur=utilisateur,
        inscriptions__role=Inscription.Role.PROF,
        inscriptions__statut=Inscription.Statut.VALIDEE,
    ).distinct()


def groupes_comme_eleve(utilisateur):
    """Les classes où le compte est inscrit comme élève (l'admin aussi, s'il s'est inscrit dans une classe)."""
    if not utilisateur.is_authenticated or not utilisateur.peut_utiliser:
        return Groupe.objects.none()
    return Groupe.objects.filter(
        archive=False,
        inscriptions__utilisateur=utilisateur,
        inscriptions__role=Inscription.Role.ELEVE,
        inscriptions__statut=Inscription.Statut.VALIDEE,
    ).distinct()


def matieres_enseignees(utilisateur, groupe):
    """Lot 19 : les matières (ids) que le compte enseigne dans ce groupe. None = toutes (l'admin)."""
    if utilisateur.est_admin:
        return None
    if not groupes_enseignes(utilisateur).filter(pk=groupe.pk).exists():
        return set()
    return set(Enseignement.objects.filter(utilisateur=utilisateur, groupe=groupe).values_list("matiere_id", flat=True))


def enseigne_matiere(utilisateur, groupe, matiere_id):
    m = matieres_enseignees(utilisateur, groupe)
    return m is None or matiere_id in m


def destination_apres_connexion(utilisateur):
    """Où envoyer le compte quand il se connecte.

    Renvoie un dictionnaire que l'application React traduit en écran.
    """
    if utilisateur.doit_changer_mot_de_passe:
        return {"type": "changer_mot_de_passe"}
    from comptes.totp import requise

    if requise(utilisateur):
        return {"type": "double_authentification"}
    if utilisateur.est_admin:
        return {"type": "admin"}
    if utilisateur.statut == utilisateur.Statut.EN_ATTENTE:
        return {"type": "attente"}
    if groupes_enseignes(utilisateur).exists():
        return {"type": "prof"}
    groupes = list(groupes_visibles(utilisateur))
    if not groupes:
        return {"type": "aucun_groupe"}
    if len(groupes) == 1:
        return {"type": "groupe", "groupe": str(groupes[0].id)}
    dernier = utilisateur.dernier_groupe_id
    if dernier and any(g.id == dernier for g in groupes):
        return {"type": "groupe", "groupe": str(dernier)}
    return {"type": "choix_groupe", "groupes": [str(g.id) for g in groupes]}
