"""Clé SSH de GitHub Actions, limitée par une commande forcée (06_deploiement.sh, lot 1d).

06_deploiement.sh installe le script de déploiement hors du dépôt (propriété de root) et ajoute la clé publique
de GitHub Actions au compte ubuntu avec deux options :
    restrict                          pas de terminal, pas de redirection de ports, d'agent ni d'X11
    command="/usr/local/sbin/…"       quoi que le client demande, sshd lance CE programme

On ne se contente pas de lire la ligne : on démarre un VRAI sshd local (configuration de production
sshd-mathnexus.conf comprise) et on essaie, avec la clé, de lancer une commande, d'ouvrir un terminal et de
traverser le serveur. Le programme forcé est ici remplacé par un témoin qui écrit ce qu'il a reçu.

Le script exige root ; MATHNEXUS_ESSAI=1 permet de le lancer en simple utilisateur vers des chemins d'essai.
"""
import getpass
import os
import shutil
import socket
import subprocess
import time
from pathlib import Path

import pytest

RACINE = Path(__file__).resolve().parents[2]
SERVEUR = RACINE / "deploiement" / "serveur"
INSTALLER = SERVEUR / "06_deploiement.sh"
SSHD = shutil.which("sshd") or ("/usr/sbin/sshd" if Path("/usr/sbin/sshd").exists() else None)
REPERE = "github-actions-deploiement"

pytestmark = pytest.mark.skipif(
    os.name == "nt" or shutil.which("ssh-keygen") is None, reason="Linux et OpenSSH nécessaires"
)


def paire(dossier, nom, type_="ed25519"):
    cle = dossier / nom
    subprocess.run(["ssh-keygen", "-q", "-t", type_, "-N", "", "-C", "commentaire-du-poste", "-f", str(cle)],
                   check=True)
    return cle, Path(f"{cle}.pub")


@pytest.fixture
def lieu(tmp_path):
    d = {
        "commande": tmp_path / "sbin" / "mathnexus-deployer",
        "cles": tmp_path / "ssh" / "authorized_keys",
    }
    d["cles"].parent.mkdir()
    return d


def installer(lieu, cle_pub, attendu_ok=True):
    env = {
        **os.environ,
        "MATHNEXUS_ESSAI": "1",
        "SUDO_USER": getpass.getuser(),
        "MATHNEXUS_COMMANDE": str(lieu["commande"]),
        "MATHNEXUS_CLES": str(lieu["cles"]),
        "IP_SERVEUR": "203.0.113.10",
    }
    r = subprocess.run(["bash", str(INSTALLER), str(cle_pub)], capture_output=True, text=True, env=env)
    if attendu_ok:
        assert r.returncode == 0, r.stderr
    return r


def lignes_github(lieu):
    return [l for l in lieu["cles"].read_text().splitlines() if REPERE in l]


# --- La ligne écrite -----------------------------------------------------------------------------------------


def test_installe_le_script_de_deploiement_tel_quel(lieu, tmp_path):
    _, pub = paire(tmp_path, "github")
    installer(lieu, pub)
    assert lieu["commande"].read_bytes() == (SERVEUR / "deployer.sh").read_bytes()
    assert os.access(lieu["commande"], os.X_OK)


def test_la_cle_est_forcee_et_restreinte(lieu, tmp_path):
    _, pub = paire(tmp_path, "github")
    installer(lieu, pub)
    [ligne] = lignes_github(lieu)
    options, type_, corps, _ = ligne.split(" ", 3)
    assert options == f'restrict,command="{lieu["commande"]}"'
    assert (type_, corps) == tuple(pub.read_text().split()[:2])
    assert "commentaire-du-poste" not in ligne      # le commentaire du poste est remplacé par le repère
    assert (lieu["cles"].stat().st_mode & 0o777) == 0o600


def test_rejouable_garde_les_autres_cles_et_remplace_l_ancienne(lieu, tmp_path):
    lieu["cles"].write_text("ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIPersonnelle ta-cle-du-pc\n")
    _, pub1 = paire(tmp_path, "github1")
    _, pub2 = paire(tmp_path, "github2")
    installer(lieu, pub1)
    installer(lieu, pub2)
    texte = lieu["cles"].read_text()
    assert "ta-cle-du-pc" in texte                   # ta propre clé n'est jamais touchée
    [ligne] = lignes_github(lieu)                    # une seule clé de GitHub : la dernière
    assert pub2.read_text().split()[1] in ligne


@pytest.mark.parametrize("contenu", [
    "",
    "pas une clé\n",
    'command="/bin/sh" ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEssai x\n',   # options glissées dans le fichier
    "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEssai a\nssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAutre b\n",
])
def test_refuse_un_fichier_qui_n_est_pas_une_seule_cle_ed25519(lieu, tmp_path, contenu):
    pub = tmp_path / "cle.pub"
    pub.write_text(contenu)
    r = installer(lieu, pub, attendu_ok=False)
    assert r.returncode != 0
    assert not lieu["cles"].exists() or REPERE not in lieu["cles"].read_text()


def test_refuse_une_cle_rsa(lieu, tmp_path):
    _, pub = paire(tmp_path, "rsa", type_="rsa")
    assert installer(lieu, pub, attendu_ok=False).returncode != 0


def test_donne_la_ligne_known_hosts_a_copier_dans_github(lieu, tmp_path):
    _, pub = paire(tmp_path, "github")
    r = installer(lieu, pub)
    cle_hote = Path("/etc/ssh/ssh_host_ed25519_key.pub")
    if cle_hote.exists():
        assert f"203.0.113.10 {' '.join(cle_hote.read_text().split()[:2])}" in r.stdout


# --- Avec un vrai sshd ---------------------------------------------------------------------------------------

TEMOIN = """#!/bin/bash
# Témoin : remplace le script de déploiement pendant l'essai.
if [ -t 0 ]; then tty=oui; else tty=non; fi
echo "FORCE|${SSH_ORIGINAL_COMMAND:-}|tty=$tty"
"""


def port_libre():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture
def sshd(lieu, tmp_path):
    if SSHD is None:
        pytest.skip("sshd absent (openssh-server)")
    cle, pub = paire(tmp_path, "github")
    installer(lieu, pub)
    lieu["commande"].write_text(TEMOIN)
    lieu["commande"].chmod(0o755)

    utilisateur = getpass.getuser()
    hote, _ = paire(tmp_path, "hote")
    port = port_libre()
    production = (SERVEUR / "sshd-mathnexus.conf").read_text().replace("__UTILISATEUR__", utilisateur)
    config = tmp_path / "sshd_config"
    config.write_text(
        f"{production}\n"
        f"Port {port}\nListenAddress 127.0.0.1\nHostKey {hote}\nPidFile {tmp_path / 'sshd.pid'}\n"
        f"AuthorizedKeysFile {lieu['cles']}\nStrictModes no\nUsePAM no\n"
        # Tout est permis au niveau du serveur : seule la ligne de la clé doit l'empêcher.
        "AllowTcpForwarding yes\nPermitTTY yes\nPermitTunnel yes\n"
    )
    if os.geteuid() == 0:
        pytest.skip("à lancer en simple utilisateur : la configuration de production interdit root (PermitRootLogin no)")
    processus = subprocess.Popen([SSHD, "-D", "-e", "-f", str(config)], stderr=subprocess.PIPE, text=True)
    for _ in range(50):
        try:
            socket.create_connection(("127.0.0.1", port), timeout=0.2).close()
            break
        except OSError:
            time.sleep(0.1)
    else:
        processus.kill()
        pytest.fail(processus.stderr.read())

    def ssh(*args, commande=None):
        cmd = ["ssh", "-p", str(port), "-i", str(cle), "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes",
               "-o", "StrictHostKeyChecking=no", "-o", f"UserKnownHostsFile={tmp_path / 'kh'}",
               "-o", "ConnectTimeout=5", *args, f"{utilisateur}@127.0.0.1"]
        if commande is not None:
            cmd.append(commande)
        return subprocess.run(cmd, capture_output=True, text=True, timeout=20, stdin=subprocess.DEVNULL)

    yield ssh
    processus.terminate()
    processus.wait(timeout=5)


def test_la_cle_ne_lance_que_le_script_force(sshd):
    r = sshd(commande="id; cat /etc/passwd")
    assert r.returncode == 0, r.stderr
    assert r.stdout.strip() == "FORCE|id; cat /etc/passwd|tty=non"   # rien d'autre n'a tourné


def test_sans_commande_pas_de_shell_mais_le_script_force(sshd):
    r = sshd()
    assert r.stdout.strip() == "FORCE||tty=non"


def test_la_cle_ne_donne_pas_de_terminal(sshd):
    # -tt : le client exige un terminal ; sshd doit le refuser (option « restrict » de la clé).
    r = sshd("-tt", commande="bash")
    assert "PTY allocation request failed" in r.stderr


def test_la_cle_ne_permet_pas_de_traverser_le_serveur(sshd):
    r = sshd("-W", "127.0.0.1:22")                   # tenter de joindre un autre service à travers le serveur
    assert r.returncode != 0
    assert "prohibited" in r.stderr or "open failed" in r.stderr
