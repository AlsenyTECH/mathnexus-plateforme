"""Lot 20 : la bibliothèque — documents PDF rangés par matière et par chapitre.

Qui fait quoi (vérifié ici, côté serveur ; hors périmètre → 404) :
- un prof dépose un document pour une matière qu'il enseigne (dans une classe de son organisation) ; l'admin pour
  toute matière ; seul l'auteur (ou l'admin) le modifie ou le supprime ;
- un prof masque ou rend visible un document pour une classe où il enseigne la matière ;
- un élève voit, dans sa classe, les documents publiés des chapitres rattachés à sa classe (et, sans chapitre, de
  ses matières), sauf ceux masqués pour sa classe ; le corrigé seulement une fois publié.
Les fichiers passent par `devoirs.fichiers` (dossier privé, jamais servis directement).
"""
from django.db.models import Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from comptes.models import JournalAudit
from contenus.acces import est_prof_ou_admin, rattachements_lisibles
from contenus.models import Matiere, Parcours, Rattachement
from devoirs import fichiers
from organisations.acces import enseigne_matiere, groupes_visibles
from organisations.models import Enseignement, Groupe, Organisation

from .models import Ressource
from .vues import _document, verifier_pdf


def groupes_de_la_matiere(utilisateur, matiere_id):
    """Les classes où le compte enseigne cette matière (pour l'admin : celles qui suivent un parcours de la matière)."""
    if utilisateur.est_admin:
        return Groupe.objects.filter(archive=False, rattachements__parcours__matiere_id=matiere_id).distinct()
    ids = Enseignement.objects.filter(utilisateur=utilisateur, matiere_id=matiere_id, groupe__archive=False) \
        .values_list("groupe_id", flat=True)
    return Groupe.objects.filter(pk__in=ids, inscriptions__utilisateur=utilisateur, inscriptions__role="prof",
                                 inscriptions__statut="validee").distinct()


def peut_deposer(utilisateur, matiere_id):
    return utilisateur.est_admin or groupes_de_la_matiere(utilisateur, matiere_id).exists()


def visibles_dans(utilisateur, groupe):
    """Les ressources d'une classe, pour ce compte (élève : publiées et non masquées)."""
    parcours = list(rattachements_lisibles(utilisateur, groupe).values_list("parcours_id", flat=True))
    matieres = Matiere.objects.filter(parcours__id__in=parcours).values_list("id", flat=True)
    qs = Ressource.objects.filter(organisation=groupe.organisation).filter(
        Q(parcours_id__in=parcours) | Q(parcours__isnull=True, matiere_id__in=list(matieres))
    ).select_related("parcours", "matiere")
    if est_prof_ou_admin(utilisateur, groupe):
        enseignees = None if utilisateur.est_admin else set(
            Enseignement.objects.filter(utilisateur=utilisateur, groupe=groupe).values_list("matiere_id", flat=True))
        if enseignees is None:
            return qs
        # Ses matières : tout (brouillons et documents masqués compris) ; les autres : comme un élève.
        return qs.filter(Q(matiere_id__in=enseignees) | (Q(publie_le__lte=timezone.now()) & ~Q(masquee_pour=groupe)))
    return qs.filter(publie_le__lte=timezone.now()).exclude(masquee_pour=groupe)


def resume(r, utilisateur, groupe=None, collegue=False):
    """`collegue` : vu dans la bibliothèque par un prof de la même matière (droit vérifié par l'appelant)."""
    gere = utilisateur.est_admin or r.cree_par_id == utilisateur.id
    prof = collegue or (groupe is not None and enseigne_matiere(utilisateur, groupe, r.matiere_id) and est_prof_ou_admin(utilisateur, groupe))
    d = {
        "id": str(r.id), "type": r.type, "titre": r.titre, "description": r.description, "examen": r.examen,
        "annee": r.annee, "matiere": r.matiere.nom, "matiere_id": r.matiere_id,
        "parcours": r.parcours.slug if r.parcours_id else None,
        "parcours_titre": r.parcours.titre if r.parcours_id else None,
        "enonce": f"/api/ressources/{r.id}/enonce/", "corrige_disponible": r.corrige_disponible,
        "corrige": f"/api/ressources/{r.id}/corrige/" if (r.corrige_disponible or ((gere or prof) and r.corrige_id)) else None,
        "cree_le": r.cree_le,
    }
    if gere or prof:  # ce que seul le prof voit : brouillon, date de publication du corrigé, classes masquées
        d.update(publiee=r.publiee, a_corrige=bool(r.corrige_id), corrige_publie_le=r.corrige_publie_le,
                 modifiable=gere, masquee=bool(groupe and r.masquee_pour.filter(pk=groupe.pk).exists()),
                 masquee_pour=[str(g) for g in r.masquee_pour.values_list("id", flat=True)])
    return d


class RessourcesDeLaClasse(APIView):
    """GET groupes/<id>/ressources/?parcours=<slug>&matiere=<id>&type=… : ce que la classe voit."""

    def get(self, request, pk):
        groupe = get_object_or_404(groupes_visibles(request.user), pk=pk)
        qs = visibles_dans(request.user, groupe)
        if request.query_params.get("parcours"):
            qs = qs.filter(parcours__slug=request.query_params["parcours"])
        if request.query_params.get("matiere", "").isdigit():
            qs = qs.filter(matiere_id=int(request.query_params["matiere"]))
        if request.query_params.get("type") in Ressource.Type.values:
            qs = qs.filter(type=request.query_params["type"])
        return Response([resume(r, request.user, groupe) for r in qs.distinct()])


def ressource_lisible(request, pk):
    """La ressource si le compte la voit dans une de ses classes, ou s'il en est l'auteur, ou l'admin ; sinon 404."""
    r = get_object_or_404(Ressource.objects.select_related("matiere", "parcours"), pk=pk)
    if request.user.est_admin or r.cree_par_id == request.user.id:
        return r, True
    for g in groupes_visibles(request.user).filter(organisation=r.organisation):
        if visibles_dans(request.user, g).filter(pk=r.pk).exists():
            return r, est_prof_ou_admin(request.user, g) and enseigne_matiere(request.user, g, r.matiere_id)
    if peut_deposer(request.user, r.matiere_id) and groupes_de_la_matiere(request.user, r.matiere_id) \
            .filter(organisation=r.organisation).exists():
        return r, True  # un collègue de la même matière la voit dans la bibliothèque
    raise Http404


class EnonceRessource(APIView):
    def get(self, request, pk):
        r, _ = ressource_lisible(request, pk)
        return fichiers.reponse(r.enonce)


class CorrigeRessource(APIView):
    def get(self, request, pk):
        r, prof = ressource_lisible(request, pk)
        if not r.corrige_id:
            raise Http404
        if not (prof or r.corrige_disponible):
            return Response({"detail": "Le corrigé n'est pas encore publié."}, status=status.HTTP_403_FORBIDDEN)
        return fichiers.reponse(r.corrige)


# --- La bibliothèque du prof -----------------------------------------------------------------------

class Bibliotheque(APIView):
    """GET bibliotheque/ : les matières du compte, leurs chapitres (parcours rattachés à ses classes) et le nombre
    de documents de chacun."""

    def get(self, request):
        if request.user.est_admin:
            matieres = Matiere.objects.all()
        else:
            matieres = Matiere.objects.filter(
                enseignements__utilisateur=request.user, enseignements__groupe__archive=False).distinct()
        resultat = []
        for m in matieres.order_by("nom"):
            groupes = groupes_de_la_matiere(request.user, m.id)
            organisations = set(groupes.values_list("organisation_id", flat=True))
            parcours = Parcours.objects.filter(matiere=m, rattachements__groupe__in=groupes).distinct().order_by("theme", "titre")
            docs = Ressource.objects.filter(matiere=m, organisation_id__in=organisations)
            resultat.append({
                "id": m.id, "nom": m.nom,
                "classes": [{"id": str(g.id), "nom": g.nom} for g in groupes.order_by("nom")],
                "chapitres": [{"slug": p.slug, "titre": p.titre, "theme": p.theme,
                               "documents": docs.filter(parcours=p).count()} for p in parcours],
                "sans_chapitre": docs.filter(parcours__isnull=True).count(),
            })
        return Response(resultat)


class _Depot(serializers.Serializer):
    matiere = serializers.PrimaryKeyRelatedField(queryset=Matiere.objects.all())
    parcours = serializers.SlugField(required=False, allow_blank=True)
    type = serializers.ChoiceField(choices=Ressource.Type.choices)
    titre = serializers.CharField(max_length=200)
    description = serializers.CharField(max_length=500, required=False, allow_blank=True)
    examen = serializers.CharField(max_length=60, required=False, allow_blank=True)
    annee = serializers.IntegerField(min_value=1950, max_value=2100, required=False, allow_null=True)
    publier = serializers.BooleanField(default=True)
    corrige_publie_le = serializers.DateTimeField(required=False, allow_null=True)
    corrige_maintenant = serializers.BooleanField(default=False)


class RessourcesBibliotheque(APIView):
    """GET bibliotheque/ressources/?matiere=<id>&parcours=<slug|aucun> ; POST : déposer (multipart)."""

    def get(self, request):
        matiere = request.query_params.get("matiere", "")
        if not matiere.isdigit() or not peut_deposer(request.user, int(matiere)):
            raise Http404
        organisations = set(groupes_de_la_matiere(request.user, int(matiere)).values_list("organisation_id", flat=True))
        qs = Ressource.objects.filter(matiere_id=int(matiere)).select_related("matiere", "parcours")
        if not request.user.est_admin:
            qs = qs.filter(organisation_id__in=organisations)
        p = request.query_params.get("parcours")
        if p == "aucun":
            qs = qs.filter(parcours__isnull=True)
        elif p:
            qs = qs.filter(parcours__slug=p)
        return Response([resume(r, request.user, collegue=True) for r in qs])

    def post(self, request):
        s = _Depot(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        if not peut_deposer(request.user, d["matiere"].id):
            return Response({"detail": "Vous n'enseignez pas cette matière."}, status=status.HTTP_403_FORBIDDEN)
        groupes = groupes_de_la_matiere(request.user, d["matiere"].id)
        parcours = None
        if d.get("parcours"):
            parcours = Parcours.objects.filter(slug=d["parcours"], matiere=d["matiere"]).first()
            if parcours is None or not (request.user.est_admin or Rattachement.objects.filter(parcours=parcours, groupe__in=groupes).exists()):
                return Response({"parcours": ["Chapitre inconnu pour cette matière."]}, status=status.HTTP_400_BAD_REQUEST)
        groupe = groupes.select_related("organisation").first()
        organisation = groupe.organisation if groupe else Organisation.objects.order_by("cree_le").first()
        enonce = verifier_pdf(request.FILES.get("enonce"), "enonce")
        corrige = verifier_pdf(request.FILES["corrige"], "corrige") if request.FILES.get("corrige") else None
        maintenant = timezone.now()
        r = Ressource.objects.create(
            organisation=organisation, matiere=d["matiere"], parcours=parcours, type=d["type"],
            titre=d["titre"].strip(), description=d.get("description", "").strip(), examen=d.get("examen", "").strip(),
            annee=d.get("annee"), enonce=_document(enonce), corrige=_document(corrige) if corrige else None,
            corrige_publie_le=maintenant if d["corrige_maintenant"] else d.get("corrige_publie_le"),
            publie_le=maintenant if d["publier"] else None, cree_par=request.user,
        )
        JournalAudit.noter(request, "ressource_deposee", r.id, matiere=r.matiere_id,
                           parcours=parcours.slug if parcours else None, type=r.type)
        return Response(resume(r, request.user), status=status.HTTP_201_CREATED)


class _Modif(serializers.Serializer):
    titre = serializers.CharField(max_length=200, required=False)
    description = serializers.CharField(max_length=500, required=False, allow_blank=True)
    publier = serializers.BooleanField(required=False)
    publier_corrige = serializers.BooleanField(required=False)
    corrige_publie_le = serializers.DateTimeField(required=False, allow_null=True)


class DetailRessource(APIView):
    def patch(self, request, pk):
        r = get_object_or_404(Ressource.objects.select_related("matiere", "parcours"), pk=pk)
        # Masquer pour une classe : un prof qui enseigne la matière dans cette classe.
        if "masquer_pour" in request.data:
            groupe = Groupe.objects.filter(pk=request.data.get("masquer_pour")).first() if _uuid(request.data.get("masquer_pour")) else None
            if groupe is None or groupe.organisation_id != r.organisation_id \
                    or not (est_prof_ou_admin(request.user, groupe) and enseigne_matiere(request.user, groupe, r.matiere_id)):
                raise Http404
            if request.data.get("masque", True):
                r.masquee_pour.add(groupe)
            else:
                r.masquee_pour.remove(groupe)
            JournalAudit.noter(request, "ressource_masquee" if request.data.get("masque", True) else "ressource_affichee",
                               r.id, groupe=str(groupe.id))
            return Response(resume(r, request.user, groupe))
        if not (request.user.est_admin or r.cree_par_id == request.user.id):
            raise Http404
        s = _Modif(data=request.data)
        s.is_valid(raise_exception=True)
        v = s.validated_data
        for champ in ("titre", "description", "corrige_publie_le"):
            if champ in v:
                setattr(r, champ, v[champ])
        if "publier" in v:
            r.publie_le = timezone.now() if v["publier"] else None
        if v.get("publier_corrige"):
            r.corrige_publie_le = timezone.now()
        r.save()
        JournalAudit.noter(request, "ressource_modifiee", r.id, champs=sorted(v))
        return Response(resume(r, request.user))

    def delete(self, request, pk):
        r = get_object_or_404(Ressource, pk=pk)
        if not (request.user.est_admin or r.cree_par_id == request.user.id):
            raise Http404
        JournalAudit.noter(request, "ressource_supprimee", r.id, titre=r.titre)
        r.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


def _uuid(valeur):
    import uuid

    try:
        uuid.UUID(str(valeur))
        return True
    except ValueError:
        return False
