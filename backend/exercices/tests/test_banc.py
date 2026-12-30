"""Le banc d'essai de l'atelier Python (frontend/src/partages/banc.py), le même fichier que dans le navigateur."""
import html
import importlib.util
import json
import re
from pathlib import Path

import pytest

from contenus.exemple import EXERCICE_FONCTION, EXERCICE_PROGRAMME

FICHIER = Path(__file__).resolve().parents[3] / "frontend" / "src" / "partages" / "banc.py"
spec = importlib.util.spec_from_file_location("banc", FICHIER)
banc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(banc)


def essayer(x, code):
    r = x["reponse"]
    return banc.rapport(code, r["cas"], r.get("exige", ()), r.get("interdit", ()), r.get("entrees", ()))


@pytest.mark.parametrize("x", [EXERCICE_PROGRAMME, EXERCICE_FONCTION])
def test_le_corrige_passe_et_le_depart_non(x):
    corrige = html.unescape(re.search(r"<pre>(.*?)</pre>", x["correction"], re.S).group(1))
    assert essayer(x, corrige)["reussi"] is True
    assert essayer(x, x["reponse"]["depart"])["reussi"] is False


def test_executer_montre_l_ecran_comme_un_terminal():
    r = banc.jouer('n = int(input("n ? "))\nprint(n + 1)\nexit()', ["4", "9"])
    assert r == {"erreur": None, "ecran": "n ? 4\n5\n", "reste": 1, "coupe": False} or r["erreur"]["type"] == "NameError"


@pytest.mark.parametrize("code, type_, ligne", [
    ("x = 1\nprint(y)", "NameError", 2), ("for i in range(3)\n    pass", "SyntaxError", 1), ("x = 1\n  y = 2", "IndentationError", 2),
    ("def f():\n    return 1 / 0\n\nf()", "ZeroDivisionError", 2), ("input()", "EOFError", 1), ("a = 'x\0'", "SyntaxError", None),
])
def test_une_erreur_donne_son_type_et_sa_ligne(code, type_, ligne):
    e = banc.jouer(code, [])["erreur"]
    assert e["type"] == type_ and (ligne is None or e["ligne"] == ligne)


def test_un_affichage_enorme_est_coupe():
    r = banc.jouer("for i in range(100000):\n    print('bonjour')", [])
    assert r["coupe"] is True and len(r["ecran"]) == 4000


@pytest.mark.parametrize("code, cas, ok", [
    ("print('Bonjour')", {"affiche": "Bonjour\n"}, True),
    ("print('Bonjour  ')\nprint()", {"affiche": "Bonjour"}, True),
    ("print('bonjour')", {"affiche": "Bonjour"}, False),
    ("print('Reste', 2.5, 'F')", {"nombres": [2.5]}, True),
    ("print(1)\nprint(2)", {"nombres": [2]}, False),
    ("x = 3", {"appel": "x", "vaut": "3.0"}, True),
    ("x = True", {"appel": "x", "vaut": "2"}, False),
    ("x = [1]", {"appel": "x", "verif": "len(r) == 1"}, True),
    ("x = 0", {"appel": "1 / x", "leve": "ZeroDivisionError"}, True),
    ("x = 1", {"appel": "1 / x", "leve": "ZeroDivisionError"}, False),
])
def test_les_controles(code, cas, ok):
    assert banc.rapport(code, [{"nom": "a", "attendu": "b", **cas}])["reussi"] is ok


def test_les_consignes_sur_le_code():
    assert "« for »" in banc.controler_code("print(3)", ["for"]) and banc.controler_code("for i in 'a':\n    pass", ["for"]) is None
    assert "« sum »" in banc.controler_code("print(sum([1]))", [], ["sum"]) and "« while »" in banc.controler_code("while 0:\n    pass", [], ["while"])


def test_chaque_essai_part_d_un_espace_neuf():
    cas = {"nom": "a", "attendu": "1", "appel": "ajouter()", "vaut": "1"}
    assert banc.rapport("t = []\ndef ajouter():\n    t.append(1)\n    return len(t)", [cas, cas])["reussi"] is True


def test_la_demande_du_navigateur_passe_en_json():
    r = json.loads(banc.repondre(json.dumps({"fonction": "jouer", "args": ["print('é\\'\"')", []]})))
    assert r["ecran"] == "é'\"\n"
