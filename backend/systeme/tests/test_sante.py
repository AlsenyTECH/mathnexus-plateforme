"""Lot 1g : /api/sante/, lue par le moniteur de disponibilité (sans compte, sans rien révéler)."""
from unittest import mock

import pytest

URL = "/api/sante/"


@pytest.mark.django_db
def test_sante_repond_sans_compte_et_ne_dit_que_l_etat(client_api):
    r = client_api.get(URL)
    assert r.status_code == 200
    assert r.json() == {"etat": "ok", "base": "ok", "cache": "ok", "disque": "ok"}
    assert "sessionid" not in r.cookies
    assert r["Cache-Control"].startswith("no-store")


@pytest.mark.django_db
def test_base_injoignable_donne_503(client_api):
    with mock.patch("systeme.sante.verifier_base", side_effect=Exception("boum")):
        r = client_api.get(URL)
    assert r.status_code == 503
    assert r.json()["etat"] == "erreur" and r.json()["base"] == "erreur"
    assert "boum" not in r.content.decode()  # aucun détail technique vers l'extérieur


@pytest.mark.django_db
def test_cache_injoignable_donne_503(client_api):
    with mock.patch("systeme.sante.verifier_cache", side_effect=Exception("redis")):
        r = client_api.get(URL)
    assert r.status_code == 503 and r.json()["cache"] == "erreur"


@pytest.mark.django_db
def test_disque_presque_plein_donne_503(client_api):
    with mock.patch("systeme.sante.octets_libres", return_value=10 * 1024 * 1024):
        r = client_api.get(URL)
    assert r.status_code == 503 and r.json()["disque"] == "erreur"


@pytest.mark.django_db
def test_sante_en_lecture_seule(client_api):
    assert client_api.post(URL, {}).status_code == 405
