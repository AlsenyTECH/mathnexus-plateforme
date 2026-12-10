"""Lot 20 : la bibliothèque (documents PDF par matière et par chapitre, visibles dans toutes les classes du chapitre)."""
import copy
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from comptes.models import JournalAudit
from conftest import connecter
from contenus.importation import importer_paquet
from contenus.models import Matiere, Rattachement
from contenus.paquet import construire_paquet
from contenus.tests.test_paquets_et_lecture import FICHIERS, manifeste
from ressources.models import Document, Ressource
from ressources.tests.test_series import PDF, pdf

pytestmark = pytest.mark.django_db


@pytest.fixture
def chapitres(admin, terminale, prepa):
    """Nombres complexes (maths) rattaché à la Terminale ET à la prépa ; Cinématique (physique) à la Terminale."""
    v = importer_paquet(construire_paquet(manifeste(), FICHIERS), par=admin)
    v.publier()
    m = copy.deepcopy(manifeste())
    m["parcours"].update(slug="cinematique", titre="Cinématique", matiere="Sciences physiques")
    p = importer_paquet(construire_paquet(m, FICHIERS), par=admin)
    p.publier()
    Rattachement.objects.create(groupe=terminale, parcours=v.parcours)
    Rattachement.objects.create(groupe=prepa, parcours=v.parcours)
    Rattachement.objects.create(groupe=terminale, parcours=p.parcours)
    return Matiere.objects.get(nom="Mathématiques"), Matiere.objects.get(nom="Sciences physiques")


@pytest.fixture
def prof_maths(chapitres, terminale, creer_eleve):
    u = creer_eleve(terminale, role="prof", matieres=[chapitres[0]])
    return u, connecter(APIClient(), u)


def deposer(client, matiere, parcours="nombres-complexes", **autres):
    donnees = {"matiere": matiere.id, "parcours": parcours, "type": "serie", "titre": "Série 1", "enonce": pdf(), **autres}
    return client.post("/api/bibliotheque/ressources/", donnees, format="multipart")


def test_un_document_du_chapitre_apparait_dans_toutes_les_classes(chapitres, terminale, prepa, prof_maths, creer_eleve):
    maths, _ = chapitres
    _, prof = prof_maths
    r = deposer(prof, maths, corrige=pdf("c.pdf"))
    assert r.status_code == 201, r.data
    assert JournalAudit.objects.filter(action="ressource_deposee").exists()
    for classe in (terminale, prepa):
        eleve = connecter(APIClient(), creer_eleve(classe))
        liste = eleve.get(f"/api/groupes/{classe.id}/ressources/?parcours=nombres-complexes").data
        assert [x["titre"] for x in liste] == ["Série 1"]
        assert liste[0]["corrige"] is None and "publiee" not in liste[0]  # rien de ce que seul le prof voit
        assert eleve.get(liste[0]["enonce"]).status_code == 200
        assert eleve.get(f"/api/ressources/{liste[0]['id']}/corrige/").status_code == 403


def test_brouillon_et_corrige_publies_par_le_prof(chapitres, terminale, prof_maths, creer_eleve):
    maths, _ = chapitres
    _, prof = prof_maths
    rid = deposer(prof, maths, publier="false", corrige=pdf("c.pdf")).data["id"]
    eleve = connecter(APIClient(), creer_eleve(terminale))
    url = f"/api/groupes/{terminale.id}/ressources/"
    assert eleve.get(url).data == []
    assert eleve.get(f"/api/ressources/{rid}/enonce/").status_code == 404  # un brouillon n'existe pas pour l'élève
    assert prof.get(url).data[0]["publiee"] is False  # le prof le voit dans sa classe
    prof.patch(f"/api/bibliotheque/ressources/{rid}/", {"publier": True}, format="json")
    assert eleve.get(url).data[0]["corrige_disponible"] is False
    prof.patch(f"/api/bibliotheque/ressources/{rid}/", {"corrige_publie_le": (timezone.now() - timedelta(minutes=1)).isoformat()}, format="json")
    assert eleve.get(f"/api/ressources/{rid}/corrige/").status_code == 200


def test_masquer_pour_une_classe(chapitres, terminale, prepa, prof_maths, creer_eleve, admin):
    maths, _ = chapitres
    _, prof = prof_maths
    rid = deposer(prof, maths).data["id"]
    # Le prof masque pour sa Terminale : les élèves de Terminale ne le voient plus, ceux de prépa si.
    r = prof.patch(f"/api/bibliotheque/ressources/{rid}/", {"masquer_pour": str(terminale.id), "masque": True}, format="json")
    assert r.status_code == 200 and r.data["masquee"] is True
    assert connecter(APIClient(), creer_eleve(terminale)).get(f"/api/groupes/{terminale.id}/ressources/").data == []
    assert len(connecter(APIClient(), creer_eleve(prepa)).get(f"/api/groupes/{prepa.id}/ressources/").data) == 1
    # Il ne peut pas masquer pour une classe où il n'enseigne pas.
    assert prof.patch(f"/api/bibliotheque/ressources/{rid}/", {"masquer_pour": str(prepa.id)}, format="json").status_code == 404
    assert JournalAudit.objects.filter(action="ressource_masquee").count() == 1


def test_seule_la_matiere_enseignee(chapitres, terminale, prof_maths, creer_eleve):
    _, physique = chapitres
    _, prof = prof_maths
    assert deposer(prof, physique, parcours="cinematique").status_code == 403
    assert prof.get(f"/api/bibliotheque/ressources/?matiere={physique.id}").status_code == 404
    eleve = connecter(APIClient(), creer_eleve(terminale))
    assert deposer(eleve, chapitres[0]).status_code == 403
    assert eleve.get("/api/bibliotheque/").data == []
    # Un chapitre d'une autre matière est refusé.
    assert deposer(prof, chapitres[0], parcours="cinematique").status_code == 400


def test_seul_l_auteur_modifie_ou_supprime(chapitres, terminale, prof_maths, creer_eleve, admin):
    maths, _ = chapitres
    _, prof = prof_maths
    rid = deposer(prof, maths).data["id"]
    collegue = connecter(APIClient(), creer_eleve(terminale, role="prof", matieres=[maths]))
    assert collegue.patch(f"/api/bibliotheque/ressources/{rid}/", {"titre": "X"}, format="json").status_code == 404
    assert collegue.delete(f"/api/bibliotheque/ressources/{rid}/").status_code == 404
    # Il la voit quand même dans la bibliothèque (même matière, même organisation), sans pouvoir la modifier.
    vue = collegue.get(f"/api/bibliotheque/ressources/?matiere={maths.id}").data
    assert vue[0]["modifiable"] is False
    assert prof.delete(f"/api/bibliotheque/ressources/{rid}/").status_code == 204
    assert not Ressource.objects.exists() and not Document.objects.exists()


def test_hors_classe_tout_est_404(chapitres, prepa, prof_maths, creer_eleve, organisation, annee):
    from organisations.models import Groupe

    maths, _ = chapitres
    _, prof = prof_maths
    rid = deposer(prof, maths).data["id"]
    autre = Groupe.objects.create(organisation=organisation, annee=annee, nom="Seconde", cycle="lycee")
    eleve = connecter(APIClient(), creer_eleve(autre))
    assert eleve.get(f"/api/ressources/{rid}/enonce/").status_code == 404
    assert eleve.get(f"/api/groupes/{prepa.id}/ressources/").status_code == 404
    assert APIClient().get(f"/api/ressources/{rid}/enonce/").status_code in (401, 403)


def test_sujets_d_examen_par_matiere(chapitres, terminale, prof_maths, creer_eleve):
    maths, _ = chapitres
    _, prof = prof_maths
    r = deposer(prof, maths, parcours="", type="sujet", titre="Bac S 2025", examen="Bac", annee=2025)
    assert r.status_code == 201 and r.data["parcours"] is None
    eleve = connecter(APIClient(), creer_eleve(terminale))
    liste = eleve.get(f"/api/groupes/{terminale.id}/ressources/?type=sujet&matiere={maths.id}").data
    assert [(x["titre"], x["examen"], x["annee"]) for x in liste] == [("Bac S 2025", "Bac", 2025)]
    biblio = prof.get("/api/bibliotheque/").data
    assert biblio[0]["nom"] == "Mathématiques" and biblio[0]["sans_chapitre"] == 1
    assert biblio[0]["chapitres"][0]["slug"] == "nombres-complexes"


def test_un_fichier_qui_n_est_pas_un_pdf_est_refuse(chapitres, prof_maths):
    from django.core.files.uploadedfile import SimpleUploadedFile

    _, prof = prof_maths
    faux = SimpleUploadedFile("x.pdf", b"<html>pas un pdf</html>", content_type="application/pdf")
    assert deposer(prof, chapitres[0], enonce=faux).status_code == 400
    assert PDF.startswith(b"%PDF")
