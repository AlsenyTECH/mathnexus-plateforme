"""Scripts de préparation du serveur (deploiement/serveur/).

- chaque script est valide (bash -n, shellcheck s'il est installé) et s'arrête à la première erreur ;
- la configuration SSH est vérifiée par le vrai sshd (`sshd -T`), y compris le piège d'Ubuntu :
  pour une même option, sshd garde la PREMIÈRE valeur lue, et le fichier 50-cloud-init.conf
  remet souvent « PasswordAuthentication yes ». Notre fichier doit donc être lu avant lui.
"""
import shutil
import subprocess
from pathlib import Path

import pytest

RACINE = Path(__file__).resolve().parents[2]
SERVEUR = RACINE / "deploiement" / "serveur"
SCRIPTS = sorted(SERVEUR.glob("*.sh")) + [RACINE / "backend" / "demarrer.sh"]
SSHD = shutil.which("sshd") or ("/usr/sbin/sshd" if Path("/usr/sbin/sshd").exists() else None)


def test_les_scripts_attendus_existent():
    noms = {s.name for s in SERVEUR.glob("*.sh")}
    assert {"01_ssh.sh", "02_pare_feu.sh", "03_swap.sh", "04_docker.sh", "05_env.sh", "06_deploiement.sh",
            "deployer.sh", "verifier_serveur.sh"} <= noms


def test_la_verification_du_serveur_controle_le_deploiement_automatique():
    texte = (SERVEUR / "verifier_serveur.sh").read_text(encoding="utf-8")
    assert "/usr/local/sbin/mathnexus-deployer" in texte
    assert "cmp -s" in texte, "le script installé doit être celui du dépôt"
    assert "restrict,command=" in texte


@pytest.mark.parametrize("script", SCRIPTS, ids=lambda s: s.name)
def test_script_valide_et_strict(script):
    texte = script.read_text(encoding="utf-8")
    assert texte.startswith("#!/"), "première ligne : #!/bin/bash ou #!/bin/sh"
    assert "set -eu" in texte, "s'arrêter à la première erreur et sur une variable inconnue"
    if shutil.which("bash"):  # absent sous Windows : la CI le vérifie
        subprocess.run(["bash", "-n", str(script)], check=True)


@pytest.mark.skipif(shutil.which("shellcheck") is None, reason="shellcheck absent")
def test_shellcheck():
    r = subprocess.run(["shellcheck", *map(str, SCRIPTS)], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout


def configuration_sshd(tmp_path, utilisateur="ubuntu"):
    """Ce que sshd appliquerait avec notre fichier ET un 50-cloud-init.conf permissif."""
    dossier = tmp_path / "sshd_config.d"
    dossier.mkdir()
    fragment = (SERVEUR / "sshd-mathnexus.conf").read_text(encoding="utf-8")
    (dossier / "00-mathnexus.conf").write_text(fragment.replace("__UTILISATEUR__", utilisateur))
    (dossier / "50-cloud-init.conf").write_text("PasswordAuthentication yes\nPermitRootLogin yes\n")
    cle = tmp_path / "cle_hote"
    subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", str(cle)], check=True)
    principal = tmp_path / "sshd_config"
    principal.write_text(f"Include {dossier}/*.conf\nHostKey {cle}\n")
    r = subprocess.run([SSHD, "-T", "-f", str(principal)], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    return dict(ligne.split(" ", 1) for ligne in r.stdout.splitlines() if " " in ligne)


@pytest.mark.skipif(SSHD is None, reason="sshd absent (openssh-server)")
def test_ssh_par_cle_seulement_sans_root(tmp_path):
    c = configuration_sshd(tmp_path)
    assert c["permitrootlogin"] == "no"
    assert c["passwordauthentication"] == "no"
    assert c["kbdinteractiveauthentication"] == "no"
    assert c["pubkeyauthentication"] == "yes"
    assert c["authenticationmethods"] == "publickey"
    assert c["allowusers"] == "ubuntu"
    assert int(c["maxauthtries"]) <= 3
    assert c["x11forwarding"] == "no"


def test_le_script_ssh_installe_le_fichier_avant_cloud_init():
    texte = (SERVEUR / "01_ssh.sh").read_text(encoding="utf-8")
    assert "/etc/ssh/sshd_config.d/00-mathnexus.conf" in texte
    assert "sshd -t" in texte, "valider la configuration avant de recharger sshd"
    assert "authorized_keys" in texte, "refuser de couper les mots de passe sans clé installée"


def test_le_pare_feu_n_ouvre_que_22_80_443():
    texte = (SERVEUR / "02_pare_feu.sh").read_text(encoding="utf-8")
    ouvertures = [l.split()[1:] for l in texte.splitlines() if l.strip().startswith(("ufw allow", "ufw limit"))]
    ports = {o[1] for o in ouvertures}
    assert ports == {"22/tcp", "80/tcp", "443/tcp", "443/udp"}
    assert "ufw default deny incoming" in texte
