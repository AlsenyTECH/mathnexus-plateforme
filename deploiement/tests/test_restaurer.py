"""Restauration d'une sauvegarde (deploiement/serveur/restaurer.sh, lot 1e).

    sudo mathnexus-restaurer liste                       les sauvegardes présentes dans B2
    sudo mathnexus-restaurer telecharger <copie>         quotidien/<date> ou mensuel/<date> → ~/restauration/<date>
                                                         (fichiers toujours chiffrés ; empreintes vérifiées)
    mathnexus-restaurer essai <date>   < cle-privee.txt  pile Docker jetable « mathnexus-essai » (aucun port) :
                                                         restauration, contrôles, puis tout est effacé
    mathnexus-restaurer reprise <date> < cle-privee.txt  serveur NEUF seulement : restaure dans la pile de production

La clé privée arrive par l'entrée standard (depuis le PC, par le tuyau SSH) : elle n'est jamais écrite sur le disque
du serveur. Ici age est le vrai programme ; docker et rclone sont faux. Le faux docker garde ce qu'il reçoit pour
pg_restore et tar : on vérifie ainsi que la base et les fichiers arrivent bien déchiffrés.
"""
import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest

from test_sauvegarder import CLE_B2, FAUX_RCLONE, MARQUE_BASE, Serveur as ServeurSauvegarde

RACINE = Path(__file__).resolve().parents[2]
SCRIPT = RACINE / "deploiement" / "serveur" / "restaurer.sh"
DATE = "2026-12-05T033000Z"

pytestmark = pytest.mark.skipif(
    shutil.which("bash") is None or shutil.which("age") is None or os.name == "nt",
    reason="bash et age (Linux) nécessaires",
)

# Faux docker. Chaque appel est noté (une ligne). FAUX_PANNE=<morceau d'appel> le fait échouer.
# pg_restore et tar gardent leur entrée dans $FAUX_RECU/<nom> ; psql imprime des comptes de tables.
FAUX_DOCKER = r"""#!/bin/bash
echo "docker $*" >> "$JOURNAL_FAUX"
if [ -n "${FAUX_PANNE:-}" ] && [[ " $* " == *"$FAUX_PANNE"* ]]; then cat >/dev/null 2>&1 || true; exit 1; fi
case " $* " in
    *" pg_restore "*) cat > "$FAUX_RECU/base" ;;
    *" tar "*) cat > "$FAUX_RECU/fichiers" ;;
    *" psql "*) printf 'comptes_utilisateur|3\ndevoirs_photo|2\n' ;;
    *" ps "*) [ -z "${FAUX_PROD_EXISTE:-}" ] || echo "abc123" ;;
    *" volume ls "*) [ -z "${FAUX_VOLUME_EXISTE:-}" ] || echo "mathnexus-plateforme_donnees_pg" ;;
    *" verifier_fichiers"*) echo "2 fichier(s) vérifié(s), 0 encore en base." ;;
esac
exit 0
"""


class Monde:
    """Une vraie sauvegarde (faite par sauvegarder.sh) dans un faux B2, et le serveur qui la restaure."""

    def __init__(self, tmp_path):
        (tmp_path / "avant").mkdir()
        self.sauvegarde = ServeurSauvegarde(tmp_path / "avant")
        r = self.sauvegarde.lancer(maintenant=DATE)
        assert r.returncode == 0, r.stderr
        self.tmp = tmp_path
        self.identite = self.sauvegarde.identite
        self.depot = self.sauvegarde.depot
        (self.depot / ".env").write_text("DOMAINE=essai.example\nPOSTGRES_PASSWORD=secret\n")
        self.restauration = tmp_path / "restauration"
        self.faux = tmp_path / "faux"
        self.faux.mkdir()
        (self.faux / "docker").write_text(FAUX_DOCKER)
        (self.faux / "rclone").write_text(FAUX_RCLONE)
        for nom in ("docker", "rclone"):
            (self.faux / nom).chmod(0o755)
        self.recu = tmp_path / "recu"
        self.recu.mkdir()
        self.journal_faux = tmp_path / "appels.txt"
        self.journal_faux.touch()

    def lancer(self, *args, cle=None, **env_en_plus):
        env = {
            "PATH": f"{self.faux}:{os.environ['PATH']}",
            "HOME": str(self.tmp),
            "JOURNAL_FAUX": str(self.journal_faux),
            "FAUX_B2": str(self.sauvegarde.b2),
            "FAUX_RECU": str(self.recu),
            "MATHNEXUS_SAUVEGARDE_CONFIG": str(self.sauvegarde.config),
            "MATHNEXUS_RESTAURATION": str(self.restauration),
            "MATHNEXUS_DEPOT": str(self.depot),
            **env_en_plus,
        }
        entree = cle if cle is not None else ""
        return subprocess.run(["bash", str(SCRIPT), *args], input=entree, capture_output=True, text=True,
                              env=env, timeout=60)

    def telecharger(self):
        r = self.lancer("telecharger", f"quotidien/{DATE}")
        assert r.returncode == 0, r.stderr
        return self.restauration / DATE

    def appels(self):
        return [l for l in self.journal_faux.read_text().splitlines() if l.startswith("docker ")]


@pytest.fixture
def monde(tmp_path):
    return Monde(tmp_path)


def cle(monde):
    # Comme age-keygen sous Windows : commentaires et fins de ligne \r\n.
    return monde.identite.read_text().replace("\n", "\r\n")


# --- liste et telecharger --------------------------------------------------------------------------------------

def test_liste_les_sauvegardes(monde):
    r = monde.lancer("liste")
    assert r.returncode == 0, r.stderr
    assert f"quotidien/{DATE}" in r.stdout


def test_telecharge_les_fichiers_chiffres_et_verifie_les_empreintes(monde):
    dossier = monde.telecharger()
    assert sorted(p.name for p in dossier.iterdir()) == ["base.dump.age", "fichiers.tar.age", "manifeste.json"]
    assert MARQUE_BASE.encode() not in (dossier / "base.dump.age").read_bytes()   # toujours chiffré


@pytest.mark.parametrize("copie", ["quotidien", "autre/2026-12-05T033000Z", "quotidien/../../etc", "quotidien/2026-12-05"])
def test_telecharger_refuse_un_nom_de_copie_invalide(monde, copie):
    r = monde.lancer("telecharger", copie)
    assert r.returncode == 64
    assert not monde.restauration.exists()


def test_telecharger_refuse_une_copie_abimee(monde):
    envoi = monde.sauvegarde.b2 / "mathnexus-essai" / "quotidien" / DATE / "base.dump.age"
    envoi.write_bytes(envoi.read_bytes()[:-10])
    r = monde.lancer("telecharger", f"quotidien/{DATE}")
    assert r.returncode != 0
    assert "empreinte" in r.stderr


def test_la_cle_b2_n_apparait_jamais(monde):
    r = monde.lancer("telecharger", f"quotidien/{DATE}")
    assert CLE_B2 not in r.stdout + r.stderr


# --- essai -------------------------------------------------------------------------------------------------------

def test_essai_restaure_dans_une_pile_jetable_puis_l_efface(monde):
    monde.telecharger()
    r = monde.lancer("essai", DATE, cle=cle(monde))
    assert r.returncode == 0, r.stderr + r.stdout

    # La base et les fichiers arrivent déchiffrés.
    assert (monde.recu / "base").read_text().strip() == MARQUE_BASE
    assert (monde.recu / "fichiers").read_bytes() == monde.sauvegarde.tar.read_bytes()

    appels = monde.appels()
    essai = [a for a in appels if "-p mathnexus-essai" in a]
    def rang(morceau):
        return next(i for i, a in enumerate(essai) if morceau in a)
    # Ordre : base vide prête → restauration → fichiers → API (migrations) → contrôles → effacement.
    assert rang("up -d --wait db") < rang("pg_restore") < rang(" tar ") < rang("up -d --wait api") \
        < rang("migrate --check") < rang("verifier_fichiers")
    assert "down -v" in essai[-1]   # (un essai interrompu est aussi effacé au début du suivant)
    # Jamais le service web (Caddy) : aucun port ouvert sur Internet pendant l'essai.
    assert not any(" web" in a.split("-p mathnexus-essai", 1)[1] for a in essai)
    assert "ESSAI RÉUSSI" in r.stdout


def test_essai_compare_avec_la_production_et_le_note(monde):
    monde.telecharger()
    r = monde.lancer("essai", DATE, cle=cle(monde))
    assert "comptes_utilisateur" in r.stdout
    journal = (monde.restauration / "essais.log").read_text()
    assert DATE in journal and "réussi" in journal


@pytest.mark.parametrize("panne", ["pg_restore", " tar ", "up -d --wait api", "migrate --check", "verifier_fichiers"])
def test_essai_rate_si_une_etape_echoue_et_efface_quand_meme(monde, panne):
    monde.telecharger()
    r = monde.lancer("essai", DATE, cle=cle(monde), FAUX_PANNE=panne)
    assert r.returncode != 0
    assert "down -v" in monde.appels()[-1]
    assert "ÉCHEC" in r.stdout + r.stderr
    assert "échec" in (monde.restauration / "essais.log").read_text()


def test_essai_sans_cle_explique_comment_la_donner(monde):
    monde.telecharger()
    r = monde.lancer("essai", DATE, cle="")
    assert r.returncode != 0
    assert "< " in r.stderr   # rappelle la redirection depuis le PC
    assert monde.appels() == []


def test_essai_refuse_une_autre_cle(monde):
    monde.telecharger()
    autre = subprocess.run(["age-keygen"], capture_output=True, text=True, check=True).stdout
    r = monde.lancer("essai", DATE, cle=autre)
    assert r.returncode != 0
    assert "ne correspond pas" in r.stderr
    assert monde.appels() == []


def test_essai_refuse_un_fichier_modifie_apres_le_telechargement(monde):
    dossier = monde.telecharger()
    manifeste = json.loads((dossier / "manifeste.json").read_text())
    manifeste["fichiers"]["base.dump.age"]["sha256"] = "0" * 64
    (dossier / "manifeste.json").write_text(json.dumps(manifeste))
    r = monde.lancer("essai", DATE, cle=cle(monde))
    assert r.returncode != 0
    assert monde.appels() == []


def test_la_cle_privee_n_est_jamais_ecrite_sur_le_disque(monde):
    monde.telecharger()
    assert monde.lancer("essai", DATE, cle=cle(monde)).returncode == 0
    secret = next(l for l in monde.identite.read_text().splitlines() if l.startswith("AGE-SECRET-KEY-"))
    for fichier in monde.tmp.rglob("*"):
        if fichier.is_file() and fichier != monde.identite:
            assert secret.encode() not in fichier.read_bytes(), fichier


def test_essai_avant_telechargement_dit_quoi_faire(monde):
    r = monde.lancer("essai", DATE, cle=cle(monde))
    assert r.returncode != 0
    assert "telecharger" in r.stderr


# --- reprise (serveur neuf) ------------------------------------------------------------------------------------

def test_reprise_restaure_dans_la_production_et_demarre_tout(monde):
    monde.telecharger()
    r = monde.lancer("reprise", DATE, cle=cle(monde))
    assert r.returncode == 0, r.stderr + r.stdout
    prod = [a for a in monde.appels() if "-p mathnexus-plateforme" in a]
    assert any("pg_restore" in a for a in prod)
    assert any(a.endswith("up -d --wait") for a in prod)    # toute la pile, web compris
    assert not any("down" in a for a in monde.appels())


@pytest.mark.parametrize("existe", ["FAUX_PROD_EXISTE", "FAUX_VOLUME_EXISTE"])
def test_reprise_refuse_si_la_production_a_deja_des_donnees(monde, existe):
    monde.telecharger()
    r = monde.lancer("reprise", DATE, cle=cle(monde), **{existe: "1"})
    assert r.returncode != 0
    assert "serveur neuf" in r.stderr
    assert not any("pg_restore" in a or "up " in a or "down" in a for a in monde.appels())


# --- arguments ---------------------------------------------------------------------------------------------------

@pytest.mark.parametrize("args", [[], ["effacer"], ["essai"], ["essai", "../x"], ["liste", "de-trop"]])
def test_refuse_les_demandes_inconnues(monde, args):
    assert monde.lancer(*args).returncode == 64
