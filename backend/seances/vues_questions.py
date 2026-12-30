"""API des questions d'élèves (lots 50 et 51).

Droits : un élève ne voit que SES questions, dans une classe où il est encore inscrit ; un prof, celles de ses classes
et de ses matières. Tout le reste → 404. Un compte peut être les deux (Alseny dans « Mes études ») : `?comme=prof`
dit quel rôle il prend, et le serveur vérifie qu'il l'a.
"""
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from comptes.models import JournalAudit
from contenus.acces import etat_etape
from contenus.vues import _contexte, garde_trace
from ia import hibou
from organisations.acces import groupes_comme_eleve, groupes_enseignes
from systeme.rappels import marquer_lus, noter_rappel

from . import conversations as c
from . import pieces as p
from .models import MessageQuestion, PieceQuestion, QuestionEleve
from .questions import avec_non_lus, lister, resume

Auteur = MessageQuestion.Auteur


class LimiteEleve(ScopedRateThrottle):
    """La limite protège le prof et le serveur d'un élève qui appuie sans arrêt ; un prof répond à toute une classe."""

    def allow_request(self, request, view):
        if request.method in ("GET", "PATCH") or request.query_params.get("comme") == "prof":
            return True   # « comme=prof » sans en avoir le droit : la vue répond 404 avant d'écrire quoi que ce soit
        return super().allow_request(request, view)


class _Envoi(serializers.Serializer):
    texte = serializers.CharField(max_length=2000, required=False, allow_blank=True, default="")
    repere = serializers.IntegerField(min_value=0, max_value=500, required=False, default=0)
    vers = serializers.ChoiceField(choices=["prof", "hibou"], required=False, default="prof")


def _lire(request):
    """(champs validés, pièces contrôlées) ; lève une ValidationError lisible."""
    v = _Envoi(data=request.data)
    v.is_valid(raise_exception=True)
    d = v.validated_data
    try:
        pieces = p.lire_envoi(request)
    except ValueError as e:
        raise serializers.ValidationError({"detail": str(e)}) from None
    if d["vers"] == "hibou" and any(x[0] == "vocal" for x in pieces):
        raise serializers.ValidationError({"detail": "Le hibou ne sait pas écouter un vocal : écris ta question, ou envoie le vocal à ton prof."})
    return d, pieces


def _refus_hibou(request, eleve):
    raison = hibou.raison_du_refus(eleve)
    return Response({"detail": raison, "code": "hibou_indisponible"}, status=status.HTTP_409_CONFLICT) if raison else None


def detail(q, *, prof):
    q = QuestionEleve.objects.select_related("groupe", "eleve", "parcours").get(pk=q.pk)
    version = q.parcours.version_publiee()
    etape = version.etapes.filter(cle=q.cle_etape).first() if version else None
    exercice = c.exercice_vise(q)
    d = resume(q)
    d.update(
        extrait=q.extrait, repere=c.repere_actuel(q, etape) if etape else 0, lecon_disponible=etape is not None,
        messages=[c.message_en_json(m) for m in q.messages.prefetch_related("pieces")],
        hibou={"reflechit": c.hibou_reflechit(q), "conseille_prof": q.conseille_prof,
               "erreur": q.hibou_etat == QuestionEleve.Hibou.ERREUR or bool(q.hibou_etat and not c.hibou_reflechit(q))},
        reponse_exercice=c.reponse_lisible(exercice, q.eleve, q.parcours) if exercice else None,
    )
    if not prof:
        d.pop("eleve")
    return d


class QuestionsDeLaLecon(APIView):
    """GET : les parties de la leçon (pour « Ta question porte sur ») et mes questions dessus. POST : poser une question."""

    throttle_classes = [LimiteEleve]
    throttle_scope = "questions"

    def _lecon(self, request, pk, slug, cle):
        groupe, rattachement, version = _contexte(request, pk, slug)
        etape = get_object_or_404(version.etapes, cle=cle)
        if not garde_trace(request, groupe, rattachement.parcours):
            return groupe, rattachement, etape, Response({"detail": "Réservé aux élèves."}, status=status.HTTP_403_FORBIDDEN)
        if not etat_etape(request.user, groupe, rattachement, etape)[1]:
            raise Http404
        return groupe, rattachement, etape, None

    def get(self, request, pk, slug, cle):
        groupe, rattachement, etape, refus = self._lecon(request, pk, slug, cle)
        if refus:
            return refus
        miennes = c.questions_de_l_eleve(request.user).filter(groupe=groupe, parcours=rattachement.parcours, cle_etape=cle)
        return Response({
            "reperes": [{k: r[k] for k in ("n", "type", "titre")} for r in c.reperes_de(etape)],
            "questions": lister(avec_non_lus(miennes), 20), "hibou": hibou.etat_pour(request.user),
        })

    def post(self, request, pk, slug, cle):
        groupe, rattachement, etape, refus = self._lecon(request, pk, slug, cle)
        if refus:
            return refus
        d, pieces = _lire(request)
        au_hibou = d["vers"] == "hibou"
        if au_hibou and (non := _refus_hibou(request, request.user)):
            return non
        q = c.creer(request.user, groupe, rattachement.parcours, etape, repere=d["repere"], texte=d["texte"].strip(),
                    pieces=pieces, pour_prof=not au_hibou)
        if au_hibou:
            hibou.demander(q)
        return Response(detail(q, prof=False), status=status.HTTP_201_CREATED)


class MesQuestions(APIView):
    """L'élève : l'historique de ses questions dans une classe, les plus récentes d'abord."""

    def get(self, request, pk):
        groupe = get_object_or_404(groupes_comme_eleve(request.user), pk=pk)
        qs = avec_non_lus(c.questions_de_l_eleve(request.user).filter(groupe=groupe))
        if request.query_params.get("compte") == "1":
            return Response({"total": qs.count(), "non_lues": qs.filter(non_lus__gt=0).count()})
        return Response(lister(qs, 100))


class QuestionsRecues(APIView):
    """Le prof : ?etat=attente (par défaut), toutes, ou hibou (les échanges avec l'IA qu'il veut relire)."""

    def get(self, request):
        if not groupes_enseignes(request.user).exists():
            raise Http404
        qs, voulu = c.questions_du_prof(request.user), request.query_params.get("etat", "attente")
        if voulu == "attente":
            qs = qs.filter(attend_prof=True).order_by("active_le")
        elif voulu == "hibou":
            qs = qs.filter(messages__auteur=Auteur.HIBOU).distinct()
        else:
            qs = qs.filter(pour_prof=True)
        return Response({"questions": lister(qs, 100), "en_attente": c.questions_du_prof(request.user).filter(attend_prof=True).count()})


class _Question(APIView):
    def _question(self, request, pk):
        prof = request.query_params.get("comme") == "prof"
        qs = c.questions_du_prof(request.user) if prof else c.questions_de_l_eleve(request.user)
        return get_object_or_404(qs, pk=pk), prof


class DetailQuestion(_Question):
    def get(self, request, pk):
        q, prof = self._question(request, pk)
        if not prof:
            q.messages.filter(lu_le__isnull=True).exclude(auteur=Auteur.ELEVE).update(lu_le=timezone.now())
            marquer_lus(request.user, f"question:{q.id}:")
        return Response(detail(q, prof=prof))

    def patch(self, request, pk):
        q, prof = self._question(request, pk)
        d = request.data if isinstance(request.data, dict) else {}
        if prof and isinstance(d.get("classee"), bool):
            c.clore(q) if d["classee"] else c.rouvrir(q)
        elif prof and isinstance(d.get("fausse"), bool):
            champ = serializers.UUIDField()
            m = get_object_or_404(q.messages.filter(auteur=Auteur.HIBOU), pk=champ.run_validation(d.get("message")))
            m.fausse = d["fausse"]
            m.save(update_fields=["fausse"])
            JournalAudit.noter(request, "hibou_reponse_signalee", q.id, fausse=m.fausse)
        elif not prof and d.get("comprise") is True:
            c.clore(q, comprise=True)
        elif not prof and d.get("transmettre") is True:
            c.rouvrir(q)
        else:
            return Response({"detail": "Action inconnue."}, status=status.HTTP_400_BAD_REQUEST)
        return Response(detail(q, prof=prof))


class MessagesQuestion(_Question):
    throttle_classes = [LimiteEleve]
    throttle_scope = "messages_question"

    def post(self, request, pk):
        q, prof = self._question(request, pk)
        d, pieces = _lire(request)
        texte = d["texte"].strip()
        if not texte and not pieces:
            return Response({"detail": "Écris un message, ou ajoute une photo ou un vocal."}, status=status.HTTP_400_BAD_REQUEST)
        if prof:
            m = c.ajouter(q, Auteur.PROF, request.user, texte, pieces)
            titre = resume(q)["etape_titre"]
            noter_rappel(q.eleve, "question", f"question:{q.id}:{m.id}", f"Ton prof a répondu à ta question sur « {titre} ».",
                         f"/classe/{q.groupe_id}/questions/{q.id}")
        else:
            au_hibou = d["vers"] == "hibou"
            if au_hibou:
                if c.hibou_reflechit(q):
                    return Response({"detail": "Attends la réponse du hibou."}, status=status.HTTP_409_CONFLICT)
                if non := _refus_hibou(request, request.user):
                    return non
            c.ajouter(q, Auteur.ELEVE, request.user, texte, pieces, pour_prof=not au_hibou)
            if au_hibou:
                hibou.demander(q)
        return Response(detail(q, prof=prof), status=status.HTTP_201_CREATED)


class RelancerHibou(_Question):
    """Le hibou n'a pas pu répondre (panne, délai) : l'élève réessaie sans réécrire sa question."""

    throttle_classes = [LimiteEleve]
    throttle_scope = "messages_question"

    def post(self, request, pk):
        q = get_object_or_404(c.questions_de_l_eleve(request.user), pk=pk)
        dernier = q.messages.last()
        if c.hibou_reflechit(q) or not q.hibou_etat or dernier is None or dernier.auteur != Auteur.ELEVE:
            return Response({"detail": "Rien à relancer."}, status=status.HTTP_409_CONFLICT)
        if non := _refus_hibou(request, request.user):
            return non
        hibou.demander(q)
        return Response(detail(q, prof=False))


class DetailPieceQuestion(APIView):
    def get(self, request, pk):
        piece = get_object_or_404(PieceQuestion.objects.select_related("message"), pk=pk)
        ids = {"pk": piece.message.question_id}
        if not (c.questions_de_l_eleve(request.user).filter(**ids).exists() or c.questions_du_prof(request.user).filter(**ids).exists()):
            raise Http404
        return p.reponse(piece, request)
