"""Lot 50 : les règles des conversations (question d'un élève sur une leçon), sans HTTP.

Deux drapeaux disent où en est une question : `pour_prof` (le prof l'a reçue) et `attend_prof` (à lui de répondre).
L'élève, lui, voit un seul mot : en attente, répondu, compris, close.
"""
from datetime import timedelta

from django.db import transaction
from django.db.models import Exists, OuterRef, Q
from django.utils import timezone

from devoirs import fichiers
from exercices.models import Exercice
from exercices.regles import derniere_reponse
from organisations.acces import groupes_comme_eleve, groupes_enseignes
from organisations.models import Enseignement

from .models import MessageQuestion, PieceQuestion, QuestionEleve
from .reperes import reperes

Auteur = MessageQuestion.Auteur
HIBOU_PATIENCE = timedelta(minutes=3)       # au-delà, on ne fait plus attendre l'élève : il peut réessayer
VOCAL_GARDE = timedelta(days=183)           # un vocal est effacé six mois après la fin de la question…
VOCAL_GARDE_MAX = timedelta(days=365)       # … et au plus tard un an après, même si personne ne l'a close
VOCAL_EFFACE = "(message vocal effacé)"


# --- Qui voit quoi --------------------------------------------------------------------------------------------------

def questions_de_l_eleve(utilisateur):
    return QuestionEleve.objects.filter(eleve=utilisateur, groupe__in=groupes_comme_eleve(utilisateur))


def questions_du_prof(utilisateur):
    """Les questions des classes du prof, dans SES matières (lot 19) ; l'admin les voit toutes."""
    qs = QuestionEleve.objects.filter(groupe__in=groupes_enseignes(utilisateur))
    if utilisateur.est_admin:
        return qs
    return qs.filter(Exists(Enseignement.objects.filter(
        utilisateur=utilisateur, groupe=OuterRef("groupe"), matiere=OuterRef("parcours__matiere"))))


# --- Le contexte ----------------------------------------------------------------------------------------------------

def reperes_de(etape):
    """Les repères d'une étape. Pour un exercice suivi, le passage est son énoncé (jamais sa correction)."""
    suivis = {x.cle: x for x in Exercice.objects.filter(etape=etape)}
    liste = reperes(etape.html, {cle: x.titre for cle, x in suivis.items()})
    for r in liste:
        if r["cle"]:
            r["extrait"] = suivis[r["cle"]].enonce if r["cle"] in suivis else ""
    return liste


def repere_actuel(question, etape):
    """Le numéro du repère dans la version d'aujourd'hui (0 si la leçon a changé) : « Voir dans la leçon » y descend."""
    if question.cible == QuestionEleve.Cible.LECON:
        return 0
    for r in reperes_de(etape):
        if r["type"] == question.cible and r["cle"] == question.cible_cle and (r["cle"] or r["titre"] == question.cible_titre):
            return r["n"]
    return 0


def exercice_vise(question):
    if question.cible != QuestionEleve.Cible.EXERCICE or not question.cible_cle:
        return None
    version = question.parcours.version_publiee()
    return version and Exercice.objects.filter(version=version, cle=question.cible_cle).first()


def reponse_lisible(exercice, eleve, parcours):
    """Ce que l'élève a répondu à l'exercice suivi, en clair ; None s'il n'a pas encore répondu."""
    r = derniere_reponse(eleve, parcours, exercice.cle)
    if r is None:
        return None
    texte, donnee = "", r.donnee
    if exercice.type == Exercice.Type.CHOIX and isinstance(donnee, int) and 0 <= donnee < len(exercice.reponse["choix"]):
        texte = exercice.reponse["choix"][donnee]["texte"]
    elif exercice.type == Exercice.Type.NOMBRE and donnee is not None:
        texte = f"{donnee:g}".replace(".", ",")
    elif exercice.type == Exercice.Type.PROGRAMME and isinstance(donnee, dict):
        texte = str(donnee.get("code", ""))
    elif r.auto:
        texte = r.get_auto_display()
    return {"texte": texte, "juste": r.juste, "le": r.cree_le}


# --- Écrire ---------------------------------------------------------------------------------------------------------

def _joindre(message, pieces):
    for type_, donnees, mime, duree in pieces:
        fichiers.creer(PieceQuestion, donnees, message=message, type=type_, type_mime=mime, duree_s=duree)


@transaction.atomic
def creer(eleve, groupe, parcours, etape, *, repere=0, texte="", pieces=(), pour_prof=True):
    """Pose la question avec son contexte. `repere` : un numéro de reperes_de, 0 pour toute la leçon."""
    champs = {}
    if repere:
        r = next((x for x in reperes_de(etape) if x["n"] == repere), None)
        if r is not None:   # la leçon a changé pendant que l'élève lisait : la question vaut alors pour toute la leçon
            champs = {"cible": r["type"], "cible_cle": r["cle"], "cible_titre": r["titre"], "extrait": r["extrait"]}
    q = QuestionEleve.objects.create(eleve=eleve, groupe=groupe, parcours=parcours, cle_etape=etape.cle, texte=texte,
                                     pour_prof=pour_prof, attend_prof=pour_prof, **champs)
    _joindre(MessageQuestion.objects.create(question=q, auteur=Auteur.ELEVE, par=eleve, texte=texte), pieces)
    return q


@transaction.atomic
def ajouter(question, auteur, par, texte, pieces=(), *, pour_prof=True):
    """Un message de plus. L'élève qui écrit rouvre la question ; le prof qui répond la sort de sa liste."""
    m = MessageQuestion.objects.create(question=question, auteur=auteur, par=par, texte=texte)
    _joindre(m, pieces)
    question.active_le = m.cree_le
    if auteur == Auteur.ELEVE:
        question.comprise_le = question.resolue_le = None
        if pour_prof:
            question.pour_prof = question.attend_prof = True
    elif auteur == Auteur.PROF:
        question.pour_prof, question.attend_prof = True, False
    question.save()
    return m


def clore(question, *, comprise=False):
    maintenant = timezone.now()
    question.resolue_le, question.attend_prof = maintenant, False
    if comprise:
        question.comprise_le = maintenant
    question.save(update_fields=["resolue_le", "comprise_le", "attend_prof"])


def rouvrir(question):
    question.resolue_le = question.comprise_le = None
    question.pour_prof = question.attend_prof = True
    question.save(update_fields=["resolue_le", "comprise_le", "pour_prof", "attend_prof"])


def effacer_vieux_vocaux(maintenant=None):
    """Des voix de mineurs : on ne les garde pas plus que nécessaire. Le texte de la conversation reste."""
    maintenant = maintenant or timezone.now()
    vieux = PieceQuestion.objects.filter(type=PieceQuestion.Type.VOCAL).filter(
        Q(message__question__resolue_le__lt=maintenant - VOCAL_GARDE) | Q(cree_le__lt=maintenant - VOCAL_GARDE_MAX))
    messages = list(vieux.values_list("message_id", flat=True))
    n = len(messages)
    MessageQuestion.objects.filter(pk__in=messages, texte="").update(texte=VOCAL_EFFACE)
    for p in PieceQuestion.objects.filter(message_id__in=messages, type=PieceQuestion.Type.VOCAL):
        p.delete()
    return n


# --- Lire -----------------------------------------------------------------------------------------------------------

def hibou_reflechit(question, maintenant=None):
    return bool(question.hibou_etat == QuestionEleve.Hibou.REFLECHIT and question.hibou_depuis
                and (maintenant or timezone.now()) - question.hibou_depuis < HIBOU_PATIENCE)


def etat(question):
    if question.comprise_le:
        return "compris"
    if question.resolue_le:
        return "close"
    if question.attend_prof:
        return "attente"
    if hibou_reflechit(question):
        return "hibou"
    return "repondu"


def message_en_json(m):
    return {"id": str(m.id), "auteur": m.auteur, "texte": m.texte, "cree_le": m.cree_le, "fausse": m.fausse,
            "pieces": [{"id": str(p.id), "type": p.type, "duree_s": p.duree_s, "url": f"/api/pieces-question/{p.id}/"}
                       for p in m.pieces.all()]}
