"""Lot 16 : banque d'exercices par notion, partagée entre les profs d'une même organisation."""
import pytest
from rest_framework.test import APIClient

from comptes.models import JournalAudit
from conftest import connecter
from organisations.models import Groupe, Organisation
from ressources.models import Exercice

pytestmark = pytest.mark.django_db
EXO = {"notion": "Nombres complexes — forme exponentielle", "titre": "Exercice type", "difficulte": 2,
       "enonce": "Écrire $1+i$ sous forme exponentielle.", "corrige": "$\\sqrt2 e^{i\\pi/4}$"}


@pytest.fixture
def profs(terminale, prepa, creer_eleve):
    return creer_eleve(terminale, role="prof"), creer_eleve(prepa, role="prof")


def test_creer_et_retrouver_par_notion(profs):
    p1, p2 = profs
    c1 = connecter(APIClient(), p1)
    r = c1.post("/api/banque/", EXO, format="json")
    assert r.status_code == 201, r.data
    c1.post("/api/banque/", {**EXO, "notion": "Suites", "titre": "Autre"}, format="json")
    # même organisation : l'autre prof le voit et peut le donner, mais pas le modifier
    c2 = connecter(APIClient(), p2)
    assert [e["titre"] for e in c2.get("/api/banque/?notion=Suites").data] == ["Autre"]
    assert {n["notion"]: n["nombre"] for n in c2.get("/api/banque/notions/").data} == {EXO["notion"]: 1, "Suites": 1}
    assert c2.get("/api/banque/?q=exponentielle").data[0]["corrige"] == EXO["corrige"]
    assert c2.patch(f"/api/banque/{r.data['id']}/", {"titre": "X"}, format="json").status_code == 403
    assert c1.patch(f"/api/banque/{r.data['id']}/", {"titre": "Exercice 1"}, format="json").status_code == 200
    assert c1.delete(f"/api/banque/{r.data['id']}/").status_code == 204
    assert JournalAudit.objects.filter(action="exercice_supprime").exists()


def test_banque_fermee_aux_eleves_et_aux_autres_organisations(terminale, annee, creer_eleve, profs):
    connecter(APIClient(), profs[0]).post("/api/banque/", EXO, format="json")
    eleve = creer_eleve(terminale)
    assert connecter(APIClient(), eleve).get("/api/banque/").status_code == 403
    autre_org = Organisation.objects.create(nom="Autre école")
    ailleurs = Groupe.objects.create(organisation=autre_org, annee=annee, nom="3e A", cycle="college")
    etranger = creer_eleve(ailleurs, role="prof")
    c = connecter(APIClient(), etranger)
    assert c.get("/api/banque/").data == []
    assert c.get(f"/api/banque/{Exercice.objects.get().id}/").status_code == 404


@pytest.mark.parametrize("champ,valeur", [("notion", ""), ("titre", ""), ("difficulte", 4), ("enonce", ""), ("enonce", "x" * 20001)])
def test_exercice_valide(profs, champ, valeur):
    r = connecter(APIClient(), profs[0]).post("/api/banque/", {**EXO, champ: valeur}, format="json")
    assert r.status_code == 400 and champ in r.data
