"""Sauvegarde quotidienne chiffrée (deploiement/serveur/sauvegarder.sh, lot 1e).

Le script copie la base (pg_dump) et le volume « fichiers » (photos de copies, sujets), les chiffre AU VOL avec age
pour la clé PUBLIQUE d'Alseny (la clé privée n'est jamais sur le serveur), puis les envoie dans B2 avec rclone :
    quotidien/<date>/   chaque nuit           (B2 les efface tout seul après 14 jours : règle de cycle de vie)
    mensuel/<date>/     en plus, le 1er du mois (gardées 12 mois)

Ici, age est le vrai programme (on déchiffre ce qui a été « envoyé » avec une clé d'essai). Docker et rclone sont
faux : le faux docker imprime une fausse base et une vraie archive tar ; le faux rclone copie dans un dossier local
qui joue le rôle de B2, et note s'il voit passer quelque chose en clair.

Lancer : python -m pytest deploiement/tests   (bash et age nécessaires : sautés sinon)
"""
import fcntl
import hashlib
import io
import json
import os
import shutil
import stat
import subprocess
import tarfile
from pathlib import Path

import pytest

RACINE = Path(__file__).resolve().parents[2]
SCRIPT = RACINE / "deploiement" / "serveur" / "sauvegarder.sh"

pytestmark = pytest.mark.skipif(
    shutil.which("bash") is None or shutil.which("age") is None or os.name == "nt",
    reason="bash et age (Linux) nécessaires",
)

MARQUE_BASE = "CONTENU-EN-CLAIR-DE-LA-BASE-0123456789"
MARQUE_PHOTO = b"CONTENU-EN-CLAIR-D-UNE-PHOTO-9876543210"
CLE_B2 = "K005cleSecreteDeB2QuiNeDoitJamaisApparaitre"

# Faux docker. Variables : FAUX_TAR (archive à imprimer), FAUX_ECHEC_DUMP, FAUX_ECHEC_TAR, FAUX_TAILLE_BASE,
# FAUX_TAILLE_FICHIERS. Chaque appel est noté dans JOURNAL_FAUX.
FAUX_DOCKER = r"""#!/bin/bash
echo "docker $*" >> "$JOURNAL_FAUX"
case " $* " in
    *" pg_dump "*)
        echo "MARQUE_BASE"
        [ -z "${FAUX_ECHEC_DUMP:-}" ] || exit 1 ;;
    *" pg_database_size"*)
        echo "${FAUX_TAILLE_BASE:-1000}" ;;
    *" du -sb "*)
        printf '%s\t/app/fichiers\n' "${FAUX_TAILLE_FICHIERS:-2000}" ;;
    *" tar "*)
        cat "$FAUX_TAR"
        [ -z "${FAUX_ECHEC_TAR:-}" ] || exit 2 ;;
    *) echo "appel docker inattendu : $*" >&2; exit 99 ;;
esac
""".replace("MARQUE_BASE", MARQUE_BASE)

# Faux rclone : « b2:compartiment/chemin » devient « $FAUX_B2/compartiment/chemin ». Il n'accepte que copy, check
# et lsf (jamais delete, purge, sync…) et refuse d'écraser un fichier existant (comme --immutable).
FAUX_RCLONE = r"""#!/bin/bash
echo "rclone $*" >> "$JOURNAL_FAUX"
action="$1"; shift
args=(); config=""
while [ $# -gt 0 ]; do
    case "$1" in
        --config) config="$2"; shift 2 ;;
        --*) shift ;;
        *) args+=("$1"); shift ;;
    esac
done
[ -n "$config" ] && [ -f "$config" ] || { echo "config rclone absente" >&2; exit 3; }
chemin() { case "$1" in b2:*) echo "$FAUX_B2/${1#b2:}" ;; *) echo "$1" ;; esac; }
case "$action" in
    copy)
        [ -z "${FAUX_ECHEC_ENVOI:-}" ] || exit 1
        src="$(chemin "${args[0]}")"; dst="$(chemin "${args[1]}")"
        [ -d "$src" ] || { echo "introuvable : ${args[0]}" >&2; exit 3; }
        if grep -rqa -e "MARQUE_BASE" -e "MARQUE_PHOTO" "$src"; then echo "EN-CLAIR" >> "$JOURNAL_FAUX"; fi
        mkdir -p "$dst"
        for f in "$src"/*; do
            [ ! -e "$dst/$(basename "$f")" ] || { echo "existe déjà" >&2; exit 4; }
            cp "$f" "$dst/"
        done ;;
    check)
        [ -z "${FAUX_ECHEC_CHECK:-}" ] || exit 1
        diff -r "$(chemin "${args[0]}")" "$(chemin "${args[1]}")" >/dev/null ;;
    lsf)
        d="$(chemin "${args[0]}")"; [ -d "$d" ] || exit 0
        for f in "$d"/*; do [ -e "$f" ] && echo "$(basename "$f")/"; done ;;
    *) echo "action rclone interdite : $action" >&2; exit 98 ;;
esac
""".replace("MARQUE_BASE", MARQUE_BASE).replace("MARQUE_PHOTO", MARQUE_PHOTO.decode())


def archive_tar(fichiers):
    tampon = io.BytesIO()
    with tarfile.open(fileobj=tampon, mode="w") as tar:
        for nom, contenu in fichiers.items():
            info = tarfile.TarInfo(nom)
            info.size = len(contenu)
            tar.addfile(info, io.BytesIO(contenu))
    return tampon.getvalue()


class Serveur:
    def __init__(self, tmp_path):
        self.tmp = tmp_path
        r = subprocess.run(["age-keygen"], capture_output=True, text=True, check=True)
        self.identite = tmp_path / "pc" / "cle-privee.txt"   # sur le PC d'Alseny, jamais sur le serveur
        self.identite.parent.mkdir()
        self.identite.write_text(r.stdout)
        self.publique = next(l.split(": ", 1)[1] for l in r.stdout.splitlines() if "public key" in l)

        self.config = tmp_path / "etc" / "mathnexus-sauvegarde"
        self.config.mkdir(parents=True)
        (self.config / "destinataire.txt").write_text(self.publique + "\n")
        (self.config / "rclone.conf").write_text(f"[b2]\ntype = b2\naccount = 005abc\nkey = {CLE_B2}\n")
        self.depot = tmp_path / "home" / "mathnexus-plateforme"
        self.depot.mkdir(parents=True)
        (self.config / "sauvegarde.conf").write_text(
            f"COMPARTIMENT=mathnexus-essai\nDEPOT={self.depot}\n")

        self.etat = tmp_path / "var" / "mathnexus-sauvegarde"
        self.b2 = tmp_path / "b2"
        self.b2.mkdir()
        self.faux = tmp_path / "faux"
        self.faux.mkdir()
        for nom, texte in (("docker", FAUX_DOCKER), ("rclone", FAUX_RCLONE)):
            (self.faux / nom).write_text(texte)
            (self.faux / nom).chmod(0o755)
        self.photos = {"./devoirs/a1b2.jpg": MARQUE_PHOTO, "./devoirs/c3d4.pdf": b"%PDF-1.4 sujet"}
        self.tar = tmp_path / "volume.tar"
        self.tar.write_bytes(archive_tar(self.photos))
        self.journal_faux = tmp_path / "appels.txt"
        self.journal_faux.touch()

    def lancer(self, *args, maintenant="2026-12-05T033000Z", **env_en_plus):
        env = {
            "PATH": f"{self.faux}:{os.environ['PATH']}",
            "HOME": str(self.tmp),
            "JOURNAL_FAUX": str(self.journal_faux),
            "FAUX_B2": str(self.b2),
            "FAUX_TAR": str(self.tar),
            "MATHNEXUS_SAUVEGARDE_CONFIG": str(self.config),
            "MATHNEXUS_SAUVEGARDE_ETAT": str(self.etat),
            "MATHNEXUS_MAINTENANT": maintenant,
            "MATHNEXUS_ATTENTE_VERROU": "1",
            **env_en_plus,
        }
        return subprocess.run(["bash", str(SCRIPT), *args], capture_output=True, text=True, env=env, timeout=60)

    def envoyes(self, dossier):
        return sorted(p.name for p in (self.b2 / "mathnexus-essai" / dossier).iterdir())

    def dossiers(self, rangement):
        chemin = self.b2 / "mathnexus-essai" / rangement
        return sorted(p.name for p in chemin.iterdir()) if chemin.exists() else []

    def dechiffrer(self, chemin):
        return subprocess.run(["age", "-d", "-i", str(self.identite), str(chemin)],
                              capture_output=True, check=True).stdout

    def appels(self):
        return self.journal_faux.read_text()

    def journal(self):
        chemin = self.etat / "journal.log"
        return chemin.read_text() if chemin.exists() else ""


@pytest.fixture
def serveur(tmp_path):
    return Serveur(tmp_path)


# --- Ce qui marche ------------------------------------------------------------------------------------------------

def test_envoie_base_et_fichiers_chiffres_et_dechiffrables_avec_la_cle_privee(serveur):
    r = serveur.lancer()
    assert r.returncode == 0, r.stderr
    assert serveur.dossiers("quotidien") == ["2026-12-05T033000Z"]
    envoi = serveur.b2 / "mathnexus-essai" / "quotidien" / "2026-12-05T033000Z"
    assert serveur.envoyes("quotidien/2026-12-05T033000Z") == ["base.dump.age", "fichiers.tar.age", "manifeste.json"]

    assert serveur.dechiffrer(envoi / "base.dump.age").decode().strip() == MARQUE_BASE
    with tarfile.open(fileobj=io.BytesIO(serveur.dechiffrer(envoi / "fichiers.tar.age"))) as tar:
        assert {m.name: tar.extractfile(m).read() for m in tar.getmembers()} == serveur.photos


def test_rien_en_clair_n_est_envoye_ni_laisse_sur_le_disque(serveur):
    assert serveur.lancer().returncode == 0
    assert "EN-CLAIR" not in serveur.appels()
    for fichier in serveur.b2.rglob("*"):
        if fichier.is_file():
            contenu = fichier.read_bytes()
            assert MARQUE_BASE.encode() not in contenu and MARQUE_PHOTO not in contenu, fichier
    # Le dossier de travail est vidé après l'envoi.
    restes = [p for p in serveur.etat.rglob("*") if p.is_file() and p.name not in ("journal.log", "derniere_reussite", "verrou")]
    assert restes == []


def test_manifeste_donne_les_empreintes_des_fichiers_envoyes(serveur):
    assert serveur.lancer().returncode == 0
    envoi = serveur.b2 / "mathnexus-essai" / "quotidien" / "2026-12-05T033000Z"
    manifeste = json.loads((envoi / "manifeste.json").read_text())
    assert manifeste["date"] == "2026-12-05T033000Z"
    assert manifeste["destinataire"] == serveur.publique
    for nom in ("base.dump.age", "fichiers.tar.age"):
        contenu = (envoi / nom).read_bytes()
        assert manifeste["fichiers"][nom] == {"octets": len(contenu), "sha256": hashlib.sha256(contenu).hexdigest()}


def test_le_premier_du_mois_une_copie_va_aussi_dans_mensuel(serveur):
    assert serveur.lancer(maintenant="2027-01-01T033000Z").returncode == 0
    assert serveur.dossiers("quotidien") == ["2027-01-01T033000Z"]
    assert serveur.dossiers("mensuel") == ["2027-01-01T033000Z"]


def test_les_autres_jours_rien_dans_mensuel(serveur):
    assert serveur.lancer(maintenant="2027-01-02T033000Z").returncode == 0
    assert serveur.dossiers("mensuel") == []


def test_reussite_notee_et_envoi_verifie(serveur):
    assert serveur.lancer().returncode == 0
    assert (serveur.etat / "derniere_reussite").read_text().strip() == "2026-12-05T033000Z"
    assert "2026-12-05T033000Z ok" in serveur.journal()
    assert "rclone check" in serveur.appels()


def test_n_utilise_que_copy_et_check_avec_sa_propre_configuration(serveur):
    assert serveur.lancer().returncode == 0
    for ligne in serveur.appels().splitlines():
        if ligne.startswith("rclone "):
            assert ligne.split()[1] in ("copy", "check"), ligne
            assert f"--config {serveur.config / 'rclone.conf'}" in ligne, ligne


def test_la_cle_b2_n_apparait_jamais(serveur):
    r = serveur.lancer()
    assert CLE_B2 not in r.stdout + r.stderr + serveur.journal()


def test_fichiers_du_script_lisibles_par_root_seulement(serveur):
    assert serveur.lancer().returncode == 0
    assert stat.S_IMODE(serveur.etat.stat().st_mode) == 0o700
    for nom in ("journal.log", "derniere_reussite"):
        assert stat.S_IMODE((serveur.etat / nom).stat().st_mode) == 0o600


# --- Ce qui doit échouer sans rien envoyer -------------------------------------------------------------------------

def rien_envoye(serveur):
    return not (serveur.b2 / "mathnexus-essai").exists()


def test_refuse_les_arguments(serveur):
    r = serveur.lancer("--tout-effacer")
    assert r.returncode == 64
    assert rien_envoye(serveur)


@pytest.mark.parametrize("contenu", ["", "age1pasbon\n", "ssh-ed25519 AAAAC3Nza essai\n"])
def test_refuse_un_destinataire_absent_ou_invalide(serveur, contenu):
    (serveur.config / "destinataire.txt").write_text(contenu)
    r = serveur.lancer()
    assert r.returncode != 0
    assert "clé publique" in r.stderr.lower()
    assert rien_envoye(serveur)


def test_refuse_si_une_cle_privee_traine_sur_le_serveur(serveur):
    shutil.copy(serveur.identite, serveur.config / "cle.txt")
    r = serveur.lancer()
    assert r.returncode != 0
    assert "clé PRIVÉE" in r.stderr
    assert rien_envoye(serveur)
    assert "pg_dump" not in serveur.appels()


@pytest.mark.parametrize("ligne", ["COMPARTIMENT=\n", "COMPARTIMENT=Mon Compartiment\n", "COMPARTIMENT=a/../b\n"])
def test_refuse_un_compartiment_invalide(serveur, ligne):
    (serveur.config / "sauvegarde.conf").write_text(ligne + f"DEPOT={serveur.depot}\n")
    r = serveur.lancer()
    assert r.returncode != 0
    assert rien_envoye(serveur)


def test_refuse_s_il_n_y_a_pas_assez_de_place(serveur):
    r = serveur.lancer(FAUX_TAILLE_FICHIERS=str(10 ** 15))   # 1 Po : jamais assez de place
    assert r.returncode != 0
    assert "place" in r.stderr
    assert "pg_dump" not in serveur.appels()
    assert rien_envoye(serveur)


@pytest.mark.parametrize("panne", ["FAUX_ECHEC_DUMP", "FAUX_ECHEC_TAR"])
def test_une_copie_ratee_n_envoie_rien(serveur, panne):
    r = serveur.lancer(**{panne: "1"})
    assert r.returncode != 0
    assert rien_envoye(serveur)
    assert "echec" in serveur.journal()
    assert not (serveur.etat / "derniere_reussite").exists()


@pytest.mark.parametrize("panne", ["FAUX_ECHEC_ENVOI", "FAUX_ECHEC_CHECK"])
def test_un_envoi_rate_ou_non_verifie_est_un_echec(serveur, panne):
    r = serveur.lancer(**{panne: "1"})
    assert r.returncode != 0
    assert "echec" in serveur.journal()
    assert not (serveur.etat / "derniere_reussite").exists()


def test_un_echec_ne_laisse_pas_de_copie_sur_le_disque(serveur):
    serveur.lancer(FAUX_ECHEC_CHECK="1")
    restes = [p for p in serveur.etat.rglob("*") if p.is_file() and p.name not in ("journal.log", "verrou")]
    assert restes == []


def test_une_seule_sauvegarde_a_la_fois(serveur):
    serveur.etat.mkdir(parents=True)
    with open(serveur.etat / "verrou", "w") as verrou:
        fcntl.flock(verrou, fcntl.LOCK_EX)
        r = serveur.lancer()
    assert r.returncode == 75
    assert rien_envoye(serveur)
