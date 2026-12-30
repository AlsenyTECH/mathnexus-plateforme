"""Lot 41a : limites de connexion par compte et par adresse, pause après 10 échecs.

Deux adresses distinctes (REMOTE_ADDR) suffisent ici ; la lecture de l'adresse derrière Caddy a ses propres tests.
"""
import time
from types import SimpleNamespace

import pytest
from rest_framework.test import APIClient

from comptes.models import JournalAudit
from conftest import MDP, connecter, connecter_avec_code

pytestmark = pytest.mark.django_db

TEL, INCONNU = "772223344", "779999999"
ECOLE, AILLEURS = "41.82.1.1", "41.82.2.2"


@pytest.fixture
def horloge(monkeypatch):
    """Avance l'heure du cache (donc des compteurs) sans attendre."""
    h = SimpleNamespace(avance=0)
    faux = SimpleNamespace(time=lambda: time.time() + h.avance)
    monkeypatch.setattr("django.core.cache.backends.base.time", faux)
    monkeypatch.setattr("django.core.cache.backends.locmem.time", faux)
    monkeypatch.setattr("comptes.limites.time", faux)
    return h


def essai(telephone=TEL, mdp="faux", adresse=ECOLE):
    return APIClient().post("/api/auth/connexion/", {"telephone": telephone, "mot_de_passe": mdp}, format="json",
                            REMOTE_ADDR=adresse)


def dix_echecs(horloge, telephone=TEL, essayer=essai):
    for _ in range(2):
        for _ in range(5):
            essayer(telephone)
        horloge.avance += 61


# --- Par compte : 5 essais par minute ------------------------------------------------------------------

def test_cinq_essais_par_minute_et_par_compte_meme_depuis_plusieurs_adresses(creer_eleve, horloge):
    creer_eleve(telephone=TEL)
    assert [essai(adresse=f"41.82.3.{i}").status_code for i in range(6)] == [400] * 5 + [429]
    horloge.avance = 61
    assert essai(mdp=MDP).status_code == 200


def test_ecrire_le_numero_autrement_ne_donne_pas_d_essais_en_plus(creer_eleve):
    creer_eleve(telephone=TEL)
    ecritures = ["772223344", "77 222 33 44", "+221772223344", "00221772223344", "77-222-33-44", "77.222.33.44"]
    assert [essai(t).status_code for t in ecritures][-1] == 429


def test_un_compte_limite_ne_gene_pas_son_voisin(creer_eleve):
    creer_eleve(telephone=TEL)
    creer_eleve(telephone="772223355")
    for _ in range(6):
        essai()
    assert essai("772223355", MDP).status_code == 200


# --- Par adresse : 60 par minute --------------------------------------------------------------------------

def test_trente_eleves_sur_le_meme_wifi_se_connectent_en_une_minute(creer_eleve):
    eleves = [creer_eleve() for _ in range(30)]
    # Chacun se trompe une fois, puis entre : 60 essais en une minute depuis la même adresse.
    assert {essai(e.telephone).status_code for e in eleves} == {400}
    assert {essai(e.telephone, MDP).status_code for e in eleves} == {200}


def test_soixante_essais_par_minute_et_par_adresse(horloge):
    # Un numéro différent à chaque fois : la limite par compte ne joue jamais.
    codes = [essai(f"7711{i:05d}").status_code for i in range(61)]
    assert codes == [400] * 60 + [429]
    assert essai("771200000", adresse=AILLEURS).status_code == 400
    horloge.avance = 61
    assert essai("771200000").status_code == 400


def test_un_corps_illisible_compte_aussi_pour_l_adresse():
    codes = [essai("pas un numéro").status_code for _ in range(61)]
    assert codes[-1] == 429


# --- Pause de 15 minutes après 10 échecs ----------------------------------------------------------------------

def test_pause_de_quinze_minutes_apres_dix_echecs(creer_eleve, horloge):
    creer_eleve(telephone=TEL)
    dix_echecs(horloge)
    r = essai(mdp=MDP, adresse=AILLEURS)      # le bon mot de passe est refusé aussi : sinon il se devinerait
    assert r.status_code == 429
    assert "14 minutes" in r.data["detail"] and 0 < int(r["Retry-After"]) <= 15 * 60
    horloge.avance += 13 * 60
    assert essai(mdp=MDP).status_code == 429
    horloge.avance += 61
    assert essai(mdp=MDP).status_code == 200


def test_les_essais_pendant_la_pause_ne_la_prolongent_pas(creer_eleve, horloge):
    creer_eleve(telephone=TEL)
    dix_echecs(horloge)
    for _ in range(13):
        essai()
        horloge.avance += 61
    horloge.avance += 61
    assert essai(mdp=MDP).status_code == 200


def test_une_connexion_reussie_remet_les_echecs_a_zero(creer_eleve, horloge):
    creer_eleve(telephone=TEL)
    for _ in range(4):
        for _ in range(4):
            assert essai().status_code == 400
        assert essai(mdp=MDP).status_code == 200
        horloge.avance += 61


def test_meme_reponse_que_le_compte_existe_ou_non(creer_eleve, horloge):
    creer_eleve(telephone=TEL)

    def suite(telephone, adresse):
        reponses = []
        for _ in range(3):
            reponses += [essai(telephone, adresse=adresse) for _ in range(6)]
            horloge.avance += 61
        horloge.avance += 16 * 60
        # Les secondes peuvent différer d'une unité entre deux suites : on compare le texte et le statut.
        return [(r.status_code, r.data) for r in reponses]

    assert suite(TEL, ECOLE) == suite(INCONNU, AILLEURS)


def test_la_pause_est_notee_une_fois_au_journal(creer_eleve, horloge):
    eleve = creer_eleve(telephone=TEL)
    dix_echecs(horloge)
    essai()
    note = JournalAudit.objects.get(action="connexion_en_pause")
    assert note.cible == str(eleve.id) and note.adresse_ip == ECOLE
    dix_echecs(horloge, INCONNU)      # numéro sans compte : rien au journal (ce serait garder le numéro d'un inconnu)
    assert JournalAudit.objects.filter(action="connexion_en_pause").count() == 1


def test_un_nouveau_mot_de_passe_provisoire_leve_la_pause(creer_eleve, admin, horloge):
    eleve = creer_eleve(telephone=TEL)
    dix_echecs(horloge)
    r = connecter_avec_code(APIClient(), admin).post(f"/api/admin/comptes/{eleve.id}/reinitialiser-mot-de-passe/")
    assert essai(mdp=r.data["mot_de_passe_provisoire"]).status_code == 200


# --- L'admin Django (/gestion/login/) suit les mêmes règles ---------------------------------------------------

def essai_gestion(telephone="771000000", mdp="faux", adresse=AILLEURS):
    from django.test import Client

    return Client().post("/gestion/login/?next=/gestion/", {"username": telephone, "password": mdp}, REMOTE_ADDR=adresse)


def test_l_admin_django_partage_la_limite_du_compte(admin):
    for _ in range(3):
        essai("771000000")
    for _ in range(2):
        essai_gestion()
    r = essai_gestion(mdp=MDP)
    assert r.status_code == 200 and "Trop d’essais" in r.content.decode()      # 200 : le formulaire, pas la redirection
    assert essai("771000000", MDP).status_code == 429


def test_l_admin_django_compte_les_echecs_pour_la_pause(admin, horloge):
    dix_echecs(horloge, "771000000", essai_gestion)
    assert essai("771000000", MDP).status_code == 429


def test_un_mot_de_passe_vide_ne_remet_pas_les_echecs_a_zero(admin, horloge):
    for _ in range(2):
        for _ in range(5):
            essai_gestion()
        essai_gestion(mdp="")
        horloge.avance += 61
    assert essai_gestion(mdp=MDP).status_code == 200      # toujours en pause


def test_l_admin_django_suit_la_limite_par_adresse(admin):
    for i in range(60):
        essai(f"7711{i:05d}", adresse=AILLEURS)
    assert essai_gestion(mdp=MDP).status_code == 200
    assert essai_gestion(mdp=MDP, adresse=ECOLE).status_code == 302
