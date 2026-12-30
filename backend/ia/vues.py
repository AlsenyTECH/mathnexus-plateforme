"""API de l'aide à la correction par IA. Tout est fermé tant que le serveur n'est pas réglé (IA_ACTIVE)."""
from django.conf import settings
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from comptes.models import JournalAudit, Utilisateur
from comptes.permissions import EstAdmin
from devoirs.models import Photo
from devoirs.vues import _devoir_et_eleve

from . import fournisseur, hibou
from .models import AccordHibou, AccordIA, PropositionIA


def _etat(request, devoir, eleve):
    rendu = devoir.rendus.filter(eleve=eleve).first()
    faites = PropositionIA.objects.filter(demandee_par=request.user, cree_le__date=timezone.localdate()).count()
    raison = None
    if not fournisseur.active():
        raison = "L'aide à la correction par IA n'est pas activée sur ce serveur."
    elif not AccordIA.objects.filter(eleve=eleve).exists():
        raison = "Pas d'accord enregistré pour cet élève (Administration › Élèves)."
    elif not devoir.bareme:
        raison = "Ce devoir n'a pas de barème : l'IA note ligne par ligne."
    elif rendu is None or rendu.rendu_le is None:
        raison = "La copie n'est pas encore rendue."
    elif faites >= settings.IA_PAR_JOUR:
        raison = f"Tu as atteint {settings.IA_PAR_JOUR} propositions aujourd'hui."
    derniere = rendu and rendu.propositions_ia.filter(reussie=True).first()
    return rendu, {"active": fournisseur.active(), "possible": raison is None, "raison": raison,
                   "reste_aujourd_hui": max(0, settings.IA_PAR_JOUR - faites),
                   "derniere": derniere.proposition if derniere else None}


class EtatIA(APIView):
    """Le prof : l'aide est-elle possible pour cette copie, et la dernière proposition s'il y en a une."""

    def get(self, request, pk, eleve_id):
        devoir, eleve = _devoir_et_eleve(request, pk, eleve_id)   # 404 hors de ses classes
        return Response(_etat(request, devoir, eleve)[1])


class ProposerCorrection(APIView):
    """Le prof demande une proposition. Rien n'est écrit dans la copie : il recopie ce qu'il garde."""

    def post(self, request, pk, eleve_id):
        devoir, eleve = _devoir_et_eleve(request, pk, eleve_id)
        rendu, etat = _etat(request, devoir, eleve)
        if not etat["possible"]:
            code = status.HTTP_503_SERVICE_UNAVAILABLE if not etat["active"] else status.HTTP_409_CONFLICT
            return Response({"detail": etat["raison"]}, status=code)
        photos = []
        for photo in rendu.photos.filter(cote=Photo.Cote.ELEVE)[:fournisseur.PHOTOS_MAX]:
            with photo.fichier.open("rb") as f:
                photos.append((photo.type_mime, f.read()))
        trace = PropositionIA.objects.create(rendu=rendu, demandee_par=request.user, modele=settings.IA_MODELE)
        JournalAudit.noter(request, "ia_proposition", rendu.id, photos=len(photos))
        try:
            proposition, usage = fournisseur.proposer(devoir.consigne, devoir.bareme, rendu.texte, photos)
        except fournisseur.IAIndisponible as e:
            return Response({"detail": str(e)}, status=status.HTTP_502_BAD_GATEWAY)
        trace.reussie, trace.proposition = True, proposition
        trace.jetons_entree, trace.jetons_sortie = usage.get("input_tokens", 0) or 0, usage.get("output_tokens", 0) or 0
        trace.save()
        return Response({"proposition": proposition, "reste_aujourd_hui": etat["reste_aujourd_hui"] - 1})


class AccordEleve(APIView):
    """L'admin note (ou retire) l'accord pour un élève. Retirer l'accord efface aussi les propositions gardées."""

    permission_classes = [EstAdmin]

    def get(self, request, pk):
        eleve = get_object_or_404(Utilisateur, pk=pk)
        accord = AccordIA.objects.filter(eleve=eleve).first()
        return Response({"accord": accord is not None, "donne_le": accord.donne_le if accord else None,
                         "active": fournisseur.active()})

    def post(self, request, pk):
        eleve = get_object_or_404(Utilisateur, pk=pk)
        _, cree = AccordIA.objects.get_or_create(eleve=eleve, defaults={"note_par": request.user})
        if cree:
            JournalAudit.noter(request, "ia_accord_note", eleve.id)
        return Response({"accord": True})

    def delete(self, request, pk):
        eleve = get_object_or_404(Utilisateur, pk=pk)
        if AccordIA.objects.filter(eleve=eleve).delete()[0]:
            PropositionIA.objects.filter(rendu__eleve=eleve).delete()
            JournalAudit.noter(request, "ia_accord_retire", eleve.id)
        return Response({"accord": False})


class AccordHibouEleve(APIView):
    """Lot 51 : l'admin note (ou retire) l'accord pour que l'élève pose ses questions au hibou. Retirer l'accord ferme
    le hibou tout de suite ; les conversations déjà tenues restent lisibles (l'élève et le prof s'en servent)."""

    permission_classes = [EstAdmin]

    def _etat(self, eleve):
        accord = AccordHibou.objects.filter(eleve=eleve).first()
        return Response({"accord": accord is not None, "donne_le": accord.donne_le if accord else None, "active": hibou.actif()})

    def get(self, request, pk):
        return self._etat(get_object_or_404(Utilisateur, pk=pk))

    def post(self, request, pk):
        eleve = get_object_or_404(Utilisateur, pk=pk)
        if AccordHibou.objects.get_or_create(eleve=eleve, defaults={"note_par": request.user})[1]:
            JournalAudit.noter(request, "hibou_accord_note", eleve.id)
        return self._etat(eleve)

    def delete(self, request, pk):
        eleve = get_object_or_404(Utilisateur, pk=pk)
        if AccordHibou.objects.filter(eleve=eleve).delete()[0]:
            JournalAudit.noter(request, "hibou_accord_retire", eleve.id)
        return self._etat(eleve)
