"""Installation de la sauvegarde (deploiement/serveur/07_sauvegarde.sh) et minuterie systemd (lot 1e).

07_sauvegarde.sh, lancé une fois avec sudo depuis le dépôt du serveur :
  - installe age et rclone (paquets d'Ubuntu) ;
  - copie sauvegarder.sh et restaurer.sh dans /usr/local/sbin (mathnexus-sauvegarder, mathnexus-restaurer) ;
  - écrit /etc/mathnexus-sauvegarde (700) : destinataire.txt (la clé PUBLIQUE age reçue en argument),
    sauvegarde.conf (compartiment, dépôt) et rclone.conf (clé B2, 600), à partir de trois questions ;
  - installe et active mathnexus-sauvegarde.timer (chaque nuit à 03 h 30).

MATHNEXUS_ESSAI=1 (tests seulement) : sans root, sans apt ni systemctl, vers des chemins d'essai.
"""
import getpass
import os
import shutil
import stat
import subprocess
from pathlib import Path

import pytest

RACINE = Path(__file__).resolve().parents[2]
SERVEUR = RACINE / "deploiement" / "serveur"
INSTALLER = SERVEUR / "07_sauvegarde.sh"
SERVICE = SERVEUR / "mathnexus-sauvegarde.service"
MINUTERIE = SERVEUR / "mathnexus-sauvegarde.timer"

pytestmark = pytest.mark.skipif(
    os.name == "nt" or shutil.which("age-keygen") is None, reason="Linux et age nécessaires"
)

ID_CLE = "005a1b2c3d4e5f60000000003"
CLE_APP = "K005AbCdEfGhIjKlMnOpQrStUvWxYz012"
REPONSES = f"mathnexus-sauvegardes\n{ID_CLE}\n{CLE_APP}\n"


def paire_age(dossier):
    r = subprocess.run(["age-keygen"], capture_output=True, text=True, check=True)
    privee = dossier / "cle-privee.txt"
    privee.write_text(r.stdout)
    publique_txt = next(l.split(": ", 1)[1] for l in r.stdout.splitlines() if "public key" in l)
    publique = dossier / "cle_age.pub"
    publique.write_text(publique_txt + "\n")
    return publique, privee, publique_txt


@pytest.fixture
def lieu(tmp_path):
    return {
        "config": tmp_path / "etc" / "mathnexus-sauvegarde",
        "commande": tmp_path / "sbin" / "mathnexus-sauvegarder",
        "systemd": tmp_path / "systemd",
        "tmp": tmp_path,
    }


def installer(lieu, *args, reponses=REPONSES):
    env = {
        **os.environ,
        "MATHNEXUS_ESSAI": "1",
        "SUDO_USER": getpass.getuser(),
        "MATHNEXUS_SAUVEGARDE_CONFIG": str(lieu["config"]),
        "MATHNEXUS_COMMANDE": str(lieu["commande"]),
        "MATHNEXUS_SYSTEMD": str(lieu["systemd"]),
    }
    return subprocess.run(["bash", str(INSTALLER), *map(str, args)], input=reponses, capture_output=True,
                          text=True, env=env, timeout=30)


def test_installe_tout_avec_les_bons_droits(lieu):
    publique, _, texte = paire_age(lieu["tmp"])
    r = installer(lieu, publique)
    assert r.returncode == 0, r.stderr
    config = lieu["config"]
    assert stat.S_IMODE(config.stat().st_mode) == 0o700
    assert (config / "destinataire.txt").read_text().strip() == texte
    reglages = (config / "sauvegarde.conf").read_text()
    assert "COMPARTIMENT=mathnexus-sauvegardes" in reglages
    assert f"DEPOT={RACINE}" in reglages
    rclone = (config / "rclone.conf").read_text()
    assert "type = b2" in rclone and f"account = {ID_CLE}" in rclone and f"key = {CLE_APP}" in rclone
    assert "hard_delete = false" in rclone
    for nom in ("destinataire.txt", "sauvegarde.conf", "rclone.conf"):
        assert stat.S_IMODE((config / nom).stat().st_mode) == 0o600, nom
    assert lieu["commande"].read_bytes() == (SERVEUR / "sauvegarder.sh").read_bytes()
    restaurer = lieu["commande"].parent / "mathnexus-restaurer"
    assert restaurer.read_bytes() == (SERVEUR / "restaurer.sh").read_bytes()
    assert os.access(lieu["commande"], os.X_OK) and os.access(restaurer, os.X_OK)
    for unite in (SERVICE, MINUTERIE):
        assert (lieu["systemd"] / unite.name).read_text() == unite.read_text()


@pytest.mark.parametrize("reponses", [
    f"mathnexus-sauvegardes\r\n{ID_CLE}\r\n{CLE_APP}",               # Bloc-notes : CRLF, pas de retour final
    f"\ufeffmathnexus-sauvegardes\n {ID_CLE} \n{CLE_APP}  \n",       # marque UTF-8, espaces autour
])
def test_accepte_un_fichier_du_bloc_notes(lieu, reponses):
    publique, _, _ = paire_age(lieu["tmp"])
    r = installer(lieu, publique, reponses=reponses)
    assert r.returncode == 0, r.stderr
    rclone = (lieu["config"] / "rclone.conf").read_text()
    assert f"account = {ID_CLE}\n" in rclone and f"key = {CLE_APP}\n" in rclone
    assert "COMPARTIMENT=mathnexus-sauvegardes\n" in (lieu["config"] / "sauvegarde.conf").read_text()


def test_la_cle_b2_n_est_jamais_affichee(lieu):
    publique, _, _ = paire_age(lieu["tmp"])
    r = installer(lieu, publique)
    assert CLE_APP not in r.stdout + r.stderr


def test_refuse_une_cle_privee_et_dit_de_l_effacer(lieu):
    _, privee, _ = paire_age(lieu["tmp"])
    r = installer(lieu, privee)
    assert r.returncode != 0
    assert "PRIVÉE" in r.stderr and "shred" in r.stderr
    assert not lieu["config"].exists()


@pytest.mark.parametrize("contenu", ["", "age1abc\n", "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA essai\n"])
def test_refuse_une_cle_publique_invalide(lieu, contenu):
    fichier = lieu["tmp"] / "cle.pub"
    fichier.write_text(contenu)
    assert installer(lieu, fichier).returncode != 0
    assert not lieu["config"].exists()


@pytest.mark.parametrize("reponses", [
    f"Mon Compartiment\n{ID_CLE}\n{CLE_APP}\n",       # compartiment invalide
    f"mathnexus-sauvegardes\npas-un-id\n{CLE_APP}\n",  # identifiant de clé invalide
    f"mathnexus-sauvegardes\n{ID_CLE}\ncourt\n",       # clé d'application invalide
])
def test_refuse_des_reponses_invalides_sans_rien_ecrire(lieu, reponses):
    publique, _, _ = paire_age(lieu["tmp"])
    assert installer(lieu, publique, reponses=reponses).returncode != 0
    assert not (lieu["config"] / "rclone.conf").exists()


def test_rejouable_sans_reposer_les_questions_ni_ecraser_la_cle_b2(lieu):
    publique, _, _ = paire_age(lieu["tmp"])
    assert installer(lieu, publique).returncode == 0
    avant = (lieu["config"] / "rclone.conf").read_text()
    lieu["commande"].write_text("ancienne version")
    r = installer(lieu, publique, reponses="")   # aucune réponse : il ne doit rien demander
    assert r.returncode == 0, r.stderr
    assert (lieu["config"] / "rclone.conf").read_text() == avant
    assert lieu["commande"].read_bytes() == (SERVEUR / "sauvegarder.sh").read_bytes()


def test_exige_root_hors_essai(lieu):
    publique, _, _ = paire_age(lieu["tmp"])
    if os.geteuid() == 0:
        pytest.skip("lancé en root")
    env = dict(os.environ)
    env.pop("MATHNEXUS_ESSAI", None)
    r = subprocess.run(["bash", str(INSTALLER), str(publique)], capture_output=True, text=True, env=env)
    assert r.returncode != 0 and "sudo" in r.stderr


# --- Les unités systemd -----------------------------------------------------------------------------------------

def lire_unite(chemin):
    sections, courante = {}, None
    for ligne in chemin.read_text().splitlines():
        ligne = ligne.strip()
        if ligne.startswith("[") and ligne.endswith("]"):
            courante = sections.setdefault(ligne[1:-1], {})
        elif "=" in ligne and not ligne.startswith("#"):
            cle, valeur = ligne.split("=", 1)
            courante[cle] = valeur
    return sections


def test_service_lance_le_script_installe_avec_peu_de_droits_inutiles():
    s = lire_unite(SERVICE)["Service"]
    assert s["Type"] == "oneshot"
    assert s["ExecStart"] == "/usr/local/sbin/mathnexus-sauvegarder"
    assert s["UMask"] == "0077"
    assert s["NoNewPrivileges"] == "yes"
    assert s["PrivateTmp"] == "yes"
    assert s["ProtectSystem"] == "full"           # /usr, /boot et /etc en lecture seule pour le script
    assert s["StateDirectory"] == "mathnexus-sauvegarde"
    assert s["StateDirectoryMode"] == "0700"
    assert s["IOSchedulingClass"] == "idle"       # ne ralentit pas le site pendant la copie


def test_minuterie_chaque_nuit_et_rattrape_une_nuit_manquee():
    t = lire_unite(MINUTERIE)
    assert t["Timer"]["OnCalendar"] == "*-*-* 03:30:00"
    assert t["Timer"]["Persistent"] == "true"     # serveur éteint à 03 h 30 : la sauvegarde part au redémarrage
    assert t["Install"]["WantedBy"] == "timers.target"


@pytest.mark.skipif(shutil.which("systemd-analyze") is None, reason="systemd-analyze absent")
def test_unites_valides_pour_systemd(tmp_path):
    for unite in (SERVICE, MINUTERIE):
        shutil.copy(unite, tmp_path / unite.name)
    # Le script installé n'existe pas ici : on vérifie la syntaxe, pas la présence du programme.
    # systemd-analyze signale aussi les défauts des unités du système (xfs_scrub… sur les runners de GitHub) :
    # on ne garde que ce qui concerne nos deux unités.
    r = subprocess.run(["systemd-analyze", "verify", "--man=no", str(tmp_path / MINUTERIE.name)],
                       capture_output=True, text=True)
    erreurs = [l for l in r.stderr.splitlines()
               if "mathnexus-sauvegarde." in l and "/usr/local/sbin/mathnexus-sauvegarder" not in l]
    assert erreurs == [], r.stderr
