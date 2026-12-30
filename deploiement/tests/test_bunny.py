"""09_bunny.sh : met les trois réglages Bunny dans le .env, après avoir vérifié la clé auprès de Bunny.

curl et docker sont remplacés par de faux programmes : aucun appel réel.
"""
import shutil
import stat
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "serveur" / "09_bunny.sh"
CLE_API, CLE_JETON = "aaaa1111-bbbb-2222-cccc333333-dddd-4444", "eeee5555-ffff-6666-aaaa-777777777777"
REPONSES = f"123456\n{CLE_API}\n{CLE_JETON}\n"
AVANT = "DOMAINE=app.exemple.test\nPOSTGRES_PASSWORD='a$b#c'\nBUNNY_CLE_API=ancienne\nLIMITE_CONNEXION=5/min\n"

pytestmark = pytest.mark.skipif(shutil.which("bash") is None, reason="bash absent (Windows)")


@pytest.fixture
def depot(tmp_path):
    (tmp_path / "deploiement" / "serveur").mkdir(parents=True)
    shutil.copy(SCRIPT, tmp_path / "deploiement" / "serveur")
    (tmp_path / ".env").write_text(AVANT)
    (tmp_path / "bin").mkdir()
    return tmp_path


def lancer(depot, reponses=REPONSES, code="200", **env):
    # Le faux curl note ses arguments et ce qu'il reçoit par l'entrée standard, puis rend le code HTTP voulu.
    for nom, corps in {"curl": f'echo "$@" > "{depot}/curl.args"; cat > "{depot}/curl.entree"; printf {code}',
                       "docker": f'echo "$@" >> "{depot}/docker.args"'}.items():
        f = depot / "bin" / nom
        f.write_text(f"#!/bin/bash\n{corps}\n")
        f.chmod(0o755)
    return subprocess.run(["bash", str(depot / "deploiement/serveur/09_bunny.sh")], input=reponses, text=True,
                          capture_output=True, env={"PATH": f"{depot}/bin:/usr/bin:/bin", **env})


def test_ecrit_les_reglages_et_relance(depot):
    r = lancer(depot)
    assert r.returncode == 0, r.stderr
    lignes = (depot / ".env").read_text().splitlines()
    assert lignes[:3] == ["DOMAINE=app.exemple.test", "POSTGRES_PASSWORD='a$b#c'", "LIMITE_CONNEXION=5/min"]
    assert lignes[3:] == ["BUNNY_BIBLIOTHEQUE=123456", f"BUNNY_CLE_API={CLE_API}", f"BUNNY_CLE_JETON={CLE_JETON}"]
    assert stat.S_IMODE((depot / ".env").stat().st_mode) == 0o600
    assert (depot / "docker.args").read_text().strip() == "compose up -d api worker beat"


def test_les_cles_ne_se_voient_nulle_part(depot):
    r = lancer(depot)
    assert CLE_API in (depot / "curl.entree").read_text()
    # Les arguments d'un programme sont visibles par « ps » : la clé n'y est pas.
    for texte in (r.stdout, r.stderr, (depot / "curl.args").read_text()):
        assert CLE_API not in texte and CLE_JETON not in texte


@pytest.mark.parametrize("reponses, code", [
    (REPONSES, "401"), (REPONSES, "404"), (REPONSES, "000"),             # clé refusée, bibliothèque inconnue, réseau
    (f"abc\n{CLE_API}\n{CLE_JETON}\n", "200"),                        # identifiant invalide
    (f"123456\n{CLE_API}\n{CLE_API}\n", "200"),                       # deux fois la même clé
    (f"123456\nav\"ec\n{CLE_JETON}\n", "200"),                       # caractère inattendu
])
def test_refus_sans_rien_changer(depot, reponses, code):
    assert lancer(depot, reponses, code).returncode != 0
    assert (depot / ".env").read_text() == AVANT
    assert not (depot / "docker.args").exists()


def test_refuse_sudo(depot):
    assert lancer(depot, SUDO_USER="ubuntu").returncode != 0
    assert (depot / ".env").read_text() == AVANT
