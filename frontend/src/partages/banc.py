"""Le banc d'essai de l'atelier Python : il lance le programme de l'élève et le compare à ce qui est attendu.

Partagé, comme les autres fichiers de ce dossier (la plateforme est la référence, le moteur en garde une copie) :
- dans le navigateur, il tourne dans le cadre isolé (public/python/cadre.html) ;
- dans un dépôt de parcours, il vérifie les corrigés avec exactement le même code que l'élève.

Bibliothèque standard seulement. Rien ici ne protège l'ordinateur de l'élève : c'est le rôle du cadre isolé.
"""
import ast
import contextlib
import io
import json
import re
import traceback

FICHIER = "<ton programme>"
ECRAN_MAX = 20_000   # au-delà, l'affichage n'est plus gardé (print dans une boucle sans fin)
STRUCTURES = {
    "for": ast.For, "while": ast.While, "if": ast.If, "def": ast.FunctionDef, "return": ast.Return, "try": ast.Try,
    "with": ast.With, "class": ast.ClassDef, "import": (ast.Import, ast.ImportFrom),
}


def expliquer(e):
    """Une erreur Python, en données : son type, sa ligne dans le programme de l'élève, son message."""
    if isinstance(e, SyntaxError):
        return {"type": type(e).__name__, "ligne": e.lineno, "message": str(e.msg)[:200]}
    lignes = [f.lineno for f in traceback.extract_tb(e.__traceback__) if f.filename == FICHIER]
    return {"type": type(e).__name__, "ligne": lignes[-1] if lignes else None, "message": str(e)[:200]}


class Ecran(io.TextIOBase):
    """Ce que print affiche, gardé deux fois : seul, et avec les questions et les valeurs tapées au clavier."""

    def __init__(self):
        self.affiche, self.tout, self.taille, self.coupe = [], [], 0, False

    def noter(self, texte, affiche):
        if self.taille > ECRAN_MAX:
            self.coupe = True
            return
        self.taille += len(texte)
        self.tout.append(texte[:ECRAN_MAX])
        if affiche:
            self.affiche.append(texte[:ECRAN_MAX])

    def write(self, texte):
        self.noter(texte, True)
        return len(texte)


def lancer(code, entrees):
    """Exécute le programme dans un espace neuf. Renvoie (ce qui s'est passé, l'espace des noms)."""
    ecran, reste = Ecran(), [str(v) for v in entrees]

    def saisie(invite=""):
        if not reste:
            ecran.noter(str(invite) + "\n", False)
            raise EOFError("EOF when reading a line")
        valeur = reste.pop(0)
        ecran.noter(str(invite) + valeur + "\n", False)
        return valeur

    noms, erreur = {"__name__": "__main__", "input": saisie}, None
    try:
        with contextlib.redirect_stdout(ecran):
            exec(compile(code, FICHIER, "exec"), noms)
    except SystemExit as e:
        if e.code not in (None, 0):   # exit() termine le programme normalement
            erreur = expliquer(e)
    except BaseException as e:
        erreur = expliquer(e)
    return {"erreur": erreur, "affiche": "".join(ecran.affiche), "tout": "".join(ecran.tout), "reste": len(reste),
            "coupe": ecran.coupe}, noms


def jouer(code, entrees):
    """« Exécuter » : le programme avec les valeurs choisies par l'élève."""
    r, _ = lancer(code, entrees)
    coupe = r["coupe"] or len(r["tout"]) > 4000
    return {"erreur": r["erreur"], "ecran": r["tout"][:4000], "reste": r["reste"], "coupe": coupe}


def nombres(texte):
    return [float(n.replace(",", ".")) for n in re.findall(r"(?<![\w.])-?\d+(?:[.,]\d+)?", texte)]


def lignes(texte):
    return [ligne.rstrip() for ligne in texte.rstrip().split("\n")]


def controler_code(code, exige=(), interdit=()):
    """Les consignes sur le code lui-même. Renvoie une phrase, ou None si tout va bien."""
    try:
        noeuds = list(ast.walk(ast.parse(code)))
    except (SyntaxError, ValueError):
        return None   # l'erreur d'écriture est déjà dite par les essais
    presentes = {mot for mot, classe in STRUCTURES.items() if any(isinstance(n, classe) for n in noeuds)}
    for mot in exige:
        if mot not in presentes:
            return "Le but est de t'entraîner sur « %s » : ton programme n'en contient pas encore." % mot
    noms = {n.id for n in noeuds if isinstance(n, ast.Name)} | {n.attr for n in noeuds if isinstance(n, ast.Attribute)}
    for mot in interdit:
        if mot in noms or mot in presentes:
            return "N'utilise pas « %s » ici : le but est de l'écrire toi-même." % mot
    return None


def _egal(a, b):
    nombre = (int, float)
    if isinstance(a, nombre) and isinstance(b, nombre) and not isinstance(a, bool) and not isinstance(b, bool):
        return abs(a - b) <= 1e-9 * max(1, abs(a), abs(b))
    return a == b


def _essayer_programme(code, c):
    r, _ = lancer(code, c.get("entrees", ()))
    ok = r["erreur"] is None and r["reste"] == 0
    if "nombres" in c:
        vus = nombres(r["affiche"])
        ok = ok and len(vus) == len(c["nombres"]) and all(abs(a - b) < 1e-6 for a, b in zip(vus, c["nombres"]))
    if "contient" in c:
        ok = ok and c["contient"].lower() in r["affiche"].lower()
    if "affiche" in c:
        ok = ok and lignes(r["affiche"]) == lignes(c["affiche"])
    return {"ok": ok, "obtenu": r["affiche"][:300], "erreur": r["erreur"], "reste": r["reste"]}


def _essayer_appel(code, c, entrees):
    r, noms = lancer(code, entrees)
    if r["erreur"]:
        return {"ok": False, "obtenu": "", "erreur": r["erreur"], "reste": 0}
    try:
        with contextlib.redirect_stdout(Ecran()):
            valeur = eval(c["appel"], noms)
            texte = repr(valeur)[:300]
            if "leve" in c:
                return {"ok": False, "obtenu": texte + " (aucune erreur levée)", "erreur": None, "reste": 0}
            if "verif" in c:
                ok = bool(eval(c["verif"], dict(noms, r=valeur)))
            else:
                ok = bool(_egal(valeur, eval(c["vaut"], {})))
    except BaseException as e:
        if c.get("leve") == type(e).__name__:
            return {"ok": True, "obtenu": c["leve"], "erreur": None, "reste": 0}
        return {"ok": False, "obtenu": "", "erreur": expliquer(e), "reste": 0}
    return {"ok": ok, "obtenu": texte, "erreur": None, "reste": 0}


def rapport(code, cas, exige=(), interdit=(), entrees=()):
    """« Tester » : tous les essais, chacun dans un espace neuf, et la consigne non respectée s'il y en a une."""
    resultats = []
    for c in cas:
        r = _essayer_appel(code, c, entrees) if "appel" in c else _essayer_programme(code, c)
        resultats.append(dict(r, nom=c["nom"], attendu=c["attendu"]))
    consigne = controler_code(code, exige, interdit)
    return {"consigne": consigne, "cas": resultats, "reussi": consigne is None and all(r["ok"] for r in resultats)}


def repondre(demande):
    """L'entrée du navigateur : une demande et une réponse en JSON, jamais de code fabriqué par collage de textes."""
    d = json.loads(demande)
    fonction = {"jouer": jouer, "rapport": rapport}[d["fonction"]]
    return json.dumps(fonction(*d["args"]), ensure_ascii=False)
