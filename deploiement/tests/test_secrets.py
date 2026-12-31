"""Aucun secret dans le dépôt : ni fichier .env, ni fichier de réponses passé au serveur (neon.txt, b2.txt,
sentry.txt…), ni clé privée. Les secrets vivent dans le .env du serveur (600) et dans les secrets GitHub."""
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RACINE = Path(__file__).resolve().parents[2]
pytestmark = pytest.mark.skipif(not shutil.which("git") or not (RACINE / ".git").exists(), reason="git nécessaire")

FICHIERS_INTERDITS = re.compile(r"(^|/)(\.env(\.[^/]*)?|[^/]*(neon|b2|sentry|secret|cle-privee)[^/]*\.txt(\.txt)?|"
                                r"[^/]*\.(pem|key|age))$", re.I)
CONTENUS_INTERDITS = [
    re.compile(r"AGE-SECRET-KEY-1[0-9A-Z]{58}"),                   # clé privée age (sauvegardes)
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),             # clé SSH ou TLS
    re.compile(r"https://[0-9a-f]{32}@o\d+\.ingest(\.[a-z]+)?\.sentry\.io/\d+"),  # vraie DSN Sentry
    re.compile(r"\bK00[0-9A-Za-z]{27}\b"),                         # applicationKey Backblaze B2
    re.compile(r"\bsk-ant-[a-z0-9]+-[A-Za-z0-9_-]{60,}"),            # clé de l'API Claude
    re.compile(r"\bghp_[A-Za-z0-9]{36}\b"),                        # jeton GitHub
]


def suivis():
    sortie = subprocess.run(["git", "ls-files", "-z"], cwd=RACINE, capture_output=True, check=True).stdout
    return [n for n in sortie.decode().split("\0") if n]


def test_aucun_fichier_de_secrets_suivi():
    autorises = {".env.example"}
    assert [n for n in suivis() if FICHIERS_INTERDITS.search(n) and Path(n).name not in autorises] == []


def test_aucun_secret_dans_les_fichiers_suivis():
    trouves = []
    for nom in suivis():
        chemin = RACINE / nom
        if not chemin.is_file() or chemin.suffix in (".zip", ".png", ".woff2", ".pdf", ".ico"):
            continue
        texte = chemin.read_text(encoding="utf-8", errors="ignore")
        trouves += [f"{nom} : {m.pattern[:30]}…" for m in CONTENUS_INTERDITS if m.search(texte)]
    assert trouves == []


@pytest.mark.parametrize("nom", [".env", "backend/.env", "sentry.txt", "sentry.txt.txt", "b2.txt", "neon.txt"])
def test_gitignore_protege_les_fichiers_de_secrets(nom):
    r = subprocess.run(["git", "check-ignore", "-q", "--no-index", nom], cwd=RACINE)
    assert r.returncode == 0, f"{nom} n'est pas ignoré par .gitignore"
