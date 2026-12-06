"""Lot 1g : mises à jour de sécurité automatiques, Dependabot, santé vérifiée après chaque déploiement."""
import re
import subprocess
from pathlib import Path

RACINE = Path(__file__).resolve().parents[2]
SCRIPT = RACINE / "deploiement" / "serveur" / "08_mises_a_jour.sh"
DEPENDABOT = RACINE / ".github" / "dependabot.yml"


def test_mises_a_jour_de_securite_seulement_avec_redemarrage_apres_la_sauvegarde():
    t = SCRIPT.read_text(encoding="utf-8")
    assert "unattended-upgrades" in t
    assert '"${distro_id}:${distro_codename}-security";' in t
    assert "-updates" not in t, "seulement les correctifs de sécurité, pas toutes les mises à jour"
    assert 'Unattended-Upgrade::Automatic-Reboot "true";' in t
    # La sauvegarde part à 03 h 35 : le redémarrage éventuel vient après.
    heure = re.search(r'Automatic-Reboot-Time "(\d\d):(\d\d)";', t)
    assert heure and (int(heure.group(1)), int(heure.group(2))) >= (4, 30)
    assert 'APT::Periodic::Unattended-Upgrade "1";' in t


def test_le_script_refuse_sans_root(tmp_path):
    r = subprocess.run(["bash", str(SCRIPT)], capture_output=True, text=True, env={"PATH": "/usr/bin:/bin", "EUID_FORCE": ""})
    if subprocess.run(["id", "-u"], capture_output=True, text=True).stdout.strip() != "0":
        assert r.returncode != 0 and "root" in (r.stdout + r.stderr)


def test_verifier_serveur_controle_les_mises_a_jour():
    t = (RACINE / "deploiement" / "serveur" / "verifier_serveur.sh").read_text(encoding="utf-8")
    assert "52mathnexus-mises-a-jour" in t and "unattended-upgrades" in t


def test_dependabot_surveille_les_quatre_sources():
    t = DEPENDABOT.read_text(encoding="utf-8")
    for ecosysteme, dossier in (("pip", "/backend"), ("npm", "/frontend"), ("github-actions", "/"), ("docker", "/backend")):
        assert re.search(rf'package-ecosystem: "{ecosysteme}"\n\s+directory: "{dossier}"', t), ecosysteme
    assert t.count('interval: "weekly"') >= 4


def test_le_deploiement_verifie_la_sante_vue_d_internet():
    t = (RACINE / ".github" / "workflows" / "deployer.yml").read_text(encoding="utf-8")
    assert '"$URL/api/sante/"' in t
