"""10_hibou.sh : met la clé de l'IA et allume (ou éteint) le hibou, après un essai de la clé.

curl et docker sont remplacés par de faux programmes : aucun appel réel.
"""
import json
import shutil
import stat
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "serveur" / "10_hibou.sh"
CLE = "sk-ant-" + "api03-" + "fausse_cle-" * 4   # en morceaux : ce n'est pas une clé, et rien ne doit y ressembler ici
AVANT = "DOMAINE=app.exemple.test\nPOSTGRES_PASSWORD='a$b#c'\nIA_CLE=ancienne\nHIBOU_ACTIF=0\nHIBOU_PAR_JOUR=10\nIA_MODELE=autre\n"

pytestmark = pytest.mark.skipif(shutil.which("bash") is None, reason="bash absent (Windows)")


@pytest.fixture
def depot(tmp_path):
    (tmp_path / "deploiement" / "serveur").mkdir(parents=True)
    shutil.copy(SCRIPT, tmp_path / "deploiement" / "serveur")
    (tmp_path / ".env").write_text(AVANT)
    (tmp_path / "bin").mkdir()
    return tmp_path


def lancer(depot, reponses=f"{CLE}\n\n", code="200", corps="{}", args=(), **env):
    (depot / "corps").write_text(corps)
    # Le faux curl note ses arguments et son entrée standard, puis rend le corps et le code HTTP voulus.
    for nom, contenu in {
        "curl": f'printf "%s\\n" "$@" > "{depot}/curl.args"; cat > "{depot}/curl.entree"; cat "{depot}/corps"; printf "\\n{code}"',
        "docker": f'echo "$@" >> "{depot}/docker.args"',
    }.items():
        f = depot / "bin" / nom
        f.write_text(f"#!/bin/bash\n{contenu}\n")
        f.chmod(0o755)
    return subprocess.run(["bash", str(depot / "deploiement/serveur/10_hibou.sh"), *args], input=reponses, text=True,
                          capture_output=True, env={"PATH": f"{depot}/bin:/usr/bin:/bin", **env})


@pytest.mark.parametrize("choix, modele", [("", "claude-sonnet-5-6"), ("1", "claude-sonnet-5-6"), ("2", "claude-haiku-5-5")])
def test_allume_avec_le_modele_choisi(depot, choix, modele):
    r = lancer(depot, f"{CLE}\n{choix}\n")
    assert r.returncode == 0, r.stderr
    assert (depot / ".env").read_text().splitlines() == [
        "DOMAINE=app.exemple.test", "POSTGRES_PASSWORD='a$b#c'", "HIBOU_PAR_JOUR=10", "IA_MODELE=autre",
        f"IA_CLE={CLE}", f"HIBOU_MODELE={modele}", "HIBOU_ACTIF=1"]
    assert stat.S_IMODE((depot / ".env").stat().st_mode) == 0o600
    assert (depot / "docker.args").read_text().strip() == "compose up -d api worker"
    # L'essai porte sur le modèle choisi : une clé juste avec un modèle refusé ne doit pas passer.
    args = (depot / "curl.args").read_text().splitlines()
    assert json.loads(args[args.index("--data") + 1])["model"] == modele


def test_accepte_une_cle_personnelle(depot):
    # Format des clés créées depuis fin 2026 dans la Console (« compte associé »).
    cle = "sk-ant-" + "usr-" + "1_5_fausse-" * 5
    assert lancer(depot, f"{cle}\n\n").returncode == 0
    assert f"IA_CLE={cle}" in (depot / ".env").read_text().splitlines()


def test_la_cle_ne_se_voit_nulle_part(depot):
    r = lancer(depot)
    assert CLE in (depot / "curl.entree").read_text()
    for texte in (r.stdout, r.stderr, (depot / "curl.args").read_text()):
        assert CLE not in texte


@pytest.mark.parametrize("options, message", [
    ({"code": "401"}, "refuse la clé"),
    ({"code": "400", "corps": '{"error":{"message":"Your credit balance is too low"}}'}, "crédits"),
    ({"code": "400"}, "code 400"),
    ({"code": "404"}, "modèle"),
    ({"code": "000"}, "code 000"),
    ({"reponses": "sk-ant-" + "oat01-" + "a" * 40 + "\n\n"}, "abonnement"),
    ({"reponses": "sk-ant-" + "admin01-" + "a" * 40 + "\n\n"}, "administration"),
    ({"reponses": "cd ~/mathnexus\n\n"}, "14 caractères"),   # autre chose dans le presse-papiers
    ({"code": "400", "corps": '{"error":{"message":"must include the anthropic-workspace-id header"}}'}, "Default"),
    ({"reponses": f'{CLE}"x\n\n'}, "mal collée"),
    ({"reponses": f"{CLE}\n3\n"}, "1 ou 2"),
    ({"SUDO_USER": "ubuntu"}, "sans sudo"),
    ({"args": ("allumer",)}, "Usage"),
])
def test_refus_sans_rien_changer(depot, options, message):
    r = lancer(depot, **options)
    assert r.returncode != 0 and message in r.stderr
    assert (depot / ".env").read_text() == AVANT
    assert not (depot / "docker.args").exists()


def test_eteindre_garde_la_cle(depot):
    assert lancer(depot).returncode == 0
    (depot / "curl.args").unlink()
    r = lancer(depot, "", args=("eteindre",))
    assert r.returncode == 0, r.stderr
    lignes = (depot / ".env").read_text().splitlines()
    assert "HIBOU_ACTIF=0" in lignes and "HIBOU_ACTIF=1" not in lignes and f"IA_CLE={CLE}" in lignes
    assert stat.S_IMODE((depot / ".env").stat().st_mode) == 0o600
    assert not (depot / "curl.args").exists()
