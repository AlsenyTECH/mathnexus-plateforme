"""API du lot 15. Accès : classe visible (élèves et profs), gestion réservée au prof de la classe ; hors classe → 404."""
from datetime import timedelta

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from comptes.models import JournalAudit
from contenus.acces import est_prof_ou_admin, etat_etape
from contenus.vues import _contexte
from organisations.acces import groupes_enseignes, groupes_visibles
from suivi.vues import _eleves

from .models import Presence, QuestionEclair, QuestionEleve, ReponseEclair, Seance
from .questions import questions_ouvertes_pour

PRESENT = timedelta(seconds=20)   # vu dans les 20 dernières secondes (interrogation toutes les 2 à 3 s)


def seance_active(groupe):
    return Seance.objects.filter(groupe=groupe, fin__isnull=True).select_related("parcours").first()


def vue_question(q, prof, eleve):
    d = {"id": str(q.id), "enonce": q.enonce, "choix": q.choix, "ouverte": q.ouverte}
    histo = [0] * len(q.choix)
    for r in q.reponses.all():
        if r.choix < len(histo):
            histo[r.choix] += 1
    if eleve is not None:
        mienne = next((r.choix for r in q.reponses.all() if r.eleve_id == eleve.id), None)
        d["ma_reponse"] = mienne
    if prof or q.correction_montree:
        d.update(histogramme=histo, reponses=sum(histo))
    if q.correction_montree or prof:
        d["bonne"] = q.bonne
    d["correction_montree"] = q.correction_montree
    return d


class _Demarrer(serializers.Serializer):
    parcours = serializers.SlugField()
    cle_etape = serializers.SlugField(max_length=60)


class _Modifier(serializers.Serializer):
    cle_etape = serializers.SlugField(max_length=60, required=False)
    mode = serializers.ChoiceField(choices=Seance.Mode.choices, required=False)
    terminer = serializers.BooleanField(required=False)


class Direct(APIView):
    def get(self, request, pk):
        groupe = get_object_or_404(groupes_visibles(request.user), pk=pk)
        prof = est_prof_ou_admin(request.user, groupe)
        s = seance_active(groupe)
        if s is None:
            return Response({"active": False})
        if not prof:
            cle = request.query_params.get("etape", "")[:60]
            Presence.objects.update_or_create(seance=s, eleve=request.user, defaults={"cle_etape": cle})
        q = s.questions.filter(ouverte=True).prefetch_related("reponses").order_by("-lancee_le").first() \
            or s.questions.prefetch_related("reponses").order_by("-lancee_le").first()
        d = {"active": True, "id": str(s.id), "parcours": s.parcours.slug, "parcours_titre": s.parcours.titre,
             "cle_etape": s.cle_etape, "mode": s.mode, "debut": s.debut,
             "question": vue_question(q, prof, None if prof else request.user) if q else None}
        if prof:
            eleves = list(_eleves(groupe))
            recents = {p.eleve_id: p for p in s.presences.filter(vu_le__gte=timezone.now() - PRESENT)}
            d.update(
                eleves_total=len(eleves), presents=len(recents),
                sur_l_etape=sum(1 for p in recents.values() if p.cle_etape == s.cle_etape),
                eleves=[{"id": str(e.id), "initiales": f"{(e.prenom or ' ')[0]}{(e.nom or ' ')[0]}".upper(),
                         "nom": f"{e.prenom} {e.nom}",
                         "etat": "absent" if e.id not in recents else ("etape" if recents[e.id].cle_etape == s.cle_etape else "ailleurs")}
                        for e in eleves],
                je_ne_comprends_pas=QuestionEleve.objects.filter(groupe=groupe, parcours=s.parcours, cle_etape=s.cle_etape,
                                                                resolue_le__isnull=True, cree_le__gte=s.debut).count(),
            )
        return Response(d)

    def post(self, request, pk):
        groupe = get_object_or_404(groupes_visibles(request.user), pk=pk)
        if not est_prof_ou_admin(request.user, groupe):
            return Response({"detail": "Réservé au prof de la classe."}, status=status.HTTP_403_FORBIDDEN)
        v = _Demarrer(data=request.data)
        v.is_valid(raise_exception=True)
        _, rattachement, version = _contexte(request, pk, v.validated_data["parcours"])
        if not est_prof_ou_admin(request.user, groupe, rattachement.parcours):
            return Response({"detail": "Réservé au prof de la classe pour cette matière."}, status=status.HTTP_403_FORBIDDEN)
        if version is None or not version.etapes.filter(cle=v.validated_data["cle_etape"]).exists():
            return Response({"cle_etape": ["Étape introuvable."]}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            Seance.objects.filter(groupe=groupe, fin__isnull=True).update(fin=timezone.now())
            s = Seance.objects.create(groupe=groupe, parcours=rattachement.parcours,
                                      cle_etape=v.validated_data["cle_etape"], lancee_par=request.user)
        JournalAudit.noter(request, "seance_lancee", s.id, groupe=str(groupe.id))
        return Response({"id": str(s.id)}, status=status.HTTP_201_CREATED)

    def patch(self, request, pk):
        groupe = get_object_or_404(groupes_enseignes(request.user), pk=pk)
        s = get_object_or_404(Seance, groupe=groupe, fin__isnull=True)
        v = _Modifier(data=request.data)
        v.is_valid(raise_exception=True)
        d = v.validated_data
        if d.get("terminer"):
            s.fin = timezone.now()
            s.questions.update(ouverte=False)
        if "cle_etape" in d:
            version = s.parcours.version_publiee()
            if not version.etapes.filter(cle=d["cle_etape"]).exists():
                return Response({"cle_etape": ["Étape introuvable."]}, status=status.HTTP_400_BAD_REQUEST)
            s.cle_etape = d["cle_etape"]
        if "mode" in d:
            s.mode = d["mode"]
        s.save()
        return Response({"active": s.fin is None, "cle_etape": s.cle_etape, "mode": s.mode})


class _Question(serializers.Serializer):
    enonce = serializers.CharField(max_length=300)
    choix = serializers.ListField(child=serializers.CharField(max_length=120), min_length=2, max_length=6)
    bonne = serializers.IntegerField(required=False, allow_null=True, min_value=0)

    def validate(self, d):
        if d.get("bonne") is not None and d["bonne"] >= len(d["choix"]):
            raise serializers.ValidationError({"bonne": "Ce choix n'existe pas."})
        return d


class QuestionsDirect(APIView):
    def post(self, request, pk):
        groupe = get_object_or_404(groupes_enseignes(request.user), pk=pk)
        s = get_object_or_404(Seance, groupe=groupe, fin__isnull=True)
        v = _Question(data=request.data)
        v.is_valid(raise_exception=True)
        s.questions.filter(ouverte=True).update(ouverte=False)
        q = QuestionEclair.objects.create(seance=s, **v.validated_data)
        return Response({"id": str(q.id)}, status=status.HTTP_201_CREATED)


def question_visible(request, qid):
    q = get_object_or_404(QuestionEclair.objects.select_related("seance__groupe"), pk=qid,
                          seance__groupe__in=groupes_visibles(request.user))
    return q, est_prof_ou_admin(request.user, q.seance.groupe)


class DetailQuestionDirect(APIView):
    def patch(self, request, qid):
        q, prof = question_visible(request, qid)
        if not prof:
            return Response({"detail": "Réservé au prof de la classe."}, status=status.HTTP_403_FORBIDDEN)
        for champ in ("ouverte", "correction_montree"):
            if champ in request.data:
                setattr(q, champ, bool(request.data[champ]))
        if "montrer_correction" in request.data:
            q.correction_montree = bool(request.data["montrer_correction"])
            if q.correction_montree:
                q.ouverte = False
        q.save()
        return Response({"ouverte": q.ouverte, "correction_montree": q.correction_montree})


class RepondreDirect(APIView):
    def post(self, request, qid):
        q, prof = question_visible(request, qid)
        if prof:
            return Response({"detail": "Les questions éclair sont pour les élèves."}, status=status.HTTP_403_FORBIDDEN)
        if not q.ouverte or q.seance.fin is not None:
            return Response({"detail": "La question est close."}, status=status.HTTP_409_CONFLICT)
        choix = request.data.get("choix")
        if not isinstance(choix, int) or isinstance(choix, bool) or not 0 <= choix < len(q.choix):
            return Response({"choix": ["Choix invalide."]}, status=status.HTTP_400_BAD_REQUEST)
        ReponseEclair.objects.update_or_create(question=q, eleve=request.user, defaults={"choix": choix})
        return Response({"ma_reponse": choix})


class _Signal(serializers.Serializer):
    texte = serializers.CharField(max_length=500, required=False, allow_blank=True)


class JeNeComprendsPas(APIView):
    throttle_scope = "je_ne_comprends_pas"

    def post(self, request, pk, slug, cle):
        groupe, rattachement, version = _contexte(request, pk, slug)
        if est_prof_ou_admin(request.user, groupe):
            return Response({"detail": "Réservé aux élèves."}, status=status.HTTP_403_FORBIDDEN)
        etape = get_object_or_404(version.etapes, cle=cle)
        _, accessible, _ = etat_etape(request.user, groupe, rattachement, etape)
        if not accessible:
            return Response(status=status.HTTP_404_NOT_FOUND)
        v = _Signal(data=request.data)
        v.is_valid(raise_exception=True)
        q = QuestionEleve.objects.create(groupe=groupe, parcours=rattachement.parcours, cle_etape=cle,
                                         eleve=request.user, texte=v.validated_data.get("texte", "").strip())
        return Response({"id": str(q.id)}, status=status.HTTP_201_CREATED)


class QuestionsEleves(APIView):
    def get(self, request, pk):
        groupe = get_object_or_404(groupes_enseignes(request.user), pk=pk)
        return Response(questions_ouvertes_pour(request.user, groupe))


class DetailQuestionEleve(APIView):
    def patch(self, request, pk):
        q = get_object_or_404(QuestionEleve, pk=pk, groupe__in=groupes_enseignes(request.user))
        q.resolue_le = timezone.now() if request.data.get("resolue") else None
        q.save(update_fields=["resolue_le"])
        return Response({"resolue": q.resolue_le is not None})
