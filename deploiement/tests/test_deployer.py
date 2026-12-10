"""Script de déploiement du serveur (deploiement/serveur/deployer.sh, lot 1d).

Le script est lancé par sshd comme « commande forcée » de la clé de GitHub Actions : quoi que GitHub envoie,
c'est lui qui tourne, et il lit la demande dans SSH_ORIGINAL_COMMAND. Il n'accepte que :
    deployer <sha>   mettre en service ce commit (il doit déjà être dans main)
    revenir          remettre la version précédente
    etat             afficher ce qui est en service

Ici, tout est vrai sauf Docker et curl : un vrai dépôt git d'origine (dépôt « nu », comme GitHub), une vraie
copie du serveur, et deux faux programmes placés en tête du PATH. Le faux docker note chaque appel avec le
commit en place à ce moment-là, et peut simuler une panne de construction ou de copie de la base ; le faux curl
peut simuler un site qui ne répond pas. On vérifie ainsi l'ordre des opérations et les retours en arrière.

Lancer : python -m pytest deploiement/tests   (bash et git nécessaires : sautés sous Windows)
"""
import fcntl
import os
import shutil
import stat
import subprocess
from pathlib import Path

import pytest

RACINE = Path(__file__).resolve().parents[2]
SCRIPT = RACINE / "deploiement" / "serveur" / "deployer.sh"

pytestmark = pytest.mark.skipif(
    shutil.which("bash") is None or shutil.which("git") is None or os.name == "nt",
    reason="bash et git (Linux) nécessaires",
)

IDENTITE = {
    "GIT_AUTHOR_NAME": "Essai", "GIT_AUTHOR_EMAIL": "essai@example.invalid",
    "GIT_COMMITTER_NAME": "Essai", "GIT_COMMITTER_EMAIL": "essai@example.invalid",
}

# Faux docker : note « commit court | arguments », imprime une fausse copie pour pg_dump, et échoue sur demande.
FAUX_DOCKER = r"""#!/bin/bash
tete="$(git rev-parse HEAD 2>/dev/null || echo aucun)"
echo "$tete|$*" >> "$JOURNAL_FAUX"
case " $* " in
    *" pg_dump "*)
        [ -z "${FAUX_DUMP_ECHEC:-}" ] || exit 1
        echo "FAUSSE-COPIE-DE-LA-BASE" ;;
    *" up "*)
        [ "$tete" != "${FAUX_DOCKER_CASSE:-}" ] || exit 1 ;;
    *" ps "*)
        [ "$tete" = "${FAUX_CELERY_ARRETE:-}" ] || echo "identifiant-du-conteneur" ;;
esac
exit 0
"""

FAUX_CURL = r"""#!/bin/bash
tete="$(git rev-parse HEAD 2>/dev/null || echo aucun)"
echo "$tete|curl $*" >> "$JOURNAL_FAUX"
[ "$tete" != "${FAUX_CURL_CASSE:-}" ] || exit 22
exit 0
"""


def git(*args, cwd):
    r = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True,
                       env={**os.environ, **IDENTITE})
    assert r.returncode == 0, r.stderr
    return r.stdout.strip()


def commit(depot, nom):
    (depot / "version.txt").write_text(nom + "\n")
    git("add", "version.txt", cwd=depot)
    git("commit", "-q", "-m", nom, cwd=depot)
    return git("rev-parse", "HEAD", cwd=depot)


class Monde:
    """Une origine (GitHub), une copie de travail (le poste du développeur) et le dépôt du serveur."""

    def __init__(self, tmp_path):
        self.tmp = tmp_path
        self.origine = tmp_path / "origine.git"
        git("init", "-q", "--bare", "-b", "main", str(self.origine), cwd=tmp_path)
        self.poste = tmp_path / "poste"
        git("clone", "-q", str(self.origine), str(self.poste), cwd=tmp_path)
        git("checkout", "-q", "-b", "main", cwd=self.poste)
        (self.poste / ".gitignore").write_text(".env\n")
        git("add", ".gitignore", cwd=self.poste)
        self.a = commit(self.poste, "A")
        git("push", "-q", "origin", "main", cwd=self.poste)

        self.depot = tmp_path / "serveur" / "mathnexus-plateforme"
        git("clone", "-q", str(self.origine), str(self.depot), cwd=tmp_path)
        git("checkout", "-q", "--detach", self.a, cwd=self.depot)
        (self.depot / ".env").write_text("DOMAINE=essai.example\nPOSTGRES_PASSWORD=secret-a-ne-jamais-afficher\n")

        self.b = commit(self.poste, "B")
        git("push", "-q", "origin", "main", cwd=self.poste)

        self.etat = tmp_path / "serveur" / "etat"
        self.faux = tmp_path / "faux"
        self.faux.mkdir()
        for nom, texte in (("docker", FAUX_DOCKER), ("curl", FAUX_CURL)):
            chemin = self.faux / nom
            chemin.write_text(texte)
            chemin.chmod(0o755)
        self.journal_faux = tmp_path / "appels.txt"
        self.journal_faux.touch()

    def lancer(self, *args, ssh=None, **env_en_plus):
        env = {
            "PATH": f"{self.faux}:{os.environ['PATH']}",
            "HOME": str(self.tmp / "serveur"),
            "JOURNAL_FAUX": str(self.journal_faux),
            "MATHNEXUS_DEPOT": str(self.depot),
            "MATHNEXUS_ETAT": str(self.etat),
            "MATHNEXUS_ATTENTE_VERROU": "1",
            "MATHNEXUS_ESSAIS_SITE": "1",
            "MATHNEXUS_ATTENTE_SERVICES": "0",
            **IDENTITE,
            **env_en_plus,
        }
        if ssh is not None:
            env["SSH_ORIGINAL_COMMAND"] = ssh
        return subprocess.run(["bash", str(SCRIPT), *args], capture_output=True, text=True, env=env, timeout=60)

    def tete(self):
        return git("rev-parse", "HEAD", cwd=self.depot)

    def appels(self):
        return self.journal_faux.read_text().splitlines()

    def appels_docker_up(self):
        return [a for a in self.appels() if " up " in f" {a.split('|', 1)[1]} "]

    def journal(self):
        chemin = self.etat / "journal.log"
        return chemin.read_text() if chemin.exists() else ""

    def copies(self):
        dossier = self.etat / "sauvegardes"
        return sorted(dossier.glob("*.dump")) if dossier.exists() else []


@pytest.fixture
def monde(tmp_path):
    return Monde(tmp_path)


# --- Ce que la clé peut demander -------------------------------------------------------------------------


@pytest.mark.parametrize("demande", [
    "id",
    "bash",
    "rm -rf /",
    "deployer",
    "deployer main",
    "deployer HEAD~1",
    "revenir maintenant",
    "etat; id",
])
def test_refuse_toute_autre_demande_sans_rien_toucher(monde, demande):
    r = monde.lancer(ssh=demande)
    assert r.returncode != 0
    assert "refusé" in r.stderr.lower()
    assert monde.appels() == []
    assert monde.tete() == monde.a


@pytest.mark.parametrize("sha", [
    "abc",                       # trop court
    "A" * 40,                    # majuscules
    "0" * 39 + "g",              # pas hexadécimal
    "0" * 40 + ";id",            # commande collée
    "$(id)" + "0" * 35,
])
def test_refuse_un_identifiant_de_commit_mal_forme(monde, sha):
    r = monde.lancer(ssh=f"deployer {sha}")
    assert r.returncode != 0
    assert monde.appels() == []


def test_refuse_un_commit_qui_n_est_pas_dans_main(monde):
    git("checkout", "-q", "-b", "essai", cwd=monde.poste)
    c = commit(monde.poste, "C, jamais fusionné")
    git("push", "-q", "origin", "essai", cwd=monde.poste)
    # Le serveur connaît déjà ce commit (un « git clone » récupère toutes les branches) : seule la règle
    # « doit être dans main » peut le refuser.
    git("fetch", "-q", "origin", "essai", cwd=monde.depot)
    r = monde.lancer(ssh=f"deployer {c}")
    assert r.returncode != 0
    assert "main" in r.stderr
    assert monde.appels() == []
    assert monde.tete() == monde.a


def test_refuse_si_le_depot_a_ete_modifie_a_la_main_sur_le_serveur(monde):
    (monde.depot / "version.txt").write_text("retouche faite sur le serveur\n")
    r = monde.lancer(ssh=f"deployer {monde.b}")
    assert r.returncode != 0
    assert "modifi" in r.stderr
    assert monde.appels() == []
    assert (monde.depot / "version.txt").read_text() == "retouche faite sur le serveur\n"


def test_un_seul_deploiement_a_la_fois(monde):
    monde.etat.mkdir(parents=True)
    with open(monde.etat / "verrou", "w") as verrou:
        fcntl.flock(verrou, fcntl.LOCK_EX)       # un autre déploiement est en cours
        r = monde.lancer(ssh=f"deployer {monde.b}")
    assert r.returncode != 0
    assert "en cours" in r.stderr
    assert monde.appels() == []


# --- Déployer ----------------------------------------------------------------------------------------------


def test_deploie_le_commit_demande_et_verifie_le_site(monde):
    r = monde.lancer(ssh=f"deployer {monde.b}")
    assert r.returncode == 0, r.stderr
    assert monde.tete() == monde.b
    ups = monde.appels_docker_up()
    assert len(ups) == 1
    tete, commande = ups[0].split("|", 1)
    assert tete == monde.b                       # construit APRÈS être passé sur B
    assert "compose up -d --build --wait" in commande
    urls = [a for a in monde.appels() if "curl" in a]
    assert any("https://essai.example/api/auth/session/" in u for u in urls)
    assert any(u.rstrip().endswith("https://essai.example/") for u in urls)
    assert f"deployer {monde.b} ok" in monde.journal()


def test_marche_aussi_depuis_les_arguments_pour_un_lancement_a_la_main(monde):
    r = monde.lancer("deployer", monde.b)
    assert r.returncode == 0, r.stderr
    assert monde.tete() == monde.b


def test_copie_privee_de_la_base_avant_de_toucher_au_code(monde):
    r = monde.lancer(ssh=f"deployer {monde.b}")
    assert r.returncode == 0, r.stderr
    appels = monde.appels()
    i_dump = next(i for i, a in enumerate(appels) if "pg_dump" in a)
    i_up = next(i for i, a in enumerate(appels) if " up " in f" {a.split('|', 1)[1]} ")
    assert i_dump < i_up
    assert appels[i_dump].split("|")[0] == monde.a  # copie faite quand l'ancienne version tournait encore
    [copie] = monde.copies()
    assert "FAUSSE-COPIE-DE-LA-BASE" in copie.read_text()
    assert stat.S_IMODE(copie.stat().st_mode) == 0o600
    assert stat.S_IMODE(copie.parent.stat().st_mode) == 0o700


def test_garde_les_5_copies_les_plus_recentes(monde):
    dossier = monde.etat / "sauvegardes"
    dossier.mkdir(parents=True)
    for i in range(7):
        (dossier / f"avant-20200101T00000{i}Z-ancienne.dump").write_text("vieille")
    r = monde.lancer(ssh=f"deployer {monde.b}")
    assert r.returncode == 0, r.stderr
    copies = monde.copies()
    assert len(copies) == 5
    assert any("FAUSSE-COPIE" in c.read_text() for c in copies)   # la nouvelle est gardée
    assert not (dossier / "avant-20200101T000000Z-ancienne.dump").exists()


def test_ne_touche_a_rien_si_la_copie_de_la_base_echoue(monde):
    r = monde.lancer(ssh=f"deployer {monde.b}", FAUX_DUMP_ECHEC="1")
    assert r.returncode != 0
    assert monde.tete() == monde.a
    assert monde.appels_docker_up() == []
    assert monde.copies() == []                  # pas de copie vide ou partielle laissée


# --- Retour en arrière ------------------------------------------------------------------------------------


def test_retour_automatique_si_le_site_ne_repond_pas(monde):
    r = monde.lancer(ssh=f"deployer {monde.b}", FAUX_CURL_CASSE=monde.b)
    assert r.returncode != 0
    assert monde.tete() == monde.a
    assert [u.split("|")[0] for u in monde.appels_docker_up()] == [monde.b, monde.a]
    journal = monde.journal()
    assert f"deployer {monde.b} echec" in journal
    assert f"retour {monde.a} ok" in journal
    assert "base" in r.stderr                    # rappel : la base n'est pas restaurée automatiquement


def test_retour_automatique_si_la_construction_echoue(monde):
    r = monde.lancer(ssh=f"deployer {monde.b}", FAUX_DOCKER_CASSE=monde.b)
    assert r.returncode != 0
    assert monde.tete() == monde.a
    assert f"retour {monde.a} ok" in monde.journal()


def test_retour_automatique_si_worker_ou_beat_ne_tiennent_pas(monde):
    # Décembre 2026 : worker et beat redémarraient en boucle (module manquant) alors que le site répondait ;
    # le déploiement était vert. Désormais, ils doivent être en marche après la mise en service.
    r = monde.lancer(ssh=f"deployer {monde.b}", FAUX_CELERY_ARRETE=monde.b)
    assert r.returncode != 0
    assert monde.tete() == monde.a
    assert "worker" in r.stderr
    assert f"retour {monde.a} ok" in monde.journal()


def test_verifie_worker_et_beat_apres_la_mise_en_service(monde):
    assert monde.lancer(ssh=f"deployer {monde.b}").returncode == 0
    ps = [a for a in monde.appels() if " ps " in f" {a.split('|', 1)[1]} "]
    assert any("worker" in a for a in ps) and any("beat" in a for a in ps)


def test_revenir_remet_la_version_precedente(monde):
    assert monde.lancer(ssh=f"deployer {monde.b}").returncode == 0
    r = monde.lancer(ssh="revenir")
    assert r.returncode == 0, r.stderr
    assert monde.tete() == monde.a
    assert f"revenir {monde.a} ok" in monde.journal()
    assert len(monde.copies()) == 2              # copie de la base avant le retour aussi


def test_revenir_sans_version_precedente_ne_fait_rien(monde):
    r = monde.lancer(ssh="revenir")
    assert r.returncode != 0
    assert "précédente" in r.stderr
    assert monde.appels() == []


# --- État ---------------------------------------------------------------------------------------------------


def test_etat_dit_ce_qui_tourne_sans_rien_reveler_du_env(monde):
    assert monde.lancer(ssh=f"deployer {monde.b}").returncode == 0
    r = monde.lancer(ssh="etat")
    assert r.returncode == 0, r.stderr
    assert monde.b in r.stdout
    assert monde.a in r.stdout
    assert "secret-a-ne-jamais-afficher" not in r.stdout + r.stderr
