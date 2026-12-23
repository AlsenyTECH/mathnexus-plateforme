"""Lot 41a : le journal d'audit et les limites voient l'adresse de la personne, pas celle de Caddy.

En production, toute requête passe par Caddy : REMOTE_ADDR est l'adresse de Caddy, et Caddy ajoute l'adresse de la
personne à la fin de X-Forwarded-For. Tout ce qui se trouve avant a pu être écrit par la personne elle-même.
"""
import os
import subprocess
import sys
from pathlib import Path

import pytest
from django.test import RequestFactory

from comptes.adresse import adresse_client
from comptes.models import JournalAudit
from conftest import connecter

CADDY = "172.18.0.6"
ELEVE = "41.82.10.20"


@pytest.fixture
def derriere_caddy(settings):
    settings.REST_FRAMEWORK = {**settings.REST_FRAMEWORK, "NUM_PROXIES": 1}


def requete(xff=None, remote=CADDY):
    entetes = {"HTTP_X_FORWARDED_FOR": xff} if xff is not None else {}
    return RequestFactory().get("/", REMOTE_ADDR=remote, **entetes)


def test_derriere_caddy_on_lit_l_adresse_qu_il_transmet(derriere_caddy):
    assert adresse_client(requete(ELEVE)) == ELEVE


def test_une_adresse_ecrite_par_le_client_est_ignoree(derriere_caddy):
    assert adresse_client(requete(f"1.2.3.4, 5.6.7.8, {ELEVE}")) == ELEVE


@pytest.mark.parametrize("illisible", ["", "pas-une-adresse", "41.82.10.20:443", "<script>", "1.2.3.4,"])
def test_une_valeur_illisible_laisse_l_adresse_de_la_connexion(derriere_caddy, illisible):
    # PostgreSQL refuserait une valeur qui n'est pas une adresse : l'action elle-même échouerait.
    assert adresse_client(requete(illisible)) == CADDY


def test_ipv6_acceptee(derriere_caddy):
    assert adresse_client(requete("2001:db8::7")) == "2001:db8::7"


def test_sans_caddy_l_en_tete_ne_compte_pas():
    # Développement et tests : personne n'a posé cet en-tête à part le client.
    assert adresse_client(requete(ELEVE, remote="127.0.0.1")) == "127.0.0.1"


@pytest.mark.django_db
def test_le_journal_note_l_adresse_de_la_personne(derriere_caddy, client_api, admin):
    connecter(client_api, admin)
    r = client_api.post("/api/moi/deconnecter-autres/", REMOTE_ADDR=CADDY, HTTP_X_FORWARDED_FOR=f"6.6.6.6, {ELEVE}")
    assert r.status_code == 200
    assert JournalAudit.objects.get(action="autres_appareils_deconnectes").adresse_ip == ELEVE


@pytest.mark.parametrize("debug,attendu", [("0", "1"), ("1", "0")])
def test_un_seul_mandataire_en_production_aucun_en_local(debug, attendu):
    """Le vrai settings.py, dans un processus à part (les tests, eux, tournent toujours en DEBUG)."""
    r = subprocess.run(
        [sys.executable, "-c", "from config import settings; print(settings.REST_FRAMEWORK.get('NUM_PROXIES'))"],
        cwd=Path(__file__).resolve().parents[2], capture_output=True, text=True,
        env={**os.environ, "DJANGO_DEBUG": debug, "DJANGO_SECRET_KEY": "essai", "SENTRY_DSN": ""},
    )
    assert r.stdout.strip() == attendu, r.stderr
