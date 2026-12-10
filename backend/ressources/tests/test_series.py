"""Lot 10 : séries d'exercices (PDF) d'un parcours, déposées par le prof de la classe.

Droits vérifiés côté serveur : seuls les élèves et profs de la classe (parcours rattaché) voient une série ; seul
le prof dépose, publie, supprime ; le corrigé n'est servi aux élèves qu'une fois publié (bouton ou date).
"""
from datetime import timedelta

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework.test import APIClient

from comptes.models import JournalAudit
from conftest import connecter
from contenus.importation import importer_paquet
from contenus.models import Rattachement
from contenus.paquet import construire_paquet
from contenus.tests.test_paquets_et_lecture import FICHIERS, manifeste
from devoirs.models import Devoir
from ressources.models import Serie

pytestmark = pytest.mark.django_db
PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"


def pdf(nom="serie.pdf", contenu=PDF):
    return SimpleUploadedFile(nom, contenu, content_type="application/pdf")


@pytest.fixture
def classe(admin, terminale):
    v = importer_paquet(construire_paquet(manifeste(), FICHIERS), par=admin)
    v.publier()
    Rattachement.objects.create(groupe=terminale, parcours=v.parcours)
    return terminale


@pytest.fixture
def prof(classe, creer_eleve):
    return connecter(APIClient(), creer_eleve(classe, role="prof"))


@pytest.fixture
def eleve(classe, creer_eleve):
    return connecter(APIClient(), creer_eleve(classe))


def url(classe):
    return f"/api/groupes/{classe.id}/parcours/nombres-complexes/series/"


def deposer(prof, classe, **champs):
    donnees = {"titre": "Série 1 — forme algébrique", "description": "12 exercices", "enonce": pdf(), **champs}
    return prof.post(url(classe), donnees, format="multipart")


def test_le_prof_depose_une_serie_avec_son_corrige(prof, classe):
    r = deposer(prof, classe, corrige=pdf("corrige.pdf"))
    assert r.status_code == 201, r.data
    s = Serie.objects.get()
    assert s.titre == "Série 1 — forme algébrique" and s.enonce and s.corrige and s.corrige_publie_le is None
    assert JournalAudit.objects.filter(action="serie_deposee").exists()


def test_l_eleve_voit_la_serie_mais_pas_le_corrige_non_publie(prof, eleve, classe):
    deposer(prof, classe, corrige=pdf("corrige.pdf"))
    s = Serie.objects.get()
    liste = eleve.get(url(classe)).data
    assert liste[0]["titre"] == s.titre and liste[0]["corrige_disponible"] is False
    assert "corrige_publie_le" not in liste[0]                      # date de publication future : non révélée
    r = eleve.get(f"/api/series/{s.id}/enonce/")
    assert r.status_code == 200 and r["Content-Type"] == "application/pdf" and b"".join(r.streaming_content) == PDF
    assert eleve.get(f"/api/series/{s.id}/corrige/").status_code == 403


def test_corrige_visible_une_fois_publie_par_bouton_ou_par_date(prof, eleve, classe):
    deposer(prof, classe, corrige=pdf("corrige.pdf"))
    s = Serie.objects.get()
    demain = (timezone.now() + timedelta(days=1)).isoformat()
    assert prof.patch(f"/api/series/{s.id}/", {"corrige_publie_le": demain}, format="json").status_code == 200
    assert eleve.get(f"/api/series/{s.id}/corrige/").status_code == 403    # pas avant la date
    assert prof.patch(f"/api/series/{s.id}/", {"publier_corrige": True}, format="json").status_code == 200
    assert eleve.get(url(classe)).data[0]["corrige_disponible"] is True
    assert eleve.get(f"/api/series/{s.id}/corrige/").status_code == 200


def test_seul_le_prof_de_la_classe_gere_les_series(prof, eleve, classe, prepa, creer_eleve):
    assert deposer(eleve, classe).status_code == 403
    deposer(prof, classe)
    s = Serie.objects.get()
    assert eleve.patch(f"/api/series/{s.id}/", {"publier_corrige": True}, format="json").status_code == 403
    assert eleve.delete(f"/api/series/{s.id}/").status_code == 403
    autre_prof = connecter(APIClient(), creer_eleve(prepa, role="prof"))
    autre_eleve = connecter(APIClient(), creer_eleve(prepa))
    for c in (autre_prof, autre_eleve):       # hors de la classe : la série n'existe pas pour eux
        assert c.get(url(classe)).status_code == 404
        assert c.get(f"/api/series/{s.id}/enonce/").status_code == 404
        assert c.patch(f"/api/series/{s.id}/", {"titre": "x"}, format="json").status_code == 404
    assert deposer(autre_prof, classe).status_code == 404


def test_fichiers_controles(prof, classe):
    assert deposer(prof, classe, enonce=pdf("x.pdf", b"<html>pas un pdf</html>")).status_code == 400
    assert deposer(prof, classe, enonce=pdf("x.pdf", PDF + b"0" * (11 * 1024 * 1024))).status_code == 400
    r = deposer(prof, classe, titre="")
    assert r.status_code == 400 and not Serie.objects.exists()


def test_supprimer_efface_les_fichiers(prof, classe, django_capture_on_commit_callbacks):
    deposer(prof, classe, corrige=pdf("corrige.pdf"))
    s = Serie.objects.get()
    noms = [s.enonce.fichier.name, s.corrige.fichier.name]
    from devoirs.stockage import stockage_prive
    with django_capture_on_commit_callbacks(execute=True):
        assert prof.delete(f"/api/series/{s.id}/").status_code == 204
    assert not Serie.objects.exists() and not any(stockage_prive().exists(n) for n in noms)


def test_une_serie_donnee_en_devoir(prof, eleve, classe):
    deposer(prof, classe)
    s = Serie.objects.get()
    r = prof.post(f"/api/groupes/{classe.id}/devoirs/", {"type": "serie", "serie": str(s.id), "titre": s.titre,
                                                        "date_limite": (timezone.now() + timedelta(days=3)).isoformat()},
                  format="json")
    assert r.status_code == 201, r.data
    d = Devoir.objects.get()
    assert d.serie == s and d.parcours.slug == "nombres-complexes"
    devoirs = eleve.get(f"/api/mes-devoirs/?groupe={classe.id}").data
    assert devoirs[0]["serie"] == {"id": str(s.id), "titre": s.titre}
    assert eleve.get(url(classe)).data[0]["devoir"]["date_limite"]


def test_serie_d_une_autre_classe_refusee_en_devoir(prof, classe, prepa, creer_eleve, admin):
    autre = connecter(APIClient(), admin)
    v = Serie.objects.model  # noqa: F841
    deposer(prof, classe)
    s = Serie.objects.get()
    p2 = connecter(APIClient(), creer_eleve(prepa, role="prof"))
    r = p2.post(f"/api/groupes/{prepa.id}/devoirs/", {"type": "serie", "serie": str(s.id), "titre": "x"}, format="json")
    assert r.status_code == 400
    assert autre  # l'admin voit tout : rien à prouver ici
