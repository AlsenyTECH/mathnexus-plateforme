from django.db import transaction
from django.db.models import Count
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from comptes.models import JournalAudit
from comptes.permissions import EstAdmin
from organisations.acces import groupes_enseignes, groupes_visibles
from organisations.models import Groupe
from progression.models import Progression

from .acces import est_prof_ou_admin, etat_etape, rattachements_lisibles, travail_enregistre
from .importation import PaquetDejaImporte, ParcoursSupprime, importer_paquet
from .catalogue import couverture
from .models import Etape, EtapeOuverte, Parcours, Rattachement, Retrait, VersionParcours
from .paquet import PaquetInvalide
from .permissions import EstAdminOuCleDeploiement, cle_de_deploiement_valide
from .suppression import ce_qui_sera_perdu, supprimer_parcours

def figures_etape(etape):
    """Format 4 : les graphiques et constructions d'une étape, par clé. Rien de secret : ce sont des dessins."""
    return {f.cle: {"genre": f.genre, "donnees": f.donnees} for f in etape.figures.all()}


# --- Administration des contenus ----------------------------------------------------


def _resume_version(v):
    return {
        "id": str(v.id), "parcours": v.parcours.slug, "parcours_titre": v.parcours.titre,  # titre : lot 24
        "numero": v.numero, "statut": v.statut, "importee_le": v.importee_le, "publiee_le": v.publiee_le, "relecture_le": v.relecture_le,
        "nombre_etapes": v.etapes.count(),
    }


def changements(v):
    """Lot 21 : ce qui change par rapport à la version publiée (étapes ajoutées, retirées, modifiées ; évaluations)."""
    publiee = v.parcours.version_publiee()
    if publiee is None or publiee.pk == v.pk:
        return None
    avant = {e.cle: e for e in publiee.etapes.all()}
    apres = {e.cle: e for e in v.etapes.all()}
    from evaluations.models import Evaluation

    ev_avant = set(Evaluation.objects.filter(version=publiee).values_list("cle", flat=True))
    ev_apres = set(Evaluation.objects.filter(version=v).values_list("cle", flat=True))
    return {
        "depuis": publiee.numero,
        "ajoutees": [{"cle": c, "titre": apres[c].titre} for c in apres if c not in avant],
        "retirees": [{"cle": c, "titre": avant[c].titre} for c in avant if c not in apres],
        "modifiees": [{"cle": c, "titre": apres[c].titre} for c in apres
                      if c in avant and (apres[c].html != avant[c].html or apres[c].titre != avant[c].titre)],
        "evaluations_ajoutees": sorted(ev_apres - ev_avant),
        "evaluations_retirees": sorted(ev_avant - ev_apres),
    }


class ImporterPaquet(APIView):
    """Reçoit un paquet du moteur (clé de déploiement) ou de l'admin, et crée une version en brouillon."""

    permission_classes = [EstAdminOuCleDeploiement]

    def post(self, request):
        fichier = request.FILES.get("paquet")
        if fichier is None:
            return Response({"paquet": "Fichier « paquet » manquant."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            version = importer_paquet(fichier.read(), par=request.user, automatique=cle_de_deploiement_valide(request))
        except PaquetInvalide as e:
            return Response({"detail": "Paquet refusé.", "problemes": e.problemes}, status=status.HTTP_400_BAD_REQUEST)
        except PaquetDejaImporte as e:
            return Response({"detail": str(e), "version": _resume_version(e.version)}, status=status.HTTP_409_CONFLICT)
        except ParcoursSupprime as e:  # lot 46 ; 409 : le moteur affiche le message et sa tâche reste verte
            return Response({"detail": str(e)}, status=status.HTTP_409_CONFLICT)
        JournalAudit.noter(
            request, "paquet_importe", version.id, parcours=version.parcours.slug, numero=version.numero,
            source="admin" if request.user.is_authenticated else "cle_deploiement",
        )
        return Response(_resume_version(version), status=status.HTTP_201_CREATED)


class ParcoursAdmin(APIView):
    permission_classes = [EstAdmin]

    def get(self, request):
        return Response([
            {
                "slug": p.slug, "titre": p.titre, "matiere": p.matiere.nom, "cycle": p.cycle,
                "theme": p.theme, "niveau": p.niveau,  # lot 24 : recherche et filtres
                "versions": [_resume_version(v) for v in p.versions.all()],
                "groupes": [str(r.groupe_id) for r in p.rattachements.all()],
            }
            for p in Parcours.objects.select_related("matiere").prefetch_related("versions", "rattachements")
        ])


class UnParcoursAdmin(APIView):
    """Lot 46. GET : ce que la suppression effacerait. DELETE : supprimer définitivement.

    Dès qu'il y a quelque chose à perdre, le titre retapé est exigé (body {"confirmation": titre}), vérifié ici :
    le bouton grisé du navigateur n'est qu'un confort.
    """

    permission_classes = [EstAdmin]

    def get(self, request, slug):
        parcours = get_object_or_404(Parcours, slug=slug)
        perdu = ce_qui_sera_perdu(parcours)
        return Response({
            "slug": parcours.slug, "titre": parcours.titre, "perdu": perdu, "titre_exige": any(perdu.values()),
            "classes": list(parcours.rattachements.order_by("groupe__nom").values_list("groupe__nom", flat=True)),
        })

    def delete(self, request, slug):
        with transaction.atomic():
            parcours = get_object_or_404(Parcours.objects.select_for_update(), slug=slug)
            perdu = ce_qui_sera_perdu(parcours)
            donne = request.data.get("confirmation", "") if isinstance(request.data, dict) else ""
            if any(perdu.values()) and _normal(donne) != _normal(parcours.titre):
                return Response({"confirmation": [f"Tape exactement « {parcours.titre} » pour confirmer."]},
                                status=status.HTTP_400_BAD_REQUEST)
            ident = parcours.id
            supprimer_parcours(parcours)
            JournalAudit.noter(request, "parcours_supprime", ident, parcours=slug, perdu=perdu)
        return Response(status=status.HTTP_204_NO_CONTENT)


def _normal(texte):
    return " ".join(str(texte).split()).casefold()


class VersionAdmin(APIView):
    """Aperçu d'une version (brouillon compris) : sa structure, sans le HTML."""

    permission_classes = [EstAdmin]

    def get(self, request, pk):
        v = get_object_or_404(VersionParcours.objects.select_related("parcours"), pk=pk)
        donnees = _resume_version(v)
        donnees["changements"] = changements(v)
        donnees["parties"] = [
            {"cle": p.cle, "titre": p.titre,
             "etapes": [{"cle": e.cle, "titre": e.titre, "acces": e.acces, "duree_min": e.duree_min} for e in p.etapes.all()]}
            for p in v.parties.prefetch_related("etapes")
        ]
        return Response(donnees)


class EtapeVersionAdmin(APIView):
    """Lire une étape d'une version, même en brouillon : l'aperçu « comme un élève »."""

    permission_classes = [EstAdmin]

    def get(self, request, pk, cle):
        e = get_object_or_404(Etape, version_id=pk, cle=cle)
        from exercices.vues import exercices_complets

        return Response({"cle": e.cle, "titre": e.titre, "acces": e.acces, "html": e.html, "figures": figures_etape(e),
                         "exercices": exercices_complets(e)})


class CouvertureVersion(APIView):
    """Lot 27 : la carte d'une version — ce que chaque partie contient, et les savoir-faire sans exercice."""

    permission_classes = [EstAdmin]

    def get(self, request, pk):
        v = get_object_or_404(VersionParcours, pk=pk)
        exercices = list(v.exercices.values_list("etape_id", "savoir_faire", "niveau"))
        evaluations = dict(v.evaluations.values_list("etape").annotate(n=Count("id")))
        figures = dict(v.figures.values_list("etape").annotate(n=Count("id")))
        parties = []
        for partie in v.parties.prefetch_related("etapes"):
            etapes = list(partie.etapes.all())
            ids = {e.id for e in etapes}
            parties.append({
                "cle": partie.cle, "titre": partie.titre, "etapes": len(etapes),
                "exercices": sum(1 for x in exercices if x[0] in ids),
                "type_examen": sum(1 for x in exercices if x[0] in ids and x[2] == 3),
                "figures": sum(figures.get(i, 0) for i in ids),
                "evaluations": sum(evaluations.get(i, 0) for i in ids),
                "videos": sum(e.html.count('data-composant="video"') for e in etapes),
                "rattrapages": sum(1 for e in etapes if e.rattrapage_de),
            })
        par_savoir = {}
        for _, cle, _ in exercices:
            par_savoir[cle] = par_savoir.get(cle, 0) + 1
        return Response({
            "parties": parties,
            "savoir_faire": [{"cle": s.cle, "titre": s.titre, "exercices": par_savoir.get(s.cle, 0)} for s in v.savoir_faire.all()],
        })


class EvaluationVersionAdmin(APIView):
    """Lot 9 : aperçu d'une évaluation d'une version (brouillon compris), bonnes réponses comprises — admin seulement."""

    permission_classes = [EstAdmin]

    def get(self, request, pk, cle):
        from evaluations.models import Evaluation

        ev = get_object_or_404(Evaluation.objects.prefetch_related("questions"), version_id=pk, cle=cle)
        return Response({
            "cle": ev.cle, "titre": ev.titre, "role": ev.role, "consigne": ev.consigne, "duree_min": ev.duree_min,
            "seuil": float(ev.seuil) if ev.seuil is not None else None,
            "questions": [{"cle": q.cle, "type": q.type, "enonce": q.enonce, "choix": q.choix, "bonnes": q.bonnes,
                           "points": float(q.points), "explication": q.explication} for q in ev.questions.all()],
        })


class RelireVersion(APIView):
    """Lot 21 : commencer la relecture d'un brouillon (rien ne change pour les élèves)."""

    permission_classes = [EstAdmin]

    def post(self, request, pk):
        v = get_object_or_404(VersionParcours, pk=pk)
        if v.statut != VersionParcours.Statut.BROUILLON:
            return Response({"detail": "Seul un brouillon se relit."}, status=status.HTTP_400_BAD_REQUEST)
        if v.relecture_le is None:
            from django.utils import timezone

            v.relecture_le, v.relecture_par = timezone.now(), request.user
            v.save(update_fields=["relecture_le", "relecture_par"])
            JournalAudit.noter(request, "relecture_commencee", v.id, parcours=v.parcours.slug, numero=v.numero)
        return Response(_resume_version(v))


class PublierVersion(APIView):
    permission_classes = [EstAdmin]

    def post(self, request, pk):
        with transaction.atomic():
            v = get_object_or_404(VersionParcours.objects.select_for_update(), pk=pk)
            if v.statut == VersionParcours.Statut.PUBLIEE:
                return Response({"detail": "Cette version est déjà publiée."}, status=status.HTTP_400_BAD_REQUEST)
            v.publier()
        JournalAudit.noter(request, "version_publiee", v.id, parcours=v.parcours.slug, numero=v.numero)
        return Response(_resume_version(v))


class RattacherParcours(APIView):
    """Rend un parcours disponible dans un groupe, ou change son ordre et son mode d'ouverture."""

    permission_classes = [EstAdmin]

    def post(self, request, pk):
        groupe = get_object_or_404(Groupe, pk=pk, archive=False)
        parcours = get_object_or_404(Parcours, slug=request.data.get("parcours"))
        ouverture = request.data.get("ouverture", Rattachement.Ouverture.TOUT)
        if ouverture not in Rattachement.Ouverture.values:
            return Response({"ouverture": "Valeur invalide."}, status=status.HTTP_400_BAD_REQUEST)
        r, cree = Rattachement.objects.update_or_create(
            groupe=groupe, parcours=parcours,
            defaults={"ordre": int(request.data.get("ordre", 0)), "ouverture": ouverture},
        )
        Retrait.objects.filter(slug=parcours.slug, groupe=groupe).delete()
        JournalAudit.noter(request, "parcours_rattache", groupe.id, parcours=parcours.slug, ouverture=ouverture)
        return Response(
            {"id": str(r.id), "parcours": parcours.slug, "ordre": r.ordre, "ouverture": r.ouverture},
            status=status.HTTP_201_CREATED if cree else status.HTTP_200_OK,
        )


class DetacherParcours(APIView):
    """Retire un parcours d'un groupe. La progression des élèves est conservée."""

    permission_classes = [EstAdmin]

    def delete(self, request, pk, slug):
        r = get_object_or_404(Rattachement, groupe_id=pk, parcours__slug=slug)
        with transaction.atomic():
            r.delete()
            Retrait.objects.get_or_create(slug=slug, groupe_id=pk)  # lot 46 : ne revient pas au déploiement suivant
        JournalAudit.noter(request, "parcours_detache", pk, parcours=slug)
        return Response(status=status.HTTP_204_NO_CONTENT)


# --- Côté élève et prof --------------------------------------------------------------


def _contexte(request, groupe_id, slug):
    """Groupe visible, rattachement lisible et version publiée, ou 404."""
    groupe = get_object_or_404(groupes_visibles(request.user), pk=groupe_id)
    rattachement = get_object_or_404(rattachements_lisibles(request.user, groupe), parcours__slug=slug)
    version = rattachement.parcours.version_publiee()
    return groupe, rattachement, version


def vue_privilegiee(request, groupe, parcours=None):
    """Lot 11 : le prof voit tout, sauf s'il demande « voir comme un élève » (?vue=eleve). Un élève qui ajoute
    ?vue=… ne gagne rien : seul le rôle réel du compte ouvre la vue du prof."""
    return est_prof_ou_admin(request.user, groupe, parcours) and request.query_params.get("vue") != "eleve"


def garde_trace(request, groupe, parcours):
    """Lot 49 : faut-il enregistrer ce que fait le compte ? La règle est travail_enregistre ; en « vue élève », un
    admin ou un prof n'enregistre rien (l'écran le promet). Un élève, lui, ne peut pas cacher son travail ainsi."""
    if request.query_params.get("vue") == "eleve" and est_prof_ou_admin(request.user, groupe, parcours):
        return False
    return travail_enregistre(request.user, groupe, parcours)


def rattrapages_de(utilisateur, parcours):
    """(clés des évaluations échouées, clés des étapes déjà ouvertes) : ce qui décide d'afficher un rattrapage."""
    from evaluations.savoirs import evaluations_echouees

    commencees = set(Progression.objects.filter(utilisateur=utilisateur, parcours=parcours).values_list("cle_etape", flat=True))
    return evaluations_echouees(utilisateur, parcours), commencees


def _sommaire(request, groupe, rattachement, version):
    privilegie = vue_privilegiee(request, groupe, rattachement.parcours)
    cles_ouvertes = rattachement.cles_ouvertes()
    validees = set(
        Progression.objects.filter(
            utilisateur=request.user, parcours=rattachement.parcours, validee_le__isnull=False
        ).values_list("cle_etape", flat=True)
    )
    parties, total, faites = [], 0, 0
    exercices = dict(version.exercices.values_list("etape").annotate(n=Count("id")))
    echouees, commencees = rattrapages_de(request.user, rattachement.parcours)
    for partie in version.parties.prefetch_related("etapes"):
        etapes = []
        for e in partie.etapes.all():
            ouverte, accessible, raison = etat_etape(
                request.user, groupe, rattachement, e, privilegie=privilegie, cles_ouvertes=cles_ouvertes
            )
            # Lot 28 : une étape de rattrapage n'apparaît à l'élève que si sa dernière tentative est sous le seuil
            # (ou s'il l'a déjà commencée) ; le prof les voit toutes.
            prescrit = bool(e.rattrapage_de) and e.rattrapage_de in echouees
            if e.rattrapage_de and not privilegie and not prescrit and e.cle not in commencees:
                continue
            total += 1
            faites += e.cle in validees
            etapes.append({
                "cle": e.cle, "titre": e.titre, "duree_min": e.duree_min, "acces": e.acces,
                "ouverte": ouverte, "accessible": accessible, "raison": raison, "validee": e.cle in validees,
                # Ce que voient les élèves (le prof, lui, voit tout ouvert).
                "ouverte_eleves": rattachement.ouverture == Rattachement.Ouverture.TOUT or e.cle in cles_ouvertes,
                # Format 4 (lots 26 à 28) : exercices suivis de l'étape, et l'évaluation dont elle est le rattrapage.
                "exercices": exercices.get(e.id, 0), "rattrapage_de": e.rattrapage_de,
                "rattrapage_conseille": prescrit and e.cle not in validees,
            })
        parties.append({"cle": partie.cle, "titre": partie.titre, "etapes": etapes})
    p = rattachement.parcours
    # « Reprendre là où tu t'es arrêté » (lot 13) : la dernière étape lue pas encore validée, sinon la première
    # étape accessible pas encore validée.
    ouvertures = dict(
        Progression.objects.filter(utilisateur=request.user, parcours=p).values_list("cle_etape", "derniere_ouverture_le")
    )
    a_faire = [(e, pt["titre"]) for pt in parties for e in pt["etapes"] if e["accessible"] and not e["validee"]]
    lues = sorted((x for x in a_faire if x[0]["cle"] in ouvertures), key=lambda x: ouvertures[x[0]["cle"]], reverse=True)
    choix = (lues or a_faire or [None])[0]
    return {
        "slug": p.slug, "titre": p.titre, "matiere": p.matiere.nom, "description": p.description,
        "ouverture": rattachement.ouverture, "version": version.numero,
        "avancement": {"validees": faites, "total": total}, "parties": parties,
        "theme": p.theme, "niveau": p.niveau, "couverture": couverture(p),
        "nb_parties": len(parties), "nb_etapes": total,
        "duree_min": sum(e["duree_min"] or 0 for pt in parties for e in pt["etapes"]),
        "reprendre": {"cle": choix[0]["cle"], "titre": choix[0]["titre"], "partie": choix[1]} if choix else None,
        "derniere_activite": max(ouvertures.values()) if ouvertures else None,
        # Lot 19 : le compte enseigne-t-il ce parcours (sa matière, dans ce groupe) ?
        "enseigne": est_prof_ou_admin(request.user, groupe, p),
    }


class ParcoursDuGroupe(APIView):
    def get(self, request, pk):
        groupe = get_object_or_404(groupes_visibles(request.user), pk=pk)
        resultat = []
        for r in rattachements_lisibles(request.user, groupe):
            s = _sommaire(request, groupe, r, r.parcours.version_publiee())
            s.pop("parties")
            resultat.append(s)
        return Response(resultat)


class SommaireParcours(APIView):
    def get(self, request, pk, slug):
        groupe, rattachement, version = _contexte(request, pk, slug)
        return Response(_sommaire(request, groupe, rattachement, version))


class LireEtape(APIView):
    def get(self, request, pk, slug, cle):
        groupe, rattachement, version = _contexte(request, pk, slug)
        etape = get_object_or_404(version.etapes.select_related("partie"), cle=cle)
        privilegie = vue_privilegiee(request, groupe, rattachement.parcours)
        _, accessible, raison = etat_etape(request.user, groupe, rattachement, etape, privilegie=privilegie)
        if not accessible:
            messages = {
                "pas_encore_ouverte": "Cette étape n'est pas encore ouverte par ton prof.",
                "premium": "Cette étape fait partie de l'offre Premium.",
            }
            return Response({"detail": messages[raison], "raison": raison}, status=status.HTTP_403_FORBIDDEN)

        validee = False
        if garde_trace(request, groupe, rattachement.parcours):
            prog, _ = Progression.objects.get_or_create(
                utilisateur=request.user, parcours=rattachement.parcours, cle_etape=etape.cle
            )
            prog.save(update_fields=["derniere_ouverture_le"])
            validee = prog.validee_le is not None
            if request.user.dernier_groupe_id != groupe.id:
                request.user.dernier_groupe = groupe
                request.user.save(update_fields=["dernier_groupe"])

        echouees, commencees = rattrapages_de(request.user, rattachement.parcours)
        cles = [
            c for c, rattrapage in version.etapes.values_list("cle", "rattrapage_de")
            if c == etape.cle or not rattrapage or privilegie or rattrapage in echouees or c in commencees
        ]
        i = cles.index(etape.cle)
        return Response({
            "cle": etape.cle, "titre": etape.titre, "partie": etape.partie.titre,
            "duree_min": etape.duree_min, "acces": etape.acces, "html": etape.html, "validee": validee,
            "figures": figures_etape(etape), "savoir_faire": etape.savoir_faire, "rattrapage_de": etape.rattrapage_de,
            "precedente": cles[i - 1] if i > 0 else None,
            "suivante": cles[i + 1] if i + 1 < len(cles) else None,
        })


class OuvrirEtapes(APIView):
    """En ouverture progressive, le prof ouvre (ou referme) des étapes pour son groupe."""

    def post(self, request, pk, slug):
        groupe = get_object_or_404(groupes_enseignes(request.user), pk=pk)
        rattachement = get_object_or_404(Rattachement, groupe=groupe, parcours__slug=slug)
        if not est_prof_ou_admin(request.user, groupe, rattachement.parcours):
            raise Http404  # lot 19 : pas sa matière
        version = rattachement.parcours.version_publiee()
        cles = request.data.get("etapes") or []
        if not isinstance(cles, list) or not cles:
            return Response({"etapes": "Liste de clés d'étapes attendue."}, status=status.HTTP_400_BAD_REQUEST)
        connues = set(version.etapes.values_list("cle", flat=True)) if version else set()
        inconnues = [c for c in cles if c not in connues]
        if inconnues:
            return Response({"etapes": f"Étapes inconnues : {', '.join(map(str, inconnues))}"}, status=status.HTTP_400_BAD_REQUEST)
        if request.data.get("ouvrir", True):
            for cle in cles:
                EtapeOuverte.objects.get_or_create(
                    rattachement=rattachement, cle_etape=cle, defaults={"ouverte_par": request.user}
                )
        else:
            rattachement.ouvertures.filter(cle_etape__in=cles).delete()
        return Response({"ouvertes": sorted(rattachement.cles_ouvertes())})


class EtapePublique(APIView):
    """La vitrine : les étapes marquées « public » se lisent sans compte."""

    permission_classes = [AllowAny]

    def get(self, request, slug, cle):
        etape = get_object_or_404(
            Etape.objects.select_related("version__parcours"),
            version__parcours__slug=slug, version__statut="publiee", cle=cle, acces=Etape.Acces.PUBLIC,
        )
        return Response({
            "parcours": etape.version.parcours.titre, "cle": etape.cle, "titre": etape.titre, "html": etape.html,
            "figures": figures_etape(etape),
        })
