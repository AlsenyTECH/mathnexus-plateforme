"""Tâches planifiées (lot 6), lancées par Celery Beat (voir config/celery.py) ; chacune est journalisée.

Elles restent de simples fonctions : on peut aussi les lancer à la main (`python manage.py shell`) ou dans un test.
"""
import functools
from datetime import timedelta

from celery import shared_task
from django.db.models import Q
from django.utils import timezone

from .models import JournalTache, Rappel


def journalisee(fonction):
    """Enregistre chaque passage (début, fin, résumé ou erreur) dans JournalTache."""
    @functools.wraps(fonction)
    def enveloppe(*args, **kwargs):
        j = JournalTache.objects.create(nom=fonction.__name__)
        try:
            resume = fonction(*args, **kwargs)
        except Exception as e:
            j.statut, j.resume, j.fin = "erreur", f"{type(e).__name__}: {e}"[:300], timezone.now()
            j.save()
            raise
        j.statut, j.resume, j.fin = "ok", str(resume or "")[:300], timezone.now()
        j.save()
        return resume
    return enveloppe


def _eleves_actifs():
    from comptes.models import Utilisateur
    from organisations.models import Inscription

    return Utilisateur.objects.filter(
        is_active=True, inscriptions__role=Inscription.Role.ELEVE, inscriptions__statut=Inscription.Statut.VALIDEE,
    ).distinct()


@shared_task
@journalisee
def preparer_nuit():
    """Met à jour le carnet d'erreurs de chaque élève (questions ratées) : la séance du jour est prête au réveil."""
    from evaluations import carnet

    n = 0
    for eleve in _eleves_actifs():
        carnet.synchroniser(eleve)
        n += 1
    return f"carnets préparés : {n}"


@shared_task
@journalisee
def creer_rappels():
    """Rappels du matin : devoir à rendre dans les 24 h (pas encore rendu), questions du carnet à revoir."""
    from devoirs.models import Devoir, Rendu
    from evaluations import carnet
    from organisations.models import Inscription

    maintenant = timezone.now()
    jour = timezone.localdate().isoformat()
    crees = 0
    bientot = Devoir.objects.filter(date_limite__gt=maintenant, date_limite__lte=maintenant + timedelta(hours=24))
    for d in bientot.select_related("groupe"):
        rendus = set(Rendu.objects.filter(devoir=d, rendu_le__isnull=False).values_list("eleve_id", flat=True))
        eleves = _eleves_actifs().filter(inscriptions__groupe=d.groupe, inscriptions__role=Inscription.Role.ELEVE)
        if d.eleve_id:
            eleves = eleves.filter(pk=d.eleve_id)
        for e in eleves.exclude(pk__in=rendus):
            _, cree = Rappel.objects.get_or_create(utilisateur=e, cle=f"devoir:{d.id}", defaults={
                "type": Rappel.Type.DEVOIR, "texte": f"« {d.titre} » est à rendre avant {timezone.localtime(d.date_limite):%H h %M} demain."[:200]
                if timezone.localtime(d.date_limite).date() > timezone.localdate() else f"« {d.titre} » est à rendre aujourd'hui."[:200],
                "lien": f"/classe/{d.groupe_id}/devoirs/{d.id}"})
            crees += cree
    for e in _eleves_actifs():
        for ins in e.inscriptions.filter(role=Inscription.Role.ELEVE, statut=Inscription.Statut.VALIDEE):
            n = carnet.a_revoir(e, ins.groupe, maintenant).count()
            if n:
                _, cree = Rappel.objects.get_or_create(utilisateur=e, cle=f"revision:{ins.groupe_id}:{jour}", defaults={
                    "type": Rappel.Type.REVISION, "texte": f"{n} question{'s' if n > 1 else ''} de ton carnet à revoir aujourd'hui.",
                    "lien": f"/classe/{ins.groupe_id}/carnet"})
                crees += cree
    return f"rappels créés : {crees}"


@shared_task
@journalisee
def menage():
    """Essais des profs (vue élève) de plus d'un jour, rappels lus de plus de 30 jours, présences des séances finies,
    vocaux des questions closes depuis six mois (lot 50 : ce sont des voix de mineurs)."""
    from evaluations.models import Tentative
    from seances.conversations import effacer_vieux_vocaux
    from seances.models import Presence

    maintenant = timezone.now()
    essais, _ = Tentative.objects.filter(essai=True, commencee_le__lt=maintenant - timedelta(days=1)).delete()
    rappels, _ = Rappel.objects.filter(Q(lu_le__lt=maintenant - timedelta(days=30)) | Q(cree_le__lt=maintenant - timedelta(days=90))).delete()
    presences, _ = Presence.objects.filter(seance__fin__isnull=False).delete()
    vocaux = effacer_vieux_vocaux(maintenant)
    return f"essais : {essais}, rappels : {rappels}, présences : {presences}, vocaux : {vocaux}"
