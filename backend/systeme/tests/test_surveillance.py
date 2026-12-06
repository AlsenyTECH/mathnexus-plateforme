"""Lot 1g : suivi des erreurs (Sentry), désactivé sans SENTRY_DSN, sans données personnelles."""
from unittest import mock

import pytest

from systeme import surveillance


def test_sans_dsn_rien_n_est_envoye():
    with mock.patch("sentry_sdk.init") as init:
        assert surveillance.configurer_sentry("") is False
    init.assert_not_called()


def test_avec_dsn_aucune_donnee_personnelle():
    with mock.patch("sentry_sdk.init") as init:
        assert surveillance.configurer_sentry("https://cle@exemple.ingest.sentry.io/1", "production") is True
    options = init.call_args.kwargs
    assert options["send_default_pii"] is False
    assert options["traces_sample_rate"] == 0
    assert options["environment"] == "production"
    assert options["before_send"] is surveillance.nettoyer_evenement


def test_nettoyer_evenement_retire_cookies_corps_et_identite():
    evenement = {
        "request": {"url": "https://app.mathnexus.net/api/moi/?t=secret", "cookies": {"sessionid": "x"},
                    "data": {"mot_de_passe": "x"}, "headers": {"Cookie": "x", "X-Csrftoken": "y"},
                    "query_string": "t=secret"},
        "user": {"id": 7, "email": "e@x", "username": "+221770000000", "ip_address": "1.2.3.4"},
    }
    propre = surveillance.nettoyer_evenement(evenement, {})
    assert propre["request"] == {"url": "https://app.mathnexus.net/api/moi/"}
    assert propre["user"] == {"id": 7}


@pytest.mark.django_db
def test_erreur_du_navigateur_journalisee_sans_l_adresse_complete(client_api):
    with mock.patch("systeme.vues.journal") as journal:
        r = client_api.post("/api/erreurs-client/", {
            "message": "TypeError: x is undefined", "source": "/assets/index.js", "ligne": 12,
            "page": "/classe/abc?code=SECRET",
        }, format="json")
    assert r.status_code == 204
    texte = " ".join(str(a) for a in journal.warning.call_args.args)
    assert "TypeError" in texte and "/classe/abc" in texte and "SECRET" not in texte


@pytest.mark.django_db
def test_erreur_du_navigateur_validee_et_limitee(client_api):
    assert client_api.post("/api/erreurs-client/", {"message": ""}, format="json").status_code == 400
    assert client_api.post("/api/erreurs-client/", {"message": "x" * 2000}, format="json").status_code == 400
    codes = [client_api.post("/api/erreurs-client/", {"message": "e"}, format="json").status_code for _ in range(25)]
    assert 429 in codes
