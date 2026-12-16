"""Aide à la correction par IA : éteinte par défaut, accord obligatoire, rien d'écrit dans la copie, rien de personnel envoyé."""
import json

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from conftest import connecter
from comptes.models import JournalAudit
from devoirs import fichiers
from devoirs.models import Devoir, Photo, Rendu
from ia import fournisseur
from ia.models import AccordIA, PropositionIA

pytestmark = pytest.mark.django_db
BAREME = [{"intitule": "Condition écrite", "points": 1}, {"intitule": "Domaine donné", "points": 2}]
JPEG = b"\xff\xd8\xff\xe0" + b"0" * 64


def reponse_ia(points=(1, 1.5), **plus):
    corps = {"points": list(points), "commentaire": "Bon début.", "erreurs": ["Ligne 2 : borne fermée à tort"], **plus}
    return {"content": [{"type": "text", "text": "Voici :\n" + json.dumps(corps)}], "usage": {"input_tokens": 900, "output_tokens": 80}}


@pytest.fixture
def copie(terminale, creer_eleve):
    prof, eleve = creer_eleve(terminale, role="prof"), creer_eleve(terminale)
    devoir = Devoir.objects.create(groupe=terminale, type="libre", titre="DS 1", consigne="Trouve le domaine.", note_sur=3,
                                   bareme=BAREME, cree_par=prof)
    rendu = Rendu.objects.create(devoir=devoir, eleve=eleve, texte="D = [2 ; 3]", rendu_le=timezone.now())
    fichiers.creer(Photo, JPEG, rendu=rendu, cote=Photo.Cote.ELEVE, type_mime="image/jpeg")
    return {"prof": connecter(APIClient(), prof), "eleve": eleve, "rendu": rendu, "url": f"/api/devoirs/{devoir.id}/eleves/{eleve.id}/ia/"}


@pytest.fixture
def allumee(settings):
    settings.IA_ACTIVE, settings.IA_CLE, settings.IA_MODELE, settings.IA_PAR_JOUR = True, "cle-d-essai", "modele-d-essai", 2


@pytest.fixture
def appels(monkeypatch):
    """Remplace le seul endroit qui parle au fournisseur : on garde ce qui serait parti."""
    partis = []

    def faux(corps):
        partis.append(corps)
        return reponse_ia()
    monkeypatch.setattr(fournisseur, "envoyer", faux)
    return partis


def test_eteinte_par_defaut_rien_ne_part(copie, appels):
    AccordIA.objects.create(eleve=copie["eleve"])
    etat = copie["prof"].get(copie["url"]).data
    assert etat["active"] is False and etat["possible"] is False and "pas activée" in etat["raison"]
    assert copie["prof"].post(copie["url"] + "proposer/").status_code == 503
    assert appels == [] and not PropositionIA.objects.exists()


def test_sans_accord_rien_ne_part(copie, allumee, appels):
    r = copie["prof"].post(copie["url"] + "proposer/")
    assert r.status_code == 409 and "accord" in r.data["detail"] and appels == []


def test_proposition_sans_donnee_personnelle_et_sans_toucher_la_copie(copie, allumee, appels):
    AccordIA.objects.create(eleve=copie["eleve"])
    r = copie["prof"].post(copie["url"] + "proposer/")
    assert r.status_code == 200 and r.data["proposition"]["points"] == [1.0, 1.5] and r.data["reste_aujourd_hui"] == 1
    parti = json.dumps(appels[0], ensure_ascii=False)
    eleve = copie["eleve"]
    for secret in (eleve.prenom, eleve.nom, eleve.telephone, str(eleve.id), "Terminale"):
        assert secret not in parti
    assert "Trouve le domaine." in parti and "Condition écrite" in parti and appels[0]["messages"][0]["content"][1]["type"] == "image"
    rendu = Rendu.objects.get(pk=copie["rendu"].pk)
    assert rendu.note is None and rendu.commentaire == "" and rendu.points_bareme == []   # l'IA propose, le prof décide
    trace = PropositionIA.objects.get()
    assert trace.reussie and trace.jetons_entree == 900 and JournalAudit.objects.filter(action="ia_proposition").exists()
    assert copie["prof"].get(copie["url"]).data["derniere"]["commentaire"] == "Bon début."


def test_plafond_par_jour(copie, allumee, appels):
    AccordIA.objects.create(eleve=copie["eleve"])
    assert [copie["prof"].post(copie["url"] + "proposer/").status_code for _ in range(3)] == [200, 200, 409]
    assert len(appels) == 2


@pytest.mark.parametrize("brut", [
    {"content": [{"type": "text", "text": "Je ne peux pas."}]},
    reponse_ia(points=[1]), reponse_ia(points=["un", 2]), {"erreur": "x"},
])
def test_reponse_inexploitable(copie, allumee, monkeypatch, brut):
    AccordIA.objects.create(eleve=copie["eleve"])
    monkeypatch.setattr(fournisseur, "envoyer", lambda corps: brut)
    assert copie["prof"].post(copie["url"] + "proposer/").status_code == 502
    assert PropositionIA.objects.get().reussie is False


def test_les_points_sont_plafonnes_au_bareme():
    proposition, _ = fournisseur.lire_reponse(reponse_ia(points=[9, -3]), BAREME)
    assert proposition["points"] == [1.0, 0.0]


def test_un_eleve_ou_un_prof_d_ailleurs_ne_voit_rien(copie, allumee, prepa, creer_eleve):
    for compte in (copie["eleve"], creer_eleve(prepa, role="prof")):
        client = connecter(APIClient(), compte)
        assert client.get(copie["url"]).status_code == 404 and client.post(copie["url"] + "proposer/").status_code == 404


def test_l_accord_est_note_et_retire_par_l_admin_seul(copie, admin, allumee, appels):
    url = f"/api/admin/eleves/{copie['eleve'].id}/accord-ia/"
    assert copie["prof"].post(url).status_code == 403
    client = connecter(APIClient(), admin)
    assert client.post(url).data == {"accord": True} and client.get(url).data["accord"] is True
    copie["prof"].post(copie["url"] + "proposer/")
    assert client.delete(url).data == {"accord": False}
    assert not PropositionIA.objects.exists()   # retirer l'accord efface ce qui était gardé
    assert {"ia_accord_note", "ia_accord_retire"} <= set(JournalAudit.objects.values_list("action", flat=True))
