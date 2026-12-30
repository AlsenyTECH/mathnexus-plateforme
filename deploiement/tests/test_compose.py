"""Règles du docker-compose.yml de production, vérifiées sur la configuration résolue par Docker Compose.

On ne lit pas le YAML à la main : `docker compose config --format json` donne exactement ce que Docker
lancera (variables du .env remplacées, valeurs par défaut appliquées). Sans Docker (poste Windows sans
Docker), ces tests sont sautés ; ils tournent en CI et sur le serveur.

Lancer : python -m pytest ../deploiement/tests   (depuis backend/)
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RACINE = Path(__file__).resolve().parents[2]
COMPOSE = RACINE / "docker-compose.yml"

ENV_PRODUCTION = """\
POSTGRES_PASSWORD=essai
DOMAINE=203-0-113-10.sslip.io
"""

pytestmark = pytest.mark.skipif(shutil.which("docker") is None, reason="Docker absent")


def configuration(tmp_path, env=ENV_PRODUCTION):
    """Configuration résolue, avec un .env d'essai (jamais le vrai)."""
    shutil.copy(COMPOSE, tmp_path / "docker-compose.yml")
    (tmp_path / ".env").write_text(env, encoding="utf-8")
    r = subprocess.run(
        ["docker", "compose", "config", "--format", "json"],
        cwd=tmp_path, capture_output=True, text=True,
    )
    return r


@pytest.fixture
def services(tmp_path):
    r = configuration(tmp_path)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)["services"]


def ports_publies(service):
    return {(int(p["published"]), p.get("protocol", "tcp")) for p in service.get("ports", [])}


def test_seul_caddy_publie_des_ports_et_seulement_80_et_443(services):
    # Docker ouvre lui-même les ports publiés, en passant AVANT le pare-feu UFW :
    # un port publié par erreur (5432, 6379, 8000) serait ouvert sur Internet.
    for nom, service in services.items():
        if nom != "web":
            assert not service.get("ports"), f"{nom} ne doit publier aucun port"
    assert ports_publies(services["web"]) == {(80, "tcp"), (443, "tcp"), (443, "udp")}


def test_redis_est_persistant(services):
    redis = services["redis"]
    commande = " ".join(redis["command"])
    assert "--appendonly yes" in commande
    assert any(v["target"] == "/data" and v["type"] == "volume" for v in redis.get("volumes", []))


def test_caddy_garde_ses_certificats(services):
    # Sans volume /data, Caddy redemanderait ses certificats à chaque redémarrage
    # et finirait bloqué par les limites de Let's Encrypt.
    cibles = {v["target"] for v in services["web"].get("volumes", []) if v["type"] == "volume"}
    assert {"/data", "/config"} <= cibles


def test_postgres_garde_ses_donnees(services):
    assert any(v["target"] == "/var/lib/postgresql/data" and v["type"] == "volume" for v in services["db"]["volumes"])


def test_tout_redemarre_apres_un_redemarrage_du_serveur(services):
    for nom, service in services.items():
        assert service.get("restart") == "unless-stopped", nom


def test_journaux_limites_en_taille(services):
    for nom, service in services.items():
        options = service.get("logging", {}).get("options", {})
        assert options.get("max-size") and options.get("max-file"), nom


def test_l_api_attend_une_base_et_un_redis_prets(services):
    dependances = services["api"]["depends_on"]
    assert dependances["db"]["condition"] == "service_healthy"
    assert dependances["redis"]["condition"] == "service_healthy"
    assert "REDIS_URL" in services["api"]["environment"]


def test_l_api_dit_quand_elle_est_vraiment_prete(services):
    # Lot 1d : « docker compose up --wait » attend les conteneurs « healthy ». Sans contrôle de santé, l'API serait
    # « prête » dès le lancement du conteneur, avant les migrations et gunicorn, et un déploiement cassé passerait.
    sante = services["api"]["healthcheck"]
    commande = " ".join(sante["test"])
    assert "/api/auth/session/" in commande
    # Django refuse un Host inconnu (DisallowedHost) et redirige le HTTP vers HTTPS : le contrôle doit se présenter
    # comme Caddy le fait (premier nom autorisé, X-Forwarded-Proto: https), sinon l'API ne serait jamais « healthy ».
    assert "DJANGO_ALLOWED_HOSTS" in commande and "X-Forwarded-Proto" in commande
    assert sante.get("start_period"), "laisser le temps aux migrations et à l'import des parcours au démarrage"


def test_caddy_recoit_le_domaine(services):
    assert services["web"]["environment"]["DOMAINE"] == "203-0-113-10.sslip.io"


@pytest.mark.parametrize("manquante", ["POSTGRES_PASSWORD", "DOMAINE"])
def test_refuse_de_demarrer_sans_les_variables_obligatoires(tmp_path, manquante):
    # Un DOMAINE oublié ferait servir le site en HTTP simple, sans erreur visible.
    env = "".join(l + "\n" for l in ENV_PRODUCTION.splitlines() if not l.startswith(manquante))
    r = configuration(tmp_path, env)
    assert r.returncode != 0
    assert manquante in r.stderr


def test_les_ports_peuvent_changer_pour_un_essai_local(tmp_path):
    r = configuration(tmp_path, ENV_PRODUCTION + "DOMAINE=:80\nPORT_HTTP=8080\nPORT_HTTPS=8443\n")
    assert r.returncode == 0, r.stderr
    web = json.loads(r.stdout)["services"]["web"]
    assert ports_publies(web) == {(8080, "tcp"), (8443, "tcp"), (8443, "udp")}


def test_les_fichiers_des_devoirs_vivent_dans_un_volume_de_l_api(services):
    # Lot 1c : photos de copies et sujets joints. Sans volume nommé, ils disparaîtraient à chaque reconstruction.
    api = services["api"]
    assert any(v["target"] == "/app/fichiers" and v["type"] == "volume" for v in api.get("volumes", []))
    assert api["environment"]["FICHIERS_RACINE"] == "/app/fichiers"


def test_caddy_n_a_jamais_acces_aux_fichiers_des_devoirs(services):
    # Les fichiers ne sont servis que par l'API, après vérification des droits : Caddy ne doit pas pouvoir les lire.
    assert all(v["target"] != "/app/fichiers" and v.get("source") != "fichiers" for v in services["web"].get("volumes", []))


def test_les_fichiers_d_un_poste_de_developpement_n_entrent_pas_dans_l_image():
    # backend/fichiers peut contenir des photos d'essai (ou réelles) : jamais dans l'image Docker.
    lignes = (RACINE / "backend" / ".dockerignore").read_text(encoding="utf-8").split()
    assert "fichiers/" in lignes


def test_celery_worker_et_beat_sans_ports(services):
    # Lot 6 : un worker et un seul beat, même image que l'API, après une API prête (migrations faites).
    for nom in ("worker", "beat"):
        s = services[nom]
        assert not s.get("ports")
        assert s["environment"]["REDIS_URL"].startswith("redis://redis:")
        assert s["depends_on"]["api"]["condition"] == "service_healthy"
    assert services["worker"]["command"][:4] == ["celery", "-A", "config", "worker"]
    assert services["beat"]["command"][:4] == ["celery", "-A", "config", "beat"]


def test_seul_le_worker_partage_les_fichiers_de_l_api(services):
    # Lots 50 et 51 : le worker lit la photo d'une question pour le hibou et efface les vieux vocaux. Le même volume, au
    # même endroit, sinon il chercherait dans un dossier vide. Beat ne fait que réveiller : il n'en a pas besoin.
    montes = {v["source"]: v["target"] for v in services["worker"].get("volumes", [])}
    assert montes == {"fichiers": "/app/fichiers"} and services["worker"]["environment"]["FICHIERS_RACINE"] == "/app/fichiers"
    assert not services["beat"].get("volumes")
