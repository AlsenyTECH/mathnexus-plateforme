"""Bascule de Vercel vers le serveur (deploiement/serveur/bascule.sh, lot 1f).

    bash deploiement/serveur/bascule.sh tout app.<domaine>      tout d'un coup, étapes déjà faites sautées

    bash deploiement/serveur/bascule.sh domaine app.<domaine>   DNS vérifié, .env changé (copie gardée), HTTPS vérifié
    bash deploiement/serveur/bascule.sh essai-v1                scénario V1 sur le domaine, comptes d'essai effacés après
    bash deploiement/serveur/bascule.sh bilan  < neon.txt       ce que contient la base de Vercel (lecture seule)
    bash deploiement/serveur/bascule.sh copier < neon.txt       base de Vercel → serveur, avec copie de sécurité

docker, curl, getent, sudo, systemctl et mathnexus-restaurer sont faux : chaque appel est noté, et l'on vérifie l'ordre des étapes, ce qui n'arrive jamais
(site arrêté avant la copie de sécurité, fichiers effacés après un import raté), et que les secrets (adresse de la
base, mots de passe d'essai) ne passent ni par la ligne de commande ni par l'écran.
"""
import json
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
NEON = "postgresql://neondb_owner:Secret-Neon-123@ep-calme-1234-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require"
MDP = "MotDePasseEssai42"
# Version de Playwright lue comme le fait bascule.sh : le test suit les mises à jour de Dependabot.
PLAYWRIGHT = json.loads((RACINE / "frontend" / "package-lock.json").read_text(encoding="utf-8"))[
    "packages"]["node_modules/playwright-core"]["version"]
DATE_COPIE = "2026-12-05T213000Z"

pytestmark = pytest.mark.skipif(
    shutil.which("bash") is None or shutil.which("flock") is None or os.name == "nt",
    reason="bash et flock (Linux) nécessaires",
)

COMPTES_NEON = "comptes.utilisateur|12\ncomptes.journalaudit|40\ndevoirs.photo|3\n"

FAUX_DOCKER = r"""#!/bin/bash
echo "docker $*" >> "$JOURNAL_FAUX"
[ -z "${DATABASE_URL:-}" ] || echo "$DATABASE_URL" >> "$FAUX_RECU/adresses"
panne() { [ -n "${FAUX_PANNE:-}" ] && [[ " $* " == *"$FAUX_PANNE"* ]]; }
if panne "$@"; then cat >/dev/null 2>&1 || true; exit 1; fi
case " $* " in
    *" ps --status running "*) [ -n "${FAUX_ARRETE:-}" ] || echo "abc123" ;;
    *" preparer_essai_v1 --production-avant-bascule"*)
        echo "MDP_ADMIN=$FAUX_MDP MDP_ELEVE=b2 MDP_AWA=c3 MDP_DEMO=d4 GROUPE_DEMO=0f0f" ;;
    *" run --rm --network host "*)
        precedent=""; for a in "$@"; do [ "$precedent" != --env-file ] || cp "$a" "$FAUX_RECU/essai.env"; precedent="$a"; done
        echo "Scénario V1 : tout est passé."; exit "${FAUX_E2E:-0}" ;;
    *" bilan_base --comptes"*)
        if [ -n "${DATABASE_URL:-}" ]; then printf "$FAUX_NEON_COMPTES"; else printf "${FAUX_SERVEUR_COMPTES:-$FAUX_NEON_COMPTES}"; fi ;;
    *" bilan_base"*) if [ "${FAUX_REEL:-oui}" = oui ]; then echo "Données réelles : oui (3 compte(s) autre(s) que l'admin)"; else echo "Données réelles : non (installation seule)"; fi ;;
    *" pg_dump "*) echo "COPIE-PG" ;;
    *" tar -C /app/fichiers -cf "*) echo "COPIE-TAR" ;;
    *" exporter_base"*) echo '[{"model": "comptes.utilisateur", "pk": 1, "fields": {}}]' ;;
    *" importer_base --remplacer"*) cat > "$FAUX_RECU/import" ;;
    *" tar -C /app/fichiers -xf "*) cat > "$FAUX_RECU/tar-remis" ;;
esac
exit 0
"""

FAUX_CURL = r"""#!/bin/bash
echo "curl $*" >> "$JOURNAL_FAUX"
[ -z "${FAUX_CURL_ECHEC:-}" ] || exit 7
"""

FAUX_SUDO = r"""#!/bin/bash
echo "sudo $*" >> "$JOURNAL_FAUX"
exec "$@"
"""

FAUX_SYSTEMCTL = r"""#!/bin/bash
echo "systemctl $*" >> "$JOURNAL_FAUX"
exit "${FAUX_SAUVEGARDE:-0}"
"""

FAUX_RESTAURER = r"""#!/bin/bash
echo "mathnexus-restaurer $*" >> "$JOURNAL_FAUX"
"""

FAUX_VERIFIER = r"""#!/bin/bash
echo "verifier_serveur" >> "$JOURNAL_FAUX"
if [ -n "${FAUX_VERIF_KO:-}" ]; then echo "  ÉCHEC  sauvegarde"; echo "1 problème."; exit 1; fi
echo "Tout est bon."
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
        (self.depot / "deploiement" / "serveur").mkdir(parents=True)
        (self.depot / "deploiement" / "serveur" / "verifier_serveur.sh").write_text(FAUX_VERIFIER)
        self.etat_sauvegarde = tmp_path / "etat-sauvegarde"
        self.etat_sauvegarde.mkdir()
        (self.etat_sauvegarde / "derniere_reussite").write_text(DATE_COPIE + "\n")
        for nom, texte in (("docker", FAUX_DOCKER), ("curl", FAUX_CURL), ("getent", FAUX_GETENT),
                           ("sudo", FAUX_SUDO), ("systemctl", FAUX_SYSTEMCTL), ("mathnexus-restaurer", FAUX_RESTAURER)):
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
            "FAUX_NEON_COMPTES": COMPTES_NEON,
            "FAUX_V4": IP,
            "IP_SERVEUR": IP,
            "MATHNEXUS_DEPOT": str(self.depot),
            "MATHNEXUS_BASCULE": str(self.travail),
            "MATHNEXUS_ETAT": str(self.tmp / "etat"),
            "MATHNEXUS_ATTENTE_SITE": "1",
            "MATHNEXUS_ETAT_SAUVEGARDE": str(self.etat_sauvegarde),
            **env_en_plus,
        }
        return subprocess.run(["bash", str(SCRIPT), *args], input=entree, capture_output=True, text=True,
                              env=env, timeout=60)

    def appels(self):
        return [l for l in self.journal_faux.read_text().splitlines() if l.startswith("docker ")]

    def tout(self):
        return self.journal_faux.read_text().splitlines()

    def indice(self, morceau):
        return next(i for i, l in enumerate(self.appels()) if morceau in l)


@pytest.fixture
def serveur(tmp_path):
    return Serveur(tmp_path)


def mode(chemin):
    return stat.S_IMODE(chemin.stat().st_mode)


# --- Demandes refusées ------------------------------------------------------------------------------------------

@pytest.mark.parametrize("args", [(), ("domaine",), ("domaine", "app_exemple.com"), ("domaine", "77-1-2-3.sslip.io"),
                                  ("domaine", "app.exemple.com; rm -rf /"), ("copier", "en-plus"), ("tout",),
                                  ("tout", "77-1-2-3.sslip.io"), ("supprimer",)])
def test_demandes_refusees(serveur, args):
    r = serveur.lancer(*args)
    assert r.returncode == 64, r.stderr
    assert serveur.appels() == []


def test_refuse_sudo(serveur):
    r = serveur.lancer("bilan", entree=NEON, SUDO_USER="ubuntu")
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
    assert f"mcr.microsoft.com/playwright:v{PLAYWRIGHT}-noble" in appels[serveur.indice("--network host")]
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


# --- bilan ------------------------------------------------------------------------------------------------------

def test_bilan_lit_neon_sans_rien_ecrire(serveur):
    r = serveur.lancer("bilan", entree=f"DATABASE_URL_UNPOOLED={NEON}\r\n")
    assert r.returncode == 0, r.stderr
    assert "Données réelles : oui" in r.stdout
    assert (serveur.recu / "adresses").read_text().split() == [NEON]   # par l'environnement
    appels = serveur.appels()
    assert not any(NEON in l or "Secret-Neon" in l for l in appels)   # jamais sur la ligne de commande
    assert "Secret-Neon" not in r.stdout + r.stderr
    assert any("-e DATABASE_URL -e DB_POOLER=1 api python manage.py bilan_base" in l for l in appels)
    assert not any(m in l for l in appels for m in ("stop", "importer_base", "pg_dump", " up "))


@pytest.mark.parametrize("extrait", [f"psql '{NEON}'", f'DATABASE_URL="{NEON}"', f"  {NEON}  \n"])
def test_bilan_accepte_ce_que_neon_fait_copier(serveur, extrait):
    r = serveur.lancer("bilan", entree=extrait)
    assert r.returncode == 0, r.stderr
    assert (serveur.recu / "adresses").read_text().split() == [NEON]


def test_bilan_dit_quand_rien_n_a_ete_colle(serveur):
    r = serveur.lancer("bilan", entree="\n")
    assert r.returncode == 1 and "le collage n'a pas marché" in r.stderr


def test_le_message_d_erreur_ne_montre_pas_le_mot_de_passe(serveur):
    r = serveur.lancer("bilan", entree="motdepasse-tres-secret-sans-adresse")
    assert r.returncode == 1 and "tres-secret" not in r.stderr


@pytest.mark.parametrize("adresse", ["postgres://mathnexus:secret@db:5432/mathnexus",
                                     "postgresql://u:p@exemple.com/neondb", "postgresql://u:p@x.neon.tech/neondb; id"])
def test_bilan_refuse_une_adresse_qui_n_est_pas_neon(serveur, adresse):
    r = serveur.lancer("bilan", entree=adresse)
    assert r.returncode == 1 and "Adresse refusée" in r.stderr
    assert serveur.appels() == [] or all("ps --status" in l for l in serveur.appels())


# --- copier -----------------------------------------------------------------------------------------------------

def test_copier_dans_l_ordre_avec_copie_de_securite(serveur):
    r = serveur.lancer("copier", entree=NEON)
    assert r.returncode == 0, r.stderr
    assert "COPIE RÉUSSIE" in r.stdout
    i = serveur.indice
    assert i("pg_dump") < i("tar -C /app/fichiers -cf") < i("exporter_base") < i("stop web api") \
        < i("find /app/fichiers -mindepth 1 -delete") < i("importer_base --remplacer") \
        < i("verifier_fichiers") < i("up -d --wait")
    securite = next(serveur.travail.glob("avant-copie-*"))
    assert (securite / "base.dump").read_text() == "COPIE-PG\n" and (securite / "fichiers.tar").read_text() == "COPIE-TAR\n"
    assert mode(securite / "base.dump") == 0o600 and mode(securite) == 0o700
    assert json.loads((serveur.recu / "import").read_text())[0]["model"] == "comptes.utilisateur"
    assert not list(serveur.travail.glob("neon-*.json"))           # export effacé (empreintes de mots de passe)
    # l'import et les contrôles visent la base du serveur, pas Neon
    assert "-e DATABASE_URL" not in serveur.appels()[i("importer_base")]
    assert "copier réussi" in (serveur.travail / "journal.log").read_text()


def test_import_rate_remet_les_fichiers_et_redemarre(serveur):
    r = serveur.lancer("copier", entree=NEON, FAUX_PANNE="importer_base")
    assert r.returncode == 1 and "inchangés" in r.stderr
    assert (serveur.recu / "tar-remis").read_text() == "COPIE-TAR\n"   # fichiers d'avant remis
    assert serveur.indice("importer_base") < serveur.indice("tar -C /app/fichiers -xf")
    assert serveur.appels()[-1] == "docker compose up -d"
    assert not any("verifier_fichiers" in l for l in serveur.appels())


def test_copie_de_securite_ratee_n_arrete_pas_le_site(serveur):
    r = serveur.lancer("copier", entree=NEON, FAUX_PANNE="pg_dump")
    assert r.returncode == 1 and "rien n'est fait" in r.stderr
    assert not any("stop" in l or "exporter_base" in l for l in serveur.appels())


def test_verifier_fichiers_en_echec_fait_echouer(serveur):
    r = serveur.lancer("copier", entree=NEON, FAUX_PANNE="verifier_fichiers")
    assert r.returncode == 1 and "verifier_fichiers" in r.stderr


def test_nombres_de_lignes_differents_font_echouer(serveur):
    r = serveur.lancer("copier", entree=NEON, FAUX_SERVEUR_COMPTES="comptes.utilisateur|11\ncomptes.journalaudit|41\ndevoirs.photo|3\n")
    assert r.returncode == 1 and "différents" in r.stderr
    assert "≠" in r.stdout


def test_le_journal_d_audit_peut_gagner_des_lignes(serveur):
    r = serveur.lancer("copier", entree=NEON, FAUX_SERVEUR_COMPTES="comptes.utilisateur|12\ncomptes.journalaudit|41\ndevoirs.photo|3\n")
    assert r.returncode == 0, r.stderr


# --- tout -------------------------------------------------------------------------------------------------------

def test_tout_d_un_coup_dans_l_ordre(serveur):
    r = serveur.lancer("tout", NOM, entree=NEON)
    assert r.returncode == 0, r.stderr
    lignes = serveur.tout()
    i = lambda m: next(k for k, l in enumerate(lignes) if m in l)
    assert i(f"https://{NOM}/api/auth/session/") < i("--network host") < i("preparer_essai_v1 --effacer") \
        < i("bilan_base") < i("importer_base --remplacer") < i("systemctl start mathnexus-sauvegarde.service") \
        < i(f"mathnexus-restaurer telecharger quotidien/{DATE_COPIE}") < i("verifier_serveur")
    assert f'mathnexus-restaurer essai {DATE_COPIE}' in r.stdout and "cle-sauvegarde.txt" in r.stdout
    assert "TOUT EST FAIT CÔTÉ SERVEUR" in r.stdout
    assert MDP not in r.stdout + r.stderr and "Secret-Neon" not in r.stdout + r.stderr
    assert f"DOMAINE={NOM}\n" in serveur.env.read_text()


def test_tout_relance_saute_ce_qui_est_fait(serveur):
    assert serveur.lancer("tout", NOM, entree=NEON).returncode == 0
    serveur.journal_faux.write_text("")
    r = serveur.lancer("tout", NOM)            # pas d'adresse Neon : elle n'est plus demandée
    assert r.returncode == 0, r.stderr
    assert "1/4 Domaine : déjà fait" in r.stdout and "2/4 Scénario V1 : déjà réussi" in r.stdout
    assert "3/4 Base de Vercel : déjà traitée" in r.stdout
    assert not any(m in l for l in serveur.tout() for m in ("--network host", "importer_base", "bilan_base", "getent"))
    assert any("systemctl start" in l for l in serveur.tout())


def test_tout_sans_donnees_reelles_ne_copie_pas(serveur):
    r = serveur.lancer("tout", NOM, entree=NEON, FAUX_REEL="non")
    assert r.returncode == 0, r.stderr
    assert "Rien à copier" in r.stdout
    assert not any("importer_base" in l or "stop web api" in l for l in serveur.tout())
    assert any("systemctl start" in l for l in serveur.tout())


def test_tout_s_arrete_si_le_scenario_echoue(serveur):
    r = serveur.lancer("tout", NOM, entree=NEON, FAUX_E2E="1")
    assert r.returncode == 1
    assert not any("bilan_base" in l or "systemctl" in l for l in serveur.tout())
    assert any("preparer_essai_v1 --effacer" in l for l in serveur.tout())


def test_tout_signale_un_probleme_de_verification(serveur):
    r = serveur.lancer("tout", NOM, entree=NEON, FAUX_VERIF_KO="1")
    assert r.returncode == 1 and "verifier_serveur.sh signale un problème" in r.stderr
    assert "TOUT EST FAIT" not in r.stdout


def test_tout_sauvegarde_ratee(serveur):
    r = serveur.lancer("tout", NOM, entree=NEON, FAUX_SAUVEGARDE="1")
    assert r.returncode == 1 and "sauvegarde a échoué" in r.stderr
    assert not any("telecharger" in l for l in serveur.tout())
