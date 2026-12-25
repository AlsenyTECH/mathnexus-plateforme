"""Lot 19 : les profs, affectés à une matière dans une classe. Réservé à l'admin.

- l'admin crée le compte d'un prof (mot de passe provisoire, à changer à la première connexion) ;
- ou lui donne un code d'invitation (une classe, une matière, une seule fois, 7 jours) : le prof crée son compte ;
- il ajoute ou retire des affectations (classe + matière).
Chaque action est notée au journal d'audit.
"""
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from comptes.models import JournalAudit, Utilisateur
from comptes.permissions import EstAdmin
from comptes.telephone import normaliser_telephone
from contenus.models import Matiere

from .models import Enseignement, Groupe, Inscription, InvitationProf
from .vues import mot_de_passe_provisoire


def affecter(utilisateur, groupe, matiere, par):
    """Inscription « prof » validée dans la classe + enseignement de la matière (sans doublon)."""
    inscription, _ = Inscription.objects.update_or_create(
        utilisateur=utilisateur, groupe=groupe, defaults={"role": Inscription.Role.PROF}
    )
    if inscription.statut != Inscription.Statut.VALIDEE:
        inscription.valider(par=par)
    enseignement, _ = Enseignement.objects.get_or_create(utilisateur=utilisateur, groupe=groupe, matiere=matiere)
    return enseignement


def _affectation(e):
    return {"id": str(e.id), "groupe": str(e.groupe_id), "groupe_nom": e.groupe.nom, "matiere": e.matiere_id,
            "matiere_nom": e.matiere.nom}


def _prof(u):
    ens = [e for e in u.enseignements.all() if not e.groupe.archive]
    return {"id": str(u.id), "prenom": u.prenom, "nom": u.nom, "telephone": u.telephone, "statut": u.statut,
            "affectations": [_affectation(e) for e in sorted(ens, key=lambda e: (e.groupe.nom, e.matiere.nom))]}


class MatieresAdmin(APIView):
    permission_classes = [EstAdmin]

    def get(self, request):
        return Response([{"id": m.id, "nom": m.nom} for m in Matiere.objects.order_by("nom")])


class _Affectation(serializers.Serializer):
    groupe = serializers.PrimaryKeyRelatedField(queryset=Groupe.objects.filter(archive=False))
    matiere = serializers.PrimaryKeyRelatedField(queryset=Matiere.objects.all())


class _NouveauProf(serializers.Serializer):
    prenom = serializers.CharField(max_length=80)
    nom = serializers.CharField(max_length=80)
    telephone = serializers.CharField(max_length=30)
    affectations = _Affectation(many=True, allow_empty=False)

    def validate_telephone(self, valeur):
        try:
            tel = normaliser_telephone(valeur)
        except DjangoValidationError as e:
            raise serializers.ValidationError(e.messages)
        if Utilisateur.objects.filter(telephone=tel).exists():
            raise serializers.ValidationError("Un compte existe déjà avec ce numéro : ajoutez-lui une affectation.")
        return tel


class ProfsAdmin(APIView):
    permission_classes = [EstAdmin]

    def get(self, request):
        profs = (
            Utilisateur.objects.filter(inscriptions__role=Inscription.Role.PROF, is_superuser=False)
            .distinct().prefetch_related("enseignements__groupe", "enseignements__matiere").order_by("nom", "prenom")
        )
        return Response([_prof(u) for u in profs])

    def post(self, request):
        s = _NouveauProf(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        mdp = mot_de_passe_provisoire()
        with transaction.atomic():
            u = Utilisateur.objects.create_user(
                d["telephone"], mdp, prenom=d["prenom"].strip(), nom=d["nom"].strip(), statut=Utilisateur.Statut.ACTIF,
                doit_changer_mot_de_passe=True, mot_de_passe_provisoire_le=timezone.now(),
            )
            for a in d["affectations"]:
                affecter(u, a["groupe"], a["matiere"], request.user)
            JournalAudit.noter(request, "prof_cree", u.id,
                               affectations=[f"{a['groupe'].id}:{a['matiere'].id}" for a in d["affectations"]])
        u = Utilisateur.objects.prefetch_related("enseignements__groupe", "enseignements__matiere").get(pk=u.pk)
        return Response({**_prof(u), "mot_de_passe_provisoire": mdp}, status=status.HTTP_201_CREATED)


class AffectationsProf(APIView):
    permission_classes = [EstAdmin]

    def post(self, request, pk):
        u = get_object_or_404(Utilisateur, pk=pk, statut=Utilisateur.Statut.ACTIF, is_superuser=False)
        s = _Affectation(data=request.data)
        s.is_valid(raise_exception=True)
        e = affecter(u, s.validated_data["groupe"], s.validated_data["matiere"], request.user)
        JournalAudit.noter(request, "prof_affecte", u.id, groupe=str(e.groupe_id), matiere=e.matiere_id)
        return Response(_affectation(e), status=status.HTTP_201_CREATED)


class AffectationProf(APIView):
    permission_classes = [EstAdmin]

    def delete(self, request, pk, affectation):
        e = get_object_or_404(Enseignement.objects.select_related("groupe"), pk=affectation, utilisateur_id=pk)
        groupe = e.groupe
        with transaction.atomic():
            e.delete()
            # Plus aucune matière dans la classe : il n'en est plus prof (il ne voit plus ses élèves).
            if not Enseignement.objects.filter(utilisateur_id=pk, groupe=groupe).exists():
                Inscription.objects.filter(utilisateur_id=pk, groupe=groupe, role=Inscription.Role.PROF).delete()
            JournalAudit.noter(request, "prof_desaffecte", pk, groupe=str(groupe.id), matiere=e.matiere_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


def _invitation(i):
    return {"id": str(i.id), "groupe": str(i.groupe_id), "groupe_nom": i.groupe.nom, "matiere_nom": i.matiere.nom,
            "cree_le": i.cree_le, "expire_le": i.expire_le, "etat": i.etat,
            "utilisee_par": f"{i.utilisee_par.prenom} {i.utilisee_par.nom}" if i.utilisee_par else None}


class _NouvelleInvitation(_Affectation):
    jours = serializers.IntegerField(min_value=1, max_value=30, default=7)


class InvitationsProfs(APIView):
    permission_classes = [EstAdmin]

    def get(self, request):
        qs = InvitationProf.objects.select_related("groupe", "matiere", "utilisee_par")[:50]
        return Response([_invitation(i) for i in qs])

    def post(self, request):
        s = _NouvelleInvitation(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        inv, code = InvitationProf.creer(d["groupe"], d["matiere"], request.user, d["jours"])
        JournalAudit.noter(request, "invitation_prof_creee", inv.id, groupe=str(inv.groupe_id), matiere=inv.matiere_id)
        return Response({**_invitation(inv), "code": code}, status=status.HTTP_201_CREATED)


class InvitationProfAdmin(APIView):
    permission_classes = [EstAdmin]

    def delete(self, request, pk):
        inv = get_object_or_404(InvitationProf, pk=pk, utilisee_le__isnull=True)
        inv.delete()
        JournalAudit.noter(request, "invitation_prof_retiree", pk)
        return Response(status=status.HTTP_204_NO_CONTENT)
