"""05_env.sh : fabrique le .env du serveur avec trois questions seulement.

Le script est lancé dans une copie temporaire du dépôt, ses réponses arrivent par l'entrée standard.
On vérifie le fichier produit, puis ce que Docker Compose en lit vraiment (mot de passe avec $ et #).
"""
import json
import shutil
import stat
import subprocess
from pathlib import Path

import pytest

RACINE = Path(__file__).resolve().parents[2]
SCRIPT = RACINE / "deploiement" / "serveur" / "05_env.sh"
MDP = "Provisoire$Essai#2026!"

pytestmark = pytest.mark.skipif(shutil.which("bash") is None, reason="bash absent (Windows)")


def lancer(depot, reponses, ip="203.0.113.10", sudo_user=None):
    script = depot / "deploiement" / "serveur" / "05_env.sh"
    script.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(SCRIPT, script)
    return subprocess.run(
        ["bash", str(script)], input=reponses, capture_output=True, text=True,
        env={"PATH": "/usr/bin:/bin:/usr/local/bin", "IP_SERVEUR": ip, **({"SUDO_USER": sudo_user} if sudo_user else {})},
    )


def lire_env(chemin):
    lignes = chemin.read_text(encoding="utf-8").splitlines()
    return dict(l.split("=", 1) for l in lignes if l and not l.startswith("#"))


@pytest.fixture
def depot(tmp_path):
    return tmp_path


REPONSES = f"775148833\nAlseny\nN'Diaye\n{MDP}\n{MDP}\n"


def test_fabrique_un_env_complet_et_prive(depot):
    r = lancer(depot, REPONSES)
    assert r.returncode == 0, r.stderr
    env_fichier = depot / ".env"
    assert stat.S_IMODE(env_fichier.stat().st_mode) == 0o600
    v = lire_env(env_fichier)
    assert v["DOMAINE"] == "203-0-113-10.sslip.io"
    assert v["DJANGO_ALLOWED_HOSTS"] == "203-0-113-10.sslip.io"
    assert v["DJANGO_CSRF_TRUSTED_ORIGINS"] == "https://203-0-113-10.sslip.io"
    assert v["DJANGO_DEBUG"] == "0" and v["DJANGO_SSL_REDIRECT"] == "1"
    assert len(v["DJANGO_SECRET_KEY"]) >= 50 and len(v["POSTGRES_PASSWORD"]) >= 32
    assert v["ADMIN_TELEPHONE"] == "775148833"
    assert MDP not in r.stdout, "le mot de passe ne s'affiche jamais"


def test_deux_lancements_donnent_des_secrets_differents(tmp_path):
    a, b = tmp_path / "a", tmp_path / "b"
    lancer(a, REPONSES)
    lancer(b, REPONSES)
    assert lire_env(a / ".env")["DJANGO_SECRET_KEY"] != lire_env(b / ".env")["DJANGO_SECRET_KEY"]


def test_n_ecrase_jamais_un_env_existant(depot):
    # Le mot de passe de PostgreSQL n'est lu qu'à la création de la base : le changer la rendrait inaccessible.
    (depot / ".env").write_text("POSTGRES_PASSWORD=ancien\n")
    r = lancer(depot, REPONSES)
    assert r.returncode != 0
    assert (depot / ".env").read_text() == "POSTGRES_PASSWORD=ancien\n"


@pytest.mark.parametrize("reponses", [
    f"77abc\nAlseny\nDiallo\n{MDP}\n{MDP}\n",               # téléphone invalide
    "775148833\nAlseny\nDiallo\ncourt\ncourt\n",              # mot de passe trop court
    f"775148833\nAlseny\nDiallo\n{MDP}\nautre-chose-long-123\n",  # confirmation différente
])
def test_refuse_les_reponses_invalides_sans_rien_ecrire(depot, reponses):
    r = lancer(depot, reponses)
    assert r.returncode != 0
    assert not (depot / ".env").exists()


@pytest.mark.skipif(shutil.which("docker") is None, reason="Docker absent")
def test_docker_compose_lit_les_valeurs_telles_quelles(depot):
    # $ et # ont un sens pour Docker Compose : le mot de passe et le nom doivent arriver intacts.
    assert lancer(depot, REPONSES).returncode == 0
    shutil.copy(RACINE / "docker-compose.yml", depot / "docker-compose.yml")
    r = subprocess.run(["docker", "compose", "config", "--format", "json"], cwd=depot,
                       capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    services = json.loads(r.stdout)["services"]
    api = services["api"]["environment"]
    # La sortie de « config » est elle-même un fichier compose : un $ littéral y est écrit $$.
    assert api["ADMIN_MOT_DE_PASSE_PROVISOIRE"].replace("$$", "$") == MDP
    assert api["ADMIN_NOM"] == "N'Diaye"
    assert services["web"]["environment"]["DOMAINE"] == "203-0-113-10.sslip.io"


def test_refuse_d_etre_lance_avec_sudo(depot):
    # Avec sudo, le .env appartiendrait à root : en 600, le compte ubuntu (et docker compose) ne pourrait pas le lire.
    r = lancer(depot, REPONSES, sudo_user="ubuntu")
    assert r.returncode != 0
    assert "sudo" in r.stderr
    assert not (depot / ".env").exists()
