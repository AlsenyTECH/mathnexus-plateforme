"""Lot 25 : les comptes des élèves, pour l'admin seul (Administration › Élèves).

- liste (recherche, classe, statut, demandes de mot de passe) ;
- modifier prénom, nom, téléphone (son identifiant de connexion), mineur et téléphone du parent ;
- ajouter à une classe, retirer d'une classe (changer de classe = les deux) ;
- archiver (ne peut plus se connecter, sort des listes, son travail est gardé) et réactiver ;
- supprimer définitivement : le compte et tout son travail (rendus, photos, tentatives, progression, carnet), après
  avoir retapé son prénom et son nom. Les fichiers sont effacés du disque (signal de devoirs/fichiers.py).
Suspendre et donner un mot de passe provisoire réutilisent les routes existantes (admin/comptes/<id>/…).
Chaque action est notée au journal d'audit, sans les valeurs personnelles (on note quels champs ont changé).
Un « élève » ici : ni admin, ni prof (aucune inscription de prof).
"""
from django.contrib.sessions.models import Session
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Exists, OuterRef, Prefetch, Q
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from comptes.models import DemandeMotDePasse, JournalAudit, Utilisateur
from comptes.permissions import EstAdmin
from comptes.telephone import normaliser_telephone

from .models import Groupe, Inscription

STATUTS_LISTE = {"actif", "en_attente", "suspendu", "archive"}


def eleves():
    """Les comptes d'élèves : ni admin, ni prof."""
    profs = Inscription.objects.filter(utilisateur=OuterRef("pk"), role=Inscription.Role.PROF)
    return (Utilisateur.objects.filter(is_superuser=False).exclude(Exists(profs))
            .annotate(demande=Exists(DemandeMotDePasse.objects.filter(utilisateur=OuterRef("pk"), traitee_le__isnull=True))))


def _eleve(u):
    classes = [i for i in u.inscriptions.all() if i.role == Inscription.Role.ELEVE]
    return {
        "id": str(u.id), "prenom": u.prenom, "nom": u.nom, "telephone": u.telephone,
        "mineur": bool(u.telephone_parent), "telephone_parent": u.telephone_parent, "statut": u.statut,
        "inscrit_le": u.date_joined, "demande_mot_de_passe": bool(getattr(u, "demande", False)),
        "classes": [{"id": str(i.groupe_id), "nom": i.groupe.nom, "statut": i.statut} for i in classes],
    }


def _avec_classes(qs):
    return qs.prefetch_related(Prefetch("inscriptions", queryset=Inscription.objects.select_related("groupe")))


def _fermer_les_sessions(u):
    cles = list(u.appareils.values_list("cle_session", flat=True))
    Session.objects.filter(session_key__in=cles).delete()
    u.appareils.all().delete()


def _un_eleve(pk):
    return get_object_or_404(_avec_classes(eleves()), pk=pk)


class ElevesAdmin(APIView):
    """GET : la liste. Filtres : ?q= (nom, prénom, téléphone), ?groupe=<id>, ?statut=…, ?demande=1.
    Sans ?statut, les comptes archivés n'apparaissent pas."""

    permission_classes = [EstAdmin]

    def get(self, request):
        qs = eleves()
        statut = request.query_params.get("statut", "")
        if statut in STATUTS_LISTE:
            qs = qs.filter(statut=statut)
        else:
            qs = qs.exclude(statut=Utilisateur.Statut.ARCHIVE)
        if request.query_params.get("demande") == "1":
            qs = qs.filter(demande=True)
        groupe = request.query_params.get("groupe", "")
        if groupe:
            qs = qs.filter(inscriptions__groupe_id=groupe, inscriptions__role=Inscription.Role.ELEVE)
        for mot in request.query_params.get("q", "").split():
            chiffres = "".join(c for c in mot if c.isdigit())
            filtre = Q(prenom__icontains=mot) | Q(nom__icontains=mot)
            if len(chiffres) >= 3:
                filtre |= Q(telephone__contains=chiffres)
            qs = qs.filter(filtre)
        return Response([_eleve(u) for u in _avec_classes(qs.distinct()).order_by("nom", "prenom")[:500]])


class _Modification(serializers.Serializer):
    prenom = serializers.CharField(max_length=80, required=False)
    nom = serializers.CharField(max_length=80, required=False)
    telephone = serializers.CharField(max_length=30, required=False)
    mineur = serializers.BooleanField(required=False)
    telephone_parent = serializers.CharField(max_length=30, required=False, allow_blank=True)

    def _tel(self, valeur, champ):
        try:
            return normaliser_telephone(valeur)
        except DjangoValidationError:
            raise serializers.ValidationError({champ: "Numéro de téléphone invalide."})

    def validate(self, d):
        u = self.context["eleve"]
        for champ in ("prenom", "nom"):
            if champ in d:
                d[champ] = d[champ].strip()
                if not d[champ]:
                    raise serializers.ValidationError({champ: "Obligatoire."})
        if "telephone" in d:
            d["telephone"] = self._tel(d["telephone"], "telephone")
            if Utilisateur.objects.filter(telephone=d["telephone"]).exclude(pk=u.pk).exists():
                raise serializers.ValidationError({"telephone": "Ce numéro est déjà celui d'un autre compte."})
        mineur = d.get("mineur", bool(u.telephone_parent))
        parent = d.get("telephone_parent", u.telephone_parent).strip()
        if mineur:
            if not parent:
                raise serializers.ValidationError({"telephone_parent": "Obligatoire pour un élève mineur."})
            d["telephone_parent"] = self._tel(parent, "telephone_parent")
        else:
            d["telephone_parent"] = ""
        d.pop("mineur", None)
        return d


class EleveAdmin(APIView):
    """GET : un élève. PATCH : le modifier. DELETE : le supprimer définitivement (body {"confirmation": "Prénom Nom"})."""

    permission_classes = [EstAdmin]

    def get(self, request, pk):
        return Response(_eleve(_un_eleve(pk)))

    def patch(self, request, pk):
        u = _un_eleve(pk)
        s = _Modification(data=request.data, context={"eleve": u})
        s.is_valid(raise_exception=True)
        changes = [c for c, v in s.validated_data.items() if getattr(u, c) != v]
        if not changes:
            return Response(_eleve(u))
        with transaction.atomic():
            for c in changes:
                setattr(u, c, s.validated_data[c])
            u.save(update_fields=changes)
            if "telephone" in changes:
                _fermer_les_sessions(u)   # l'identifiant change : il se reconnecte avec le nouveau numéro
        JournalAudit.noter(request, "eleve_modifie", u.id, champs=sorted(changes))
        return Response(_eleve(_un_eleve(pk)))

    def delete(self, request, pk):
        u = _un_eleve(pk)
        attendu = f"{u.prenom} {u.nom}".strip().casefold()
        donne = " ".join(str(request.data.get("confirmation", "")).split()).casefold()
        if donne != " ".join(attendu.split()):
            return Response({"confirmation": [f"Tape exactement « {u.prenom} {u.nom} » pour confirmer."]},
                            status=status.HTTP_400_BAD_REQUEST)
        ident = str(u.id)
        with transaction.atomic():
            _fermer_les_sessions(u)
            u.delete()            # en cascade : inscriptions, rendus et photos (fichiers effacés), tentatives, progression…
        JournalAudit.noter(request, "eleve_supprime", ident)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ArchiverEleve(APIView):
    permission_classes = [EstAdmin]

    def post(self, request, pk):
        u = _un_eleve(pk)
        with transaction.atomic():
            u.statut = Utilisateur.Statut.ARCHIVE
            u.save(update_fields=["statut"])
            _fermer_les_sessions(u)
            u.demandes_mot_de_passe.filter(traitee_le__isnull=True).delete()
        JournalAudit.noter(request, "eleve_archive", u.id)
        return Response(_eleve(_un_eleve(pk)))


class DesarchiverEleve(APIView):
    permission_classes = [EstAdmin]

    def post(self, request, pk):
        u = _un_eleve(pk)
        if u.statut != Utilisateur.Statut.ARCHIVE:
            return Response({"detail": "Ce compte n'est pas archivé."}, status=status.HTTP_400_BAD_REQUEST)
        u.statut = Utilisateur.Statut.ACTIF
        u.save(update_fields=["statut"])
        JournalAudit.noter(request, "eleve_desarchive", u.id)
        return Response(_eleve(_un_eleve(pk)))


class _Classe(serializers.Serializer):
    groupe = serializers.PrimaryKeyRelatedField(queryset=Groupe.objects.filter(archive=False))


class ClassesEleve(APIView):
    """POST {groupe} : inscrit l'élève dans la classe (validé tout de suite : c'est l'admin)."""

    permission_classes = [EstAdmin]

    def post(self, request, pk):
        u = _un_eleve(pk)
        s = _Classe(data=request.data)
        s.is_valid(raise_exception=True)
        g = s.validated_data["groupe"]
        inscription, cree = Inscription.objects.get_or_create(utilisateur=u, groupe=g,
                                                              defaults={"role": Inscription.Role.ELEVE})
        if inscription.statut != Inscription.Statut.VALIDEE:
            inscription.valider(par=request.user)
        JournalAudit.noter(request, "eleve_ajoute_a_une_classe", u.id, groupe=str(g.id))
        return Response(_eleve(_un_eleve(pk)), status=status.HTTP_201_CREATED if cree else status.HTTP_200_OK)


class ClasseEleve(APIView):
    """DELETE : retire l'élève de la classe. Son travail dans la classe reste (notes, rendus), il n'y a plus accès."""

    permission_classes = [EstAdmin]

    def delete(self, request, pk, groupe):
        u = _un_eleve(pk)
        n, _ = Inscription.objects.filter(utilisateur=u, groupe_id=groupe, role=Inscription.Role.ELEVE).delete()
        if not n:
            return Response({"detail": "Cet élève n'est pas dans cette classe."}, status=status.HTTP_404_NOT_FOUND)
        if u.dernier_groupe_id == groupe:
            u.dernier_groupe = None
            u.save(update_fields=["dernier_groupe"])
        JournalAudit.noter(request, "eleve_retire_d_une_classe", u.id, groupe=str(groupe))
        return Response(_eleve(_un_eleve(pk)))
