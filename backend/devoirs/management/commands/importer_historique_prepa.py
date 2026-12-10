"""Lot 2 : reprend l'historique de l'ancienne application prépa (Supabase) depuis un export CSV.

    python manage.py importer_historique_prepa export.csv --telephone 77xxxxxxx --groupe <id> [--appliquer]

Sans --appliquer, rien n'est écrit : la commande dit ce qu'elle ferait. Avec --appliquer, chaque ligne devient un
devoir libre de l'élève, rendu et corrigé (note, commentaire), daté du jour de l'évaluation : il apparaît dans sa
fiche, son tableau de bord et le bilan parent. Relancer ne crée pas de doublon (même titre et même date).
Tout est écrit en une transaction : une ligne invalide, et rien n'est écrit.

Colonnes reconnues (séparateur ; ou ,) :
    date        date, created_at, passee_le
    titre       titre, title, nom, evaluation
    note        note, score, points
    note_sur    note_sur, max, max_score, total, bareme   (20 par défaut)
    commentaire commentaire, comment, feedback, remarque  (facultatif)
"""
import csv
import io
from datetime import date, datetime, time
from decimal import Decimal, InvalidOperation
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from comptes.models import JournalAudit, Utilisateur
from comptes.telephone import normaliser_telephone
from devoirs.models import Devoir, Rendu
from organisations.models import Groupe, Inscription

ALIAS = {
    "date": ("date", "created_at", "passee_le"),
    "titre": ("titre", "title", "nom", "evaluation"),
    "note": ("note", "score", "points"),
    "note_sur": ("note_sur", "max", "max_score", "total", "bareme"),
    "commentaire": ("commentaire", "comment", "feedback", "remarque"),
}
MARQUE = "Repris de l'ancienne application prépa."


def lire_date(texte):
    texte = texte.strip()
    try:
        d = datetime.fromisoformat(texte.replace("Z", "+00:00"))
    except ValueError:
        try:
            d = datetime.combine(datetime.strptime(texte, "%d/%m/%Y").date(), time(12))
        except ValueError:
            raise ValueError("date illisible") from None
    if isinstance(d, date) and not isinstance(d, datetime):
        d = datetime.combine(d, time(12))
    if d.tzinfo is None:
        d = d.replace(hour=d.hour or 12)
        d = timezone.make_aware(d)
    return d


def lire_nombre(texte):
    try:
        return Decimal(texte.strip().replace(",", "."))
    except InvalidOperation:
        raise ValueError("nombre illisible") from None


def lire_lignes(chemin):
    texte = Path(chemin).read_text(encoding="utf-8-sig")
    separateur = ";" if texte.splitlines()[0].count(";") >= texte.splitlines()[0].count(",") else ","
    lecteur = csv.DictReader(io.StringIO(texte), delimiter=separateur)
    entetes = {h.strip().lower(): h for h in lecteur.fieldnames or []}
    colonnes = {}
    for nom, alias in ALIAS.items():
        trouve = next((entetes[a] for a in alias if a in entetes), None)
        if trouve:
            colonnes[nom] = trouve
    manquantes = [n for n in ("date", "titre", "note") if n not in colonnes]
    if manquantes:
        raise CommandError(f"colonne(s) absente(s) : {', '.join(manquantes)} (voir l'aide de la commande)")
    lignes, problemes = [], []
    for i, brut in enumerate(lecteur, start=2):
        try:
            titre = (brut[colonnes["titre"]] or "").strip()[:200]
            if not titre:
                raise ValueError("titre vide")
            note = lire_nombre(brut[colonnes["note"]])
            sur = lire_nombre(brut[colonnes["note_sur"]]) if colonnes.get("note_sur") and brut[colonnes["note_sur"]].strip() else Decimal(20)
            if not (0 <= note <= sur) or sur <= 0:
                raise ValueError(f"note {note} hors de 0 à {sur}")
            lignes.append({
                "date": lire_date(brut[colonnes["date"]] or ""), "titre": titre, "note": note, "note_sur": sur,
                "commentaire": (brut.get(colonnes.get("commentaire", ""), "") or "").strip(),
            })
        except ValueError as e:
            problemes.append(f"ligne {i} : {e}")
    if problemes:
        raise CommandError("; ".join(problemes))
    return lignes


class Command(BaseCommand):
    help = "Reprend l'historique de l'ancienne application prépa depuis un export CSV (à blanc sans --appliquer)."

    def add_arguments(self, parser):
        parser.add_argument("fichier")
        parser.add_argument("--telephone", required=True, help="téléphone de l'élève (compte déjà créé)")
        parser.add_argument("--groupe", required=True, help="identifiant de la classe « Parcours prépa »")
        parser.add_argument("--appliquer", action="store_true", help="écrire (sinon : seulement montrer)")

    def handle(self, fichier, telephone, groupe, appliquer, **_):
        try:
            eleve = Utilisateur.objects.get(telephone=normaliser_telephone(telephone))
            classe = Groupe.objects.get(pk=groupe)
        except (Utilisateur.DoesNotExist, Groupe.DoesNotExist, ValueError) as e:
            raise CommandError(f"élève ou classe introuvable ({e.__class__.__name__})") from None
        if not Inscription.objects.filter(utilisateur=eleve, groupe=classe, statut=Inscription.Statut.VALIDEE).exists():
            raise CommandError("cet élève n'est pas inscrit (validé) dans cette classe")
        lignes = lire_lignes(fichier)
        self.stdout.write(f"{len(lignes)} évaluation(s) à reprendre pour {eleve.prenom} ({classe.nom}).")
        if not appliquer:
            for l in lignes:
                self.stdout.write(f"  {l['date']:%d/%m/%Y}  {l['titre']}  {l['note']}/{l['note_sur']}")
            self.stdout.write("À blanc : rien n'est écrit. Relancer avec --appliquer.")
            return
        crees = deja = 0
        with transaction.atomic():
            for l in lignes:
                devoir, cree = Devoir.objects.get_or_create(
                    groupe=classe, eleve=eleve, titre=l["titre"], date_limite=l["date"],
                    defaults={"type": Devoir.Type.LIBRE, "consigne": MARQUE, "note_sur": l["note_sur"], "cree_le": l["date"]},
                )
                if not cree:
                    deja += 1
                    continue
                Rendu.objects.create(devoir=devoir, eleve=eleve, rendu_le=l["date"], note=l["note"],
                                     commentaire=l["commentaire"], corrige_le=l["date"])
                crees += 1
            JournalAudit.objects.create(action="historique_prepa_importe", cible=str(eleve.id),
                                        details={"crees": crees, "deja_la": deja})
        self.stdout.write(f"Fait : {crees} devoir(s) créé(s), {deja} déjà présent(s).")
