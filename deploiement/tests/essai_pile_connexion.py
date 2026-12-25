"""Lot 41a : essai de la connexion sur la vraie pile (Caddy, gunicorn à trois workers, Redis), lancé par la CI.

    docker compose up -d --build --wait      puis      python deploiement/tests/essai_pile_connexion.py

Les tests de `backend/` simulent Caddy et comptent en mémoire ; ici on vérifie ce qu'ils ne peuvent pas voir :
1. une adresse écrite par le client dans X-Forwarded-For n'arrive pas au journal, et ce n'est pas non plus celle de Caddy ;
2. des essais envoyés en même temps ne passent pas entre les mailles : 5 acceptés, pas un de plus.

Crée un compte d'essai : seulement sur une pile locale (jamais le serveur).
"""
import json
import secrets
import subprocess
import urllib.error
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

BASE = "http://localhost:8080/api/"
FAUSSE = "6.6.6.6"


def poster(chemin, corps, **entetes):
    jeton = secrets.token_hex(16)      # le cookie et l'en-tête CSRF doivent seulement être égaux
    r = urllib.request.Request(BASE + chemin, json.dumps(corps).encode(), {
        "Content-Type": "application/json", "Cookie": f"csrftoken={jeton}", "X-CSRFToken": jeton, **entetes})
    try:
        return urllib.request.urlopen(r, timeout=30).status
    except urllib.error.HTTPError as e:
        return e.code


def compose(*args):
    return subprocess.run(["docker", "compose", *args], check=True, capture_output=True, text=True).stdout.strip()


def adresse_au_journal():
    telephone = f"77{secrets.randbelow(10**7):07d}"
    code = poster("auth/inscription/", {
        "prenom": "Compte", "nom": "Essai", "telephone": telephone, "mot_de_passe": "Cahier-quadrille-2026",
        "est_mineur": False, "accepte_conditions": True}, **{"X-Forwarded-For": FAUSSE})
    assert code == 201, f"inscription : {code}"
    notee = compose("exec", "-T", "db", "psql", "-U", "mathnexus", "-d", "mathnexus", "-tAc",
                    "select host(adresse_ip) from comptes_journalaudit where action = 'inscription' order by id desc limit 1")
    caddy = compose("exec", "-T", "web", "hostname", "-i").split()
    assert notee and notee != FAUSSE, f"l'adresse falsifiée est au journal : {notee}"
    assert notee not in caddy, f"le journal note l'adresse de Caddy : {notee}"
    print(f"Journal : {notee} (Caddy : {caddy[0]}, falsifiée : {FAUSSE})")
    return telephone


def essais_simultanes(telephone):
    with ThreadPoolExecutor(20) as p:
        codes = Counter(p.map(lambda i: poster("auth/connexion/", {"telephone": telephone, "mot_de_passe": f"faux-{i}"},
                                              **{"X-Forwarded-For": f"9.9.9.{i}"}), range(20)))
    assert codes == {400: 5, 429: 15}, f"20 essais en même temps : {dict(codes)}"
    print("20 essais en même temps : 5 acceptés, 15 refusés")


essais_simultanes(adresse_au_journal())
