"""Lot 39 : « Mon profil » change le mot de passe par `moi/mot-de-passe/` (route de la V1). On vérifie ce qui protège
le compte : il faut être connecté, connaître l'ancien mot de passe, en choisir un assez long, et les essais sont
limités (sinon une session volée permettrait de deviner l'ancien mot de passe sans fin)."""
import pytest

from comptes.models import JournalAudit
from conftest import MDP, connecter

pytestmark = pytest.mark.django_db
ROUTE = "/api/moi/mot-de-passe/"


def test_il_faut_etre_connecte(client_api):
    r = client_api.post(ROUTE, {"actuel": MDP, "nouveau": "Une-phrase-assez-longue-2027"}, format="json")
    assert r.status_code in (401, 403)


def test_ancien_mot_de_passe_faux_refuse(client_api, terminale, creer_eleve):
    eleve = creer_eleve(terminale)
    connecter(client_api, eleve)
    r = client_api.post(ROUTE, {"actuel": "pas-le-bon-2026", "nouveau": "Une-phrase-assez-longue-2027"}, format="json")
    assert r.status_code == 400 and "actuel" in r.data
    eleve.refresh_from_db()
    assert eleve.check_password(MDP)
    assert not JournalAudit.objects.filter(action="mot_de_passe_change").exists()


def test_nouveau_trop_court_refuse(client_api, terminale, creer_eleve):
    eleve = creer_eleve(terminale)
    connecter(client_api, eleve)
    r = client_api.post(ROUTE, {"actuel": MDP, "nouveau": "court"}, format="json")
    assert r.status_code == 400 and "nouveau" in r.data


def test_les_essais_sont_limites(client_api, terminale, creer_eleve, settings):
    eleve = creer_eleve(terminale)
    connecter(client_api, eleve)
    codes = [client_api.post(ROUTE, {"actuel": f"essai-{i}-faux", "nouveau": "Une-phrase-assez-longue-2027"}, format="json").status_code
             for i in range(11)]
    assert codes[:10] == [400] * 10
    assert codes[10] == 429
