"""Règles des workflows GitHub Actions du déploiement (lot 1d).

La syntaxe et les expressions sont vérifiées par actionlint en CI (tâche « deploiement »). Ici, les règles de
sécurité qu'un fichier pourtant valide pourrait oublier. On lit le texte (pas de PyYAML dans le projet).
"""
import re
from pathlib import Path

RACINE = Path(__file__).resolve().parents[2]
TESTS = (RACINE / ".github" / "workflows" / "tests.yml").read_text(encoding="utf-8")
DEPLOYER = (RACINE / ".github" / "workflows" / "deployer.yml").read_text(encoding="utf-8")


def bloc_job(texte, nom):
    """Le texte d'une tâche : de « <nom>: » (2 espaces) à la tâche suivante."""
    m = re.search(rf"^  {nom}:\n(.*?)(?=^  [a-z_-]+:\n|\Z)", texte, re.S | re.M)
    assert m, f"tâche {nom} absente"
    return m.group(1)


def test_le_deploiement_attend_que_toute_la_ci_soit_verte():
    job = bloc_job(TESTS, "deployer")
    m = re.search(r"needs:\s*\[([^\]]*)\]", job)
    assert m and {n.strip() for n in m.group(1).split(",")} == {"backend", "deploiement", "frontend"}


def test_le_deploiement_ne_part_que_d_un_push_sur_main_et_une_fois_active():
    job = bloc_job(TESTS, "deployer")
    condition = re.search(r"if:\s*(.+)", job).group(1)
    assert "github.event_name == 'push'" in condition    # jamais depuis une PR (code pas encore relu)
    assert "github.ref == 'refs/heads/main'" in condition
    assert "vars.DEPLOIEMENT_ACTIF == 'oui'" in condition  # inactif tant que le serveur n'est pas prêt
    assert "uses: ./.github/workflows/deployer.yml" in job


def test_les_workflows_n_ont_que_le_droit_de_lire():
    for texte in (TESTS, DEPLOYER):
        assert re.search(r"^permissions:\n  contents: read\n", texte, re.M)
        assert "write" not in texte


def test_les_secrets_vivent_dans_l_environnement_production():
    job = bloc_job(DEPLOYER, "serveur")
    assert re.search(r"environment:\n\s+name: production", job)
    assert "github.ref == 'refs/heads/main'" in job     # lancement manuel : depuis main seulement


def test_un_seul_deploiement_a_la_fois_sans_en_couper_un_en_cours():
    job = bloc_job(DEPLOYER, "serveur")
    assert re.search(r"concurrency:\n\s+group: deploiement-production\n\s+cancel-in-progress: false", job)


def test_l_empreinte_du_serveur_est_epinglee():
    # Sans empreinte vérifiée, un faux serveur (DNS ou réseau détourné) recevrait la connexion.
    assert "StrictHostKeyChecking=yes" in DEPLOYER
    assert "StrictHostKeyChecking=no" not in DEPLOYER
    assert "SERVEUR_KNOWN_HOSTS" in DEPLOYER
    assert "ssh-keyscan" not in DEPLOYER                 # récupérer l'empreinte au vol ne prouve rien


def test_ne_demande_au_serveur_que_ce_que_le_script_force_accepte():
    assert 'demande="deployer $SHA"' in DEPLOYER
    assert "demande=revenir" in DEPLOYER
    # Les valeurs passent par des variables d'environnement, jamais ${{ … }} collé dans le script du shell
    # (une valeur piégée deviendrait du code).
    # Chaque ${{ … }} doit être la valeur d'une clé YAML (env, url…), jamais une ligne de shell.
    for ligne in DEPLOYER.splitlines():
        if "${{" in ligne:
            assert re.match(r"\s*[A-Za-z_-]+: ", ligne) and not ligne.strip().startswith("run:"), ligne


def test_la_cle_privee_est_effacee_du_runner_meme_en_cas_d_echec():
    assert re.search(r"if: always\(\)\n\s+run: rm -f ~/.ssh/deploiement", DEPLOYER)


def test_actionlint_verifie_les_workflows_en_ci():
    assert "rhysd/actionlint" in bloc_job(TESTS, "deploiement")
