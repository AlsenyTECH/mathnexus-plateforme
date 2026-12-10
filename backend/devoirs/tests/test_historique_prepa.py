"""Lot 2 : reprise de l'historique de l'ancienne application prépa (export CSV de Supabase).

Par défaut la commande ne fait que montrer ce qu'elle ferait ; --appliquer écrit, une seule fois (relancer ne
crée pas de doublon). Chaque évaluation devient un devoir libre corrigé de l'élève, visible dans sa fiche.
"""
import pytest
from django.core.management import CommandError, call_command

from comptes.models import JournalAudit
from devoirs.models import Devoir, Rendu

pytestmark = pytest.mark.django_db

CSV = (
    "﻿date;titre;note;note_sur;commentaire\n"
    "2026-10-03;Évaluation 1 — matrices;14,5;20;Bien, attention aux signes.\n"
    "2026-10-10;Évaluation 2 — systèmes;9;20;\n"
)


@pytest.fixture
def fichier(tmp_path):
    f = tmp_path / "export.csv"
    f.write_text(CSV, encoding="utf-8")
    return f


@pytest.fixture
def eleve(prepa, creer_eleve):
    return creer_eleve(prepa)


def lancer(fichier, eleve, prepa, *options):
    call_command("importer_historique_prepa", str(fichier), "--telephone", eleve.telephone,
                 "--groupe", str(prepa.id), *options)


def test_a_blanc_par_defaut_rien_n_est_ecrit(fichier, eleve, prepa, capsys):
    lancer(fichier, eleve, prepa)
    assert "2 évaluation(s) à reprendre" in capsys.readouterr().out
    assert not Devoir.objects.exists()


def test_appliquer_cree_des_devoirs_corriges_une_seule_fois(fichier, eleve, prepa, admin):
    lancer(fichier, eleve, prepa, "--appliquer")
    lancer(fichier, eleve, prepa, "--appliquer")   # relancé : aucun doublon
    assert Devoir.objects.count() == 2
    d = Devoir.objects.get(titre="Évaluation 1 — matrices")
    assert d.eleve == eleve and d.groupe == prepa and d.type == Devoir.Type.LIBRE
    r = Rendu.objects.get(devoir=d)
    assert float(r.note) == 14.5 and r.commentaire == "Bien, attention aux signes."
    assert r.rendu_le and r.corrige_le and str(r.rendu_le.date()) == "2026-10-03"
    j = JournalAudit.objects.filter(action="historique_prepa_importe").order_by("cree_le", "id")
    assert [e.details for e in j] == [{"crees": 2, "deja_la": 0}, {"crees": 0, "deja_la": 2}]  # chaque passage tracé


def test_colonnes_de_supabase_reconnues_et_virgule(tmp_path, eleve, prepa):
    f = tmp_path / "e.csv"
    f.write_text("created_at,title,score,max_score,feedback\n2026-11-01T08:30:00Z,Interro,7,10,Ok\n", encoding="utf-8")
    lancer(f, eleve, prepa, "--appliquer")
    d = Devoir.objects.get()
    assert d.titre == "Interro" and float(d.note_sur) == 10 and float(d.rendus.get().note) == 7


@pytest.mark.parametrize("contenu,message", [
    ("date;titre\n2026-10-03;X\n", "note"),
    ("date;titre;note\npas une date;X;3\n", "ligne 2"),
    ("date;titre;note;note_sur\n2026-10-03;X;25;20\n", "ligne 2"),
])
def test_lignes_invalides_refusees_sans_rien_ecrire(tmp_path, eleve, prepa, contenu, message):
    f = tmp_path / "e.csv"
    f.write_text(contenu, encoding="utf-8")
    with pytest.raises(CommandError, match=message):
        lancer(f, eleve, prepa, "--appliquer")
    assert not Devoir.objects.exists()


def test_l_eleve_doit_etre_dans_la_classe(fichier, prepa, terminale, creer_eleve):
    autre = creer_eleve(terminale)
    with pytest.raises(CommandError, match="pas inscrit"):
        lancer(fichier, autre, prepa, "--appliquer")
