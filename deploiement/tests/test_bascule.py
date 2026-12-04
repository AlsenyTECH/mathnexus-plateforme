"""Adresse du site et scénario V1 (deploiement/serveur/bascule.sh, lot 1f).

    bash deploiement/serveur/bascule.sh domaine app.<domaine>   DNS vérifié, .env changé (copie gardée), HTTPS vérifié
    bash deploiement/serveur/bascule.sh essai-v1                scénario V1 sur le domaine, comptes d'essai effacés après

docker, curl et getent sont faux : chaque appel est noté, et l'on vérifie l'ordre des étapes et que les mots de
passe d'essai ne passent ni par la ligne de commande ni par l'écran. (« bilan » et « copier », qui lisaient la base de
Vercel, ont été retirés avec le reste du code propre à Vercel.)
"""
import os
import shutil
import stat
import subprocess
from pathlib import Path

import pytest

RACINE = Path(__file__).resolve().parents[2]
SCRIPT = RACINE / "deploiement" / "serveur" / "bascule.sh"
IP = "203.0.113.10"
NOM = "app.exemple.com"
MDP = "MotDePasseEssai42"

pytestmark = pytest.mark.skipif(
    shutil.which("bash") is None or shutil.which("flock") is None or os.name == "nt",
    reason="bash et flock (Linux) nécessaires",
)

FAUX_DOCKER = r"""#!/bin/bash
echo "docker $*" >> "$JOURNAL_FAUX"
panne() { [ -n "${FAUX_PANNE:-}" ] && [[ " $* " == *"$FAUX_PANNE"* ]]; }
if panne "$@"; then cat >/dev/null 2>&1 || true; exit 1; fi
case " $* " in
    *" ps --status running "*) [ -n "${FAUX_ARRETE:-}" ] || echo "abc123" ;;
    *" preparer_essai_v1 --production-avant-bascule"*)
        echo "MDP_ADMIN=$FAUX_MDP MDP_ELEVE=b2 MDP_AWA=c3 MDP_DEMO=d4 GROUPE_DEMO=0f0f" ;;
    *" run --rm --network host "*)
        precedent=""; for a in "$@"; do [ "$precedent" != --env-file ] || cp "$a" "$FAUX_RECU/essai.env"; precedent="$a"; done
        echo "Scénario V1 : tout est passé."; exit "${FAUX_E2E:-0}" ;;
esac
exit 0
"""

FAUX_CURL = r"""#!/bin/bash
echo "curl $*" >> "$JOURNAL_FAUX"
[ -z "${FAUX_CURL_ECHEC:-}" ] || exit 7
"""

FAUX_GETENT = r"""#!/bin/bash
case "$1" in
    ahostsv4) [ -z "${FAUX_V4:-}" ] || printf '%s STREAM %s\n%s DGRAM\n' "$FAUX_V4" "$2" "$FAUX_V4" ;;
    ahostsv6) [ -z "${FAUX_V4:-}" ] || printf '::ffff:%s STREAM %s\n' "$FAUX_V4" "$2"
              [ -z "${FAUX_V6:-}" ] || printf '%s STREAM %s\n' "$FAUX_V6" "$2" ;;
esac
"""

ENV_INITIAL = (
    "# Fabriqué par 05_env.sh\nDOMAINE=203-0-113-10.sslip.io\nDJANGO_ALLOWED_HOSTS=203-0-113-10.sslip.io\n"
    "DJANGO_CSRF_TRUSTED_ORIGINS=https://203-0-113-10.sslip.io\nDJANGO_SECRET_KEY=abc$def#ghi\n"
    "ADMIN_MOT_DE_PASSE_PROVISOIRE='Mot de$passe'\nADMIN_NOM=\"N'Diaye\"\n"
)


class Serveur:
    def __init__(self, tmp_path):
        self.tmp = tmp_path
        self.depot = tmp_path / "depot"
        (self.depot / "frontend" / "e2e").mkdir(parents=True)
        shutil.copy(RACINE / "frontend" / "package-lock.json", self.depot / "frontend")
        (self.depot / "frontend" / "e2e" / "v1.mjs").write_text("// scénario\n")
        self.env = self.depot / ".env"
        self.env.write_text(ENV_INITIAL)
        self.env.chmod(0o600)
        self.travail = tmp_path / "bascule"
        self.recu = tmp_path / "recu"
        self.recu.mkdir()
        self.faux = tmp_path / "faux"
        self.faux.mkdir()
        for nom, texte in (("docker", FAUX_DOCKER), ("curl", FAUX_CURL), ("getent", FAUX_GETENT)):
            (self.faux / nom).write_text(texte)
            (self.faux / nom).chmod(0o755)
        self.journal_faux = tmp_path / "appels.txt"
        self.journal_faux.touch()

    def lancer(self, *args, entree="", **env_en_plus):
        env = {
            "PATH": f"{self.faux}:{os.environ['PATH']}",
            "HOME": str(self.tmp),
            "JOURNAL_FAUX": str(self.journal_faux),
            "FAUX_RECU": str(self.recu),
            "FAUX_MDP": MDP,
            "FAUX_V4": IP,
            "IP_SERVEUR": IP,
            "MATHNEXUS_DEPOT": str(self.depot),
            "MATHNEXUS_BASCULE": str(self.travail),
            "MATHNEXUS_ETAT": str(self.tmp / "etat"),
            "MATHNEXUS_ATTENTE_SITE": "1",
            **env_en_plus,
        }
        return subprocess.run(["bash", str(SCRIPT), *args], input=entree, capture_output=True, text=True,
                              env=env, timeout=60)

    def appels(self):
        return [l for l in self.journal_faux.read_text().splitlines() if l.startswith("docker ")]

    def indice(self, morceau):
        return next(i for i, l in enumerate(self.appels()) if morceau in l)


@pytest.fixture
def serveur(tmp_path):
    return Serveur(tmp_path)


def mode(chemin):
    return stat.S_IMODE(chemin.stat().st_mode)


# --- Demandes refusées ------------------------------------------------------------------------------------------

@pytest.mark.parametrize("args", [(), ("domaine",), ("domaine", "app_exemple.com"), ("domaine", "77-1-2-3.sslip.io"),
                                  ("domaine", "app.exemple.com; rm -rf /"), ("bilan",), ("copier",), ("supprimer",)])
def test_demandes_refusees(serveur, args):
    r = serveur.lancer(*args)
    assert r.returncode == 64, r.stderr
    assert serveur.appels() == []


def test_refuse_sudo(serveur):
    r = serveur.lancer("essai-v1", SUDO_USER="ubuntu")
    assert r.returncode == 64 and "sans sudo" in r.stderr


# --- domaine ----------------------------------------------------------------------------------------------------

def test_domaine_change_le_env_et_verifie_le_https(serveur):
    r = serveur.lancer("domaine", "App.Exemple.com")
    assert r.returncode == 0, r.stderr
    texte = serveur.env.read_text()
    assert f"DOMAINE={NOM}\n" in texte and f"DJANGO_ALLOWED_HOSTS={NOM}\n" in texte
    assert f"DJANGO_CSRF_TRUSTED_ORIGINS=https://{NOM}\n" in texte
    assert "sslip" not in texte
    assert "DJANGO_SECRET_KEY=abc$def#ghi\n" in texte and "ADMIN_MOT_DE_PASSE_PROVISOIRE='Mot de$passe'\n" in texte
    assert "ADMIN_NOM=\"N'Diaye\"\n" in texte
    assert mode(serveur.env) == 0o600
    copies = list(serveur.travail.glob("env-avant-domaine-*"))
    assert len(copies) == 1 and copies[0].read_text() == ENV_INITIAL and mode(copies[0]) == 0o600
    assert "docker compose up -d --wait" in serveur.appels()
    assert f"curl -fsS -o /dev/null --max-time 10 https://{NOM}/api/auth/session/" in serveur.journal_faux.read_text()
    assert f"URL_SITE = https://{NOM}" in r.stdout
    assert "SERVEUR_KNOWN_HOSTS" in r.stdout


def test_domaine_refuse_si_le_dns_ne_donne_pas_l_ip_du_serveur(serveur):
    r = serveur.lancer("domaine", NOM, FAUX_V4="198.51.100.7")
    assert r.returncode == 1 and "198.51.100.7" in r.stderr
    assert serveur.env.read_text() == ENV_INITIAL and serveur.appels() == []


def test_domaine_refuse_un_nom_sans_dns(serveur):
    r = serveur.lancer("domaine", NOM, FAUX_V4="")
    assert r.returncode == 1 and "rien" in r.stderr
    assert serveur.env.read_text() == ENV_INITIAL


def test_domaine_refuse_une_adresse_ipv6(serveur):
    r = serveur.lancer("domaine", NOM, FAUX_V6="2001:db8::1")
    assert r.returncode == 1 and "AAAA" in r.stderr
    assert serveur.env.read_text() == ENV_INITIAL and serveur.appels() == []


def test_domaine_remet_l_ancien_env_si_le_site_ne_repond_pas(serveur):
    r = serveur.lancer("domaine", NOM, FAUX_CURL_ECHEC="1")
    assert r.returncode == 1 and "ancien .env remis" in r.stderr
    assert serveur.env.read_text() == ENV_INITIAL
    assert serveur.appels().count("docker compose up -d --wait") == 2


# --- essai-v1 ---------------------------------------------------------------------------------------------------

def avec_domaine(serveur):
    serveur.env.write_text(ENV_INITIAL.replace("203-0-113-10.sslip.io", NOM))


def test_essai_v1_sur_le_domaine_puis_comptes_effaces(serveur):
    avec_domaine(serveur)
    r = serveur.lancer("essai-v1")
    assert r.returncode == 0, r.stderr
    assert "ESSAI V1 RÉUSSI" in r.stdout
    recu = (serveur.recu / "essai.env").read_text().split()
    assert f"BASE=https://{NOM}" in recu and f"MDP_ADMIN={MDP}" in recu and "GROUPE_DEMO=0f0f" in recu
    assert MDP not in r.stdout + r.stderr                         # jamais affiché
    assert not any(MDP in l for l in serveur.appels())            # jamais sur une ligne de commande
    appels = serveur.appels()
    assert "mcr.microsoft.com/playwright:v1.65.1-noble" in appels[serveur.indice("--network host")]
    assert serveur.indice("--network host") < serveur.indice("preparer_essai_v1 --effacer")
    assert not (serveur.travail / "essai-v1.env").exists()


def test_essai_v1_rate_efface_quand_meme_les_comptes(serveur):
    avec_domaine(serveur)
    r = serveur.lancer("essai-v1", FAUX_E2E="1")
    assert r.returncode == 1 and "a échoué" in r.stderr
    assert any("preparer_essai_v1 --effacer" in l for l in serveur.appels())
    assert not (serveur.travail / "essai-v1.env").exists()


def test_essai_v1_refuse_par_la_base_ne_lance_rien(serveur):
    avec_domaine(serveur)
    r = serveur.lancer("essai-v1", FAUX_PANNE="preparer_essai_v1 --production-avant-bascule")
    assert r.returncode == 1 and "données réelles" in r.stderr
    assert not any("--network host" in l or "--effacer" in l for l in serveur.appels())


def test_essai_v1_refuse_si_la_plateforme_ne_tourne_pas(serveur):
    avec_domaine(serveur)
    r = serveur.lancer("essai-v1", FAUX_ARRETE="1")
    assert r.returncode == 1 and "ne tourne pas" in r.stderr
