"""Lot 24 : durée des sessions selon le rôle, « Déconnecter mes autres appareils »."""
import pytest
from rest_framework.test import APIClient

from comptes import sessions
from comptes.models import JournalAudit, SessionAppareil
from conftest import MDP

MIN, HEURE, JOUR = 60, 3600, 24 * 3600


@pytest.fixture
def horloge(monkeypatch):
    """Une horloge que le test fait avancer."""
    etat = {"t": 1_800_000_000.0}
    monkeypatch.setattr(sessions, "maintenant", lambda: etat["t"])

    def avancer(secondes):
        etat["t"] += secondes

    return avancer


def se_connecter(utilisateur, client=None):
    client = client or APIClient()
    r = client.post("/api/auth/connexion/", {"telephone": utilisateur.telephone, "mot_de_passe": MDP}, format="json")
    assert r.status_code == 200, r.content
    return client


def connecte(client):
    return client.get("/api/auth/session/").json()["utilisateur"] is not None


def test_admin_deconnecte_apres_2_h_sans_activite(admin, horloge):
    c = se_connecter(admin)
    horloge(119 * MIN)
    assert connecte(c)                       # l'activité repousse l'échéance…
    horloge(119 * MIN)
    assert connecte(c)                       # …toujours connecté après presque 4 h actives
    horloge(121 * MIN)
    r = c.get("/api/auth/session/")
    assert r.json()["utilisateur"] is None and r.json()["expiree"] is True
    assert c.get("/api/auth/session/").json()["expiree"] is False   # prévenu une seule fois
    assert JournalAudit.objects.filter(action="session_expiree", cible=str(admin.id)).exists()


def test_admin_deconnecte_apres_12_h_meme_actif(admin, horloge):
    c = se_connecter(admin)
    for n in range(1, 30):                   # une requête toutes les 25 min
        horloge(25 * MIN)
        if n * 25 * MIN <= 12 * HEURE:
            assert connecte(c), n
        else:
            assert not connecte(c)           # 12 h 05 après la connexion : fermée malgré l'activité
            break
    else:
        pytest.fail("la session aurait dû se fermer")


def test_prof_a_la_meme_limite_que_l_admin(terminale, creer_eleve, horloge):
    prof = creer_eleve(terminale, role="prof")
    c = se_connecter(prof)
    horloge(121 * MIN)
    assert not connecte(c)


def test_eleve_garde_sa_session_plusieurs_jours(terminale, creer_eleve, horloge):
    eleve = creer_eleve(terminale)
    c = se_connecter(eleve)
    horloge(6 * JOUR)
    assert connecte(c)                       # 6 jours sans venir : encore connecté
    horloge(7 * JOUR + MIN)
    assert not connecte(c)                   # plus de 7 jours sans activité : fermée


def test_eleve_deconnecte_apres_30_jours_meme_actif(terminale, creer_eleve, horloge):
    eleve = creer_eleve(terminale)
    c = se_connecter(eleve)
    for _ in range(29):
        horloge(JOUR)
        assert connecte(c)
    horloge(JOUR + MIN)
    assert not connecte(c)


def test_api_repond_401_session_expiree(admin, horloge):
    c = se_connecter(admin)
    horloge(121 * MIN)
    r = c.get("/api/admin/tableau/")
    assert r.status_code == 401
    assert r.json()["code"] == "session_expiree"
    assert c.get("/api/admin/tableau/").status_code == 403   # ensuite : simplement plus connecté


def test_l_appareil_expire_est_retire(admin, horloge):
    c = se_connecter(admin)
    assert SessionAppareil.objects.filter(utilisateur=admin).count() == 1
    horloge(121 * MIN)
    c.get("/api/auth/session/")
    assert SessionAppareil.objects.filter(utilisateur=admin).count() == 0


def test_le_cookie_suit_l_inactivite_permise(admin, terminale, creer_eleve):
    c = se_connecter(admin)
    assert c.session.get_expiry_age() == 2 * HEURE
    eleve = creer_eleve(terminale)
    c2 = se_connecter(eleve)
    assert c2.session.get_expiry_age() == 7 * JOUR


def test_session_ouverte_avant_le_lot_24_commence_maintenant(admin, horloge):
    c = APIClient()
    c.force_login(admin)                     # comme une session ouverte avant le lot 24 (rien de noté)
    assert connecte(c)
    horloge(119 * MIN)
    assert connecte(c)
    horloge(121 * MIN)
    assert not connecte(c)


def test_deconnecter_mes_autres_appareils(terminale, creer_eleve):
    eleve = creer_eleve(terminale)
    ici, ailleurs = se_connecter(eleve), se_connecter(eleve)
    r = ici.post("/api/moi/deconnecter-autres/")
    assert r.status_code == 200 and r.json()["deconnectes"] == 1
    assert connecte(ici)
    assert not connecte(ailleurs)
    assert SessionAppareil.objects.filter(utilisateur=eleve).count() == 1
    assert JournalAudit.objects.filter(action="autres_appareils_deconnectes", cible=str(eleve.id)).exists()


def test_deconnecter_les_autres_demande_une_session(client_api):
    assert client_api.post("/api/moi/deconnecter-autres/").status_code == 403


def test_changer_son_mot_de_passe_garde_cet_appareil_et_ferme_les_autres(terminale, creer_eleve):
    eleve = creer_eleve(terminale)
    ici, ailleurs = se_connecter(eleve), se_connecter(eleve)
    r = ici.post("/api/moi/mot-de-passe/", {"actuel": MDP, "nouveau": "UnAutreMotDePasse93"}, format="json")
    assert r.status_code == 200, r.content
    assert connecte(ici) and not connecte(ailleurs)
    cle = ici.session.session_key
    assert list(SessionAppareil.objects.filter(utilisateur=eleve).values_list("cle_session", flat=True)) == [cle]
