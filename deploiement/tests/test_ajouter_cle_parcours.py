"""ajouter_cle_parcours.sh : ajoute l'empreinte d'une nouvelle clé sans retirer les anciennes."""
import hashlib
import shutil
import stat
import subprocess
from pathlib import Path

import pytest

RACINE = Path(__file__).resolve().parents[2]
SCRIPT = RACINE / "deploiement" / "serveur" / "ajouter_cle_parcours.sh"

pytestmark = pytest.mark.skipif(shutil.which("bash") is None or shutil.which("sha256sum") is None,
                                reason="bash ou sha256sum absent (Windows)")


def lancer(depot, sudo_user=None):
    script = depot / "deploiement" / "serveur" / "ajouter_cle_parcours.sh"
    script.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(SCRIPT, script)
    env = {"PATH": "/usr/bin:/bin:/usr/local/bin", "SANS_REDEMARRER": "1"}
    if sudo_user:
        env["SUDO_USER"] = sudo_user
    return subprocess.run(["bash", str(script)], capture_output=True, text=True, env=env)


def cle_affichee(sortie):
    return [l for l in sortie.splitlines() if l.strip()][-1].strip()


def empreintes(chemin):
    ligne = [l for l in chemin.read_text().splitlines() if l.startswith("CLE_DEPLOIEMENT_SHA256=")]
    assert len(ligne) == 1
    return ligne[0].split("=", 1)[1].split(",")


def test_garde_l_ancienne_empreinte_et_ajoute_la_nouvelle(tmp_path):
    env = tmp_path / ".env"
    env.write_text("DJANGO_DEBUG=0\nCLE_DEPLOIEMENT_SHA256=aaaa\nPOSTGRES_PASSWORD=x$y#z\n")
    env.chmod(0o600)
    r = lancer(tmp_path)
    assert r.returncode == 0, r.stderr
    cle = cle_affichee(r.stdout)
    assert len(cle) >= 40
    assert empreintes(env) == ["aaaa", hashlib.sha256(cle.encode()).hexdigest()]
    contenu = env.read_text()
    assert "DJANGO_DEBUG=0" in contenu and "POSTGRES_PASSWORD=x$y#z" in contenu
    assert stat.S_IMODE(env.stat().st_mode) == 0o600
    assert cle not in contenu  # la clé elle-même n'est jamais écrite


def test_premiere_cle_et_cles_differentes(tmp_path):
    env = tmp_path / ".env"
    env.write_text("CLE_DEPLOIEMENT_SHA256=\n")
    premiere = cle_affichee(lancer(tmp_path).stdout)
    seconde = cle_affichee(lancer(tmp_path).stdout)
    assert premiere != seconde
    assert empreintes(env) == [hashlib.sha256(c.encode()).hexdigest() for c in (premiere, seconde)]


def test_refuse_sudo_et_env_absent(tmp_path):
    assert lancer(tmp_path).returncode != 0  # pas de .env
    (tmp_path / ".env").write_text("CLE_DEPLOIEMENT_SHA256=\n")
    assert lancer(tmp_path, sudo_user="alseny").returncode != 0
