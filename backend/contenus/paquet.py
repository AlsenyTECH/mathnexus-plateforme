"""Lecture et validation d'un paquet de parcours.

Un paquet est une archive ZIP produite par le moteur de parcours :

    manifeste.json
    etapes/<cle>.html          un fragment HTML par étape (sans <html>, <head>, <body>)
    evaluations/<cle>.json     format 2 : une évaluation en données (questions, bonnes réponses…)

Le contenu est du HTML statique. Les composants interactifs (graphes, scènes 3D, vidéos,
évaluations) sont décrits par des attributs data-* que l'application transforme en
composants. Un paquet ne contient donc jamais de script : un paquet compromis ne doit pas
pouvoir exécuter de code chez les élèves. Voir FORMAT_PAQUET.md.

Format 2 : les évaluations ne sont plus du HTML mais des données. Le fragment ne contient
qu'un emplacement <div data-composant="evaluation" data-cle="…">, et les bonnes réponses
restent sur le serveur jusqu'à la fin de la tentative de l'élève.

Format 4 : les exercices, les graphiques et les constructions de géométrie deviennent eux aussi des
données (exercices/<cle>.json, graphiques/<cle>.json, constructions/<cle>.json), avec les savoir-faire
du parcours. Un graphique décrit ses courbes par des expressions (« sqrt(x^2-4)/(x-3) ») lues par un
petit analyseur : jamais de code exécuté.

Format 5 : un exercice peut demander un programme Python. Le paquet n'apporte que des textes (code de départ, essais) ;
la plateforme ne les exécute pas : ils tournent dans un cadre isolé du navigateur, sans réseau ni accès au compte.
"""
import hashlib
import io
import json
import re
import zipfile
from dataclasses import dataclass, field
from html.parser import HTMLParser

FORMAT_ACTUEL = 5
FORMATS_ACCEPTES = (1, 2, 3, 4, 5)
CLE = re.compile(r"^[a-z0-9][a-z0-9-]{0,59}$")
ACCES = {"public", "inscrit", "premium"}
CYCLES = {"elementaire", "college", "lycee", "prepa", "universite"}

TAILLE_MAX_ARCHIVE = 25 * 1024 * 1024
TAILLE_MAX_DECOMPRESSEE = 40 * 1024 * 1024
TAILLE_MAX_ETAPE = 2 * 1024 * 1024
NOMBRE_MAX_FICHIERS = 1000

# Format 2 : évaluations
TAILLE_MAX_EVALUATION = 512 * 1024
ROLES_EVALUATION = {"entree", "sortie", "evaluation"}
TYPES_QUESTION = {"choix_unique", "choix_multiple"}
QUESTIONS_MAX = 200
CHOIX_MIN, CHOIX_MAX = 2, 12
POINTS_MAX = 100
TEXTE_HTML_MAX = 20_000
CHAMPS_EVALUATION = {"titre", "role", "consigne", "duree_min", "seuil", "questions"}
CHAMPS_QUESTION = {"cle", "type", "enonce", "choix", "bonnes", "points", "explication", "savoir_faire"}

# Format 3 : catalogue (thème, niveau, couverture). La couverture est une tuile de couleur portant un symbole
# en texte (pas d'image : rien à téléverser, rien à servir) ; le symbole est écrit en blanc, d'où le contraste.
COULEUR = re.compile(r"^#[0-9a-fA-F]{6}$")
SYMBOLE_MAX = 24
CHAMPS_COUVERTURE = {"symbole", "couleur"}


def contraste_sur_blanc(couleur: str) -> float:
    """Rapport de contraste WCAG entre le blanc et une couleur #rrggbb."""
    def canal(c):
        c = c / 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (int(couleur[i:i + 2], 16) for i in (1, 3, 5))
    lum = 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b)
    return 1.05 / (lum + 0.05)


def lire_couverture(brut, problemes, ou="parcours.couverture"):
    """{'symbole', 'couleur'} validée, ou None (absente). Ajoute les problèmes trouvés."""
    if brut is None:
        return None
    if not isinstance(brut, dict):
        problemes.append(f"{ou} doit être un objet {{symbole, couleur}}")
        return None
    inconnus = set(brut) - CHAMPS_COUVERTURE
    if inconnus:
        problemes.append(f"{ou} : champ inconnu ({', '.join(sorted(inconnus))})")
    symbole = brut.get("symbole")
    if not isinstance(symbole, str) or not symbole.strip() or len(symbole) > SYMBOLE_MAX or any(c in symbole for c in "<>&"):
        problemes.append(f"{ou}.symbole : texte de 1 à {SYMBOLE_MAX} caractères, sans < > &")
        symbole = None
    couleur = brut.get("couleur")
    if not isinstance(couleur, str) or not COULEUR.match(couleur):
        problemes.append(f"{ou}.couleur : couleur #rrggbb attendue")
        couleur = None
    elif contraste_sur_blanc(couleur) < 4.5:
        problemes.append(f"{ou}.couleur {couleur} trop claire : contraste {contraste_sur_blanc(couleur):.1f}:1 "
                         "avec le symbole blanc (4,5:1 au moins)")
        couleur = None
    return {"symbole": symbole.strip(), "couleur": couleur.lower()} if symbole and couleur else None

BALISES_INTERDITES = {
    "script", "iframe", "frame", "frameset", "object", "embed", "applet", "form", "input",
    "button", "textarea", "select", "base", "meta", "link", "style", "html", "head", "body",
}
ATTRIBUTS_URL = {"href", "src", "poster", "action", "formaction", "xlink:href", "background", "cite", "data"}


class PaquetInvalide(Exception):
    def __init__(self, problemes):
        self.problemes = list(problemes)
        super().__init__("; ".join(self.problemes))


@dataclass
class QuestionLue:
    cle: str
    type: str
    enonce: str
    choix: list
    bonnes: list          # indices (à partir de 0) des bonnes réponses, triés
    points: float
    explication: str
    savoir_faire: str = ""


@dataclass
class ExerciceLu:
    cle: str
    titre: str
    enonce: str
    niveau: int
    savoir_faire: str
    source: str
    figure: str           # clé d'un graphique ou d'une construction de la même étape, ou ""
    indices: list
    correction: str
    reponse: dict         # {"type": "choix" | "nombre" | "redaction" | "construction" | "programme", …} validée


@dataclass
class FigureLue:
    cle: str
    genre: str            # "graphique" ou "construction"
    donnees: dict


@dataclass
class EvaluationLue:
    cle: str
    titre: str
    role: str
    consigne: str
    duree_min: int | None
    seuil: float | None   # points à atteindre pour réussir ; None : pas de seuil
    questions: list = field(default_factory=list)

    @property
    def total(self):
        return sum(q.points for q in self.questions)


@dataclass
class EtapeLue:
    cle: str
    titre: str
    acces: str
    duree_min: int | None
    html: str
    evaluations: list = field(default_factory=list)
    exercices: list = field(default_factory=list)
    figures: list = field(default_factory=list)
    savoir_faire: list = field(default_factory=list)
    rattrapage_de: str = ""


@dataclass
class PartieLue:
    cle: str
    titre: str
    etapes: list = field(default_factory=list)


@dataclass
class PaquetLu:
    empreinte: str
    format: int
    manifeste: dict
    slug: str
    titre: str
    matiere: str
    cycle: str
    description: str
    parties: list
    theme: str = ""
    niveau: str = ""
    couverture: dict | None = None
    savoir_faire: list = field(default_factory=list)   # [{"cle", "titre"}], dans l'ordre du manifeste


class _Inspecteur(HTMLParser):
    """Relève ce qui pourrait exécuter du code dans un fragment HTML."""

    def __init__(self, fichier):
        super().__init__(convert_charrefs=True)
        self.fichier = fichier
        self.problemes = []
        self.evaluations = []   # data-cle des emplacements <… data-composant="evaluation">
        self.emplacements = {"exercice": [], "graphique": [], "construction": []}   # format 4

    def _noter(self, message):
        ligne, _ = self.getpos()
        self.problemes.append(f"{self.fichier}, ligne {ligne} : {message}")

    def handle_starttag(self, balise, attributs):
        if balise in BALISES_INTERDITES:
            self._noter(f"balise <{balise}> interdite")
        for nom, valeur in attributs:
            nom = (nom or "").lower()
            valeur = (valeur or "").strip()
            if nom.startswith("on"):
                self._noter(f"attribut {nom} interdit (gestionnaire d'événement)")
            elif nom == "srcdoc":
                self._noter("attribut srcdoc interdit")
            elif nom in ATTRIBUTS_URL:
                compact = re.sub(r"[\s\x00-\x1f]", "", valeur).lower()
                if compact.startswith(("javascript:", "vbscript:")):
                    self._noter(f"URL {compact.split(':')[0]}: interdite dans {nom}")
                elif compact.startswith("data:") and not compact.startswith("data:image/"):
                    self._noter(f"URL data: interdite dans {nom} (seules les images sont permises)")
            elif nom == "style" and re.search(r"expression\s*\(|url\s*\(\s*['\"]?\s*javascript:", valeur, re.I):
                self._noter("style dangereux")
        attrs = {(n or "").lower(): (v or "") for n, v in attributs}
        if attrs.get("data-composant") == "evaluation":
            self.evaluations.append(attrs.get("data-cle", ""))
        elif attrs.get("data-composant") in self.emplacements:
            self.emplacements[attrs["data-composant"]].append(attrs.get("data-cle", ""))

    handle_startendtag = handle_starttag


def _inspecter(html, fichier):
    inspecteur = _Inspecteur(fichier)
    inspecteur.feed(html)
    inspecteur.close()
    return inspecteur


def inspecter_html(html, fichier="fragment"):
    return _inspecter(html, fichier).problemes


def emplacements_evaluation(html):
    """Les data-cle des emplacements d'évaluation d'un fragment, dans l'ordre."""
    return _inspecter(html, "fragment").evaluations


def _html(valeur, nom, problemes, obligatoire=True):
    """Un morceau de HTML d'une évaluation (énoncé, choix, explication) : même contrôle qu'un fragment."""
    if valeur is None or (isinstance(valeur, str) and not valeur.strip()):
        if obligatoire:
            problemes.append(f"{nom} manquant")
        return ""
    if not isinstance(valeur, str):
        problemes.append(f"{nom} doit être un texte (HTML)")
        return ""
    if len(valeur) > TEXTE_HTML_MAX:
        problemes.append(f"{nom} trop long ({len(valeur)} caractères, {TEXTE_HTML_MAX} au plus)")
    problemes.extend(inspecter_html(valeur, nom))
    return valeur.strip()


def _nombre(valeur):
    return isinstance(valeur, (int, float)) and not isinstance(valeur, bool)


def _quart(valeur):
    """Les points vont par quarts (0,25), comme les barèmes des évaluations."""
    return abs(valeur * 4 - round(valeur * 4)) < 1e-9


def _lire_question(qb, ou, problemes):
    if not isinstance(qb, dict):
        problemes.append(f"{ou} : doit être un objet")
        return None
    for inconnu in sorted(set(qb) - CHAMPS_QUESTION):
        problemes.append(f"{ou} : champ « {inconnu} » inconnu")
    cle = _texte(qb.get("cle"), f"{ou} : cle", problemes, 60)
    if cle and not CLE.match(cle):
        problemes.append(f"{ou} : cle « {cle} » invalide")
    ou = f"{ou} ({cle})" if cle else ou
    type_ = qb.get("type", "choix_unique")
    if type_ not in TYPES_QUESTION:
        problemes.append(f"{ou} : type « {type_} » invalide ({', '.join(sorted(TYPES_QUESTION))})")
    enonce = _html(qb.get("enonce"), f"{ou} : enonce", problemes)

    choix_bruts = qb.get("choix")
    choix = []
    if not isinstance(choix_bruts, list) or not CHOIX_MIN <= len(choix_bruts) <= CHOIX_MAX:
        problemes.append(f"{ou} : choix doit être une liste de {CHOIX_MIN} à {CHOIX_MAX} textes")
    else:
        choix = [_html(c, f"{ou} : choix {k + 1}", problemes) for k, c in enumerate(choix_bruts)]

    bonnes = qb.get("bonnes")
    if not isinstance(bonnes, list) or not bonnes or not all(isinstance(b, int) and not isinstance(b, bool) for b in bonnes):
        problemes.append(f"{ou} : bonnes doit être une liste non vide d'indices (à partir de 0)")
        bonnes = []
    else:
        if len(set(bonnes)) != len(bonnes):
            problemes.append(f"{ou} : bonnes contient un indice en double")
        if choix and any(not 0 <= b < len(choix) for b in bonnes):
            problemes.append(f"{ou} : bonnes désigne un choix qui n'existe pas ({len(choix)} choix, indices 0 à {len(choix) - 1})")
        if type_ == "choix_unique" and len(bonnes) != 1:
            problemes.append(f"{ou} : une question à choix unique a exactement une bonne réponse")
        if choix and type_ == "choix_multiple" and len(set(bonnes)) == len(choix):
            problemes.append(f"{ou} : tous les choix sont bons, la question ne mesure rien")
        bonnes = sorted(set(bonnes))

    points = qb.get("points", 1)
    if not _nombre(points) or not 0 < points <= POINTS_MAX or not _quart(points):
        problemes.append(f"{ou} : points doit être un nombre de 0,25 à {POINTS_MAX}, par quarts de point")
        points = 1
    explication = _html(qb.get("explication"), f"{ou} : explication", problemes, obligatoire=False)
    savoir = _texte(qb.get("savoir_faire"), f"{ou} : savoir_faire", problemes, 60, obligatoire=False)
    return QuestionLue(cle, type_, enonce, choix, bonnes, float(points), explication, savoir)


def _lire_evaluation(cle, brut, fichier, problemes):
    """Valide le contenu JSON d'une évaluation. Ajoute les problèmes trouvés à `problemes`."""
    if not isinstance(brut, dict):
        problemes.append(f"{fichier} : doit être un objet JSON")
        return None
    for inconnu in sorted(set(brut) - CHAMPS_EVALUATION):
        problemes.append(f"{fichier} : champ « {inconnu} » inconnu")
    titre = _texte(brut.get("titre"), f"{fichier} : titre", problemes)
    role = brut.get("role", "evaluation")
    if role not in ROLES_EVALUATION:
        problemes.append(f"{fichier} : role « {role} » invalide ({', '.join(sorted(ROLES_EVALUATION))})")
    consigne = _html(brut.get("consigne"), f"{fichier} : consigne", problemes, obligatoire=False)
    duree = brut.get("duree_min")
    if duree is not None and (not isinstance(duree, int) or isinstance(duree, bool) or not 0 < duree <= 600):
        problemes.append(f"{fichier} : duree_min doit être un entier entre 1 et 600")
        duree = None

    questions_brutes = brut.get("questions")
    if not isinstance(questions_brutes, list) or not questions_brutes:
        problemes.append(f"{fichier} : questions doit être une liste non vide")
        questions_brutes = []
    elif len(questions_brutes) > QUESTIONS_MAX:
        problemes.append(f"{fichier} : trop de questions ({len(questions_brutes)}, {QUESTIONS_MAX} au plus)")
    questions, cles = [], set()
    for k, qb in enumerate(questions_brutes, 1):
        q = _lire_question(qb, f"{fichier}, question {k}", problemes)
        if q is None:
            continue
        if q.cle and q.cle in cles:
            problemes.append(f"{fichier}, question {k} : cle « {q.cle} » en double dans l'évaluation")
        cles.add(q.cle)
        questions.append(q)

    evaluation = EvaluationLue(cle, titre, role, consigne, duree, None, questions)
    seuil = brut.get("seuil")
    if seuil is not None:
        if not _nombre(seuil) or not 0 < seuil <= evaluation.total or not _quart(seuil):
            problemes.append(f"{fichier} : seuil doit être un nombre de points entre 0,25 et le total ({evaluation.total:g})")
        else:
            evaluation.seuil = float(seuil)
    return evaluation


def _texte(valeur, nom, problemes, maximum=200, obligatoire=True):
    if valeur is None or (isinstance(valeur, str) and not valeur.strip()):
        if obligatoire:
            problemes.append(f"{nom} manquant")
        return ""
    if not isinstance(valeur, str):
        problemes.append(f"{nom} doit être un texte")
        return ""
    if len(valeur) > maximum:
        problemes.append(f"{nom} trop long ({len(valeur)} caractères, {maximum} au plus)")
    return valeur.strip()


def _lire_evaluations_etape(eb, etape, ou, format_, archive, noms, cles_evaluations, problemes):
    """Format 2 : lit les évaluations déclarées par une étape et les relie à ses emplacements."""
    declarees = eb.get("evaluations")
    emplacements = emplacements_evaluation(etape.html) if etape.html else []
    if format_ < 2:
        if declarees is not None:
            problemes.append(f"{ou} : evaluations n'existe qu'à partir du format 2")
        return
    if declarees is None:
        declarees = []
    if not isinstance(declarees, list):
        problemes.append(f"{ou} : evaluations doit être une liste")
        declarees = []
    for k, db in enumerate(declarees, 1):
        ou_ev = f"{ou}, évaluation {k}"
        if not isinstance(db, dict):
            problemes.append(f"{ou_ev} : doit être un objet {{cle, fichier}}")
            continue
        cle = _texte(db.get("cle"), f"{ou_ev} : cle", problemes, 60)
        if cle and not CLE.match(cle):
            problemes.append(f"{ou_ev} : cle « {cle} » invalide")
        if cle in cles_evaluations:
            problemes.append(f"{ou_ev} : cle « {cle} » en double dans le parcours")
        cles_evaluations.add(cle)
        fichier = db.get("fichier") or ""
        if not isinstance(fichier, str) or not fichier.startswith("evaluations/") or not fichier.endswith(".json") \
                or ".." in fichier or "\\" in fichier:
            problemes.append(f"{ou_ev} : fichier « {fichier} » invalide (attendu evaluations/<nom>.json)")
            continue
        if fichier not in noms:
            problemes.append(f"{ou_ev} : fichier « {fichier} » absent de l'archive")
            continue
        if noms[fichier].file_size > TAILLE_MAX_EVALUATION:
            problemes.append(f"{ou_ev} : fichier « {fichier} » trop lourd (512 Ko au plus)")
            continue
        try:
            brut = json.loads(archive.read(fichier).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as e:
            problemes.append(f"{fichier} : JSON illisible : {e}")
            continue
        evaluation = _lire_evaluation(cle, brut, fichier, problemes)
        if evaluation is not None:
            etape.evaluations.append(evaluation)
        if cle and emplacements.count(cle) != 1:
            problemes.append(f"{ou_ev} : le fragment doit contenir exactement un emplacement "
                             f'<div data-composant="evaluation" data-cle="{cle}"> '
                             f"(trouvé : {emplacements.count(cle)})")
    connues = {e.cle for e in etape.evaluations} | {d.get("cle") for d in declarees if isinstance(d, dict)}
    for cle in emplacements:
        if cle not in connues:
            problemes.append(f"{ou} : emplacement d'évaluation « {cle} » sans évaluation déclarée dans l'étape")


# --- Format 4 : expressions, graphiques, constructions, exercices, savoir-faire ------------------------------------

FONCTIONS = {"sqrt", "ln", "exp", "sin", "cos", "tan", "abs"}
CONSTANTES = {"pi", "e"}
EXPRESSION_MAX = 200
_JETON = re.compile(r"\s*(?:(\d+(?:\.\d+)?)|([a-z][a-z0-9_]*)|([-+*/^()]))")


class ExpressionInvalide(ValueError):
    pass


def analyser_expression(texte, variables=()):
    """Lit une expression (« (x^2-1)/(x-3) », « a*sin(x) ») et renvoie son arbre, ou lève ExpressionInvalide.

    Grammaire : + - * / ^, parenthèses, nombres à point décimal, les fonctions de FONCTIONS, pi, e, et les
    variables permises. Pas de multiplication implicite (« 2*x », pas « 2x »). L'arbre est fait de tuples :
    ("n", 2.0), ("v", "x"), ("f", "sqrt", arbre), ("-", arbre), ("+", a, b)… Le navigateur a le même
    analyseur (frontend/src/lecteur/expression.ts) : aucune expression n'est jamais exécutée comme du code.
    """
    if not isinstance(texte, str) or not texte.strip():
        raise ExpressionInvalide("expression vide")
    if len(texte) > EXPRESSION_MAX:
        raise ExpressionInvalide(f"expression trop longue ({EXPRESSION_MAX} caractères au plus)")
    jetons, i = [], 0
    while i < len(texte):
        if texte[i:].strip() == "":
            break
        m = _JETON.match(texte, i)
        if not m:
            raise ExpressionInvalide(f"caractère inattendu « {texte[i:].strip()[:1]} »")
        jetons.append(("n", float(m.group(1))) if m.group(1) else ("i", m.group(2)) if m.group(2) else ("o", m.group(3)))
        i = m.end()
    permises = set(variables)
    pos = 0

    def voir():
        return jetons[pos] if pos < len(jetons) else (None, None)

    def avancer():
        nonlocal pos
        pos += 1
        return jetons[pos - 1]

    def somme(prof):
        if prof > 40:
            raise ExpressionInvalide("expression trop imbriquée")
        gauche = produit(prof)
        while voir() in (("o", "+"), ("o", "-")):
            op = avancer()[1]
            gauche = (op, gauche, produit(prof))
        return gauche

    def produit(prof):
        gauche = signe(prof)
        while voir() in (("o", "*"), ("o", "/")):
            op = avancer()[1]
            gauche = (op, gauche, signe(prof))
        return gauche

    def signe(prof):
        if voir() == ("o", "-"):
            avancer()
            return ("-", signe(prof + 1))
        if voir() == ("o", "+"):
            avancer()
            return signe(prof + 1)
        base = atome(prof)
        if voir() == ("o", "^"):
            avancer()
            return ("^", base, signe(prof + 1))
        return base

    def atome(prof):
        sorte, valeur = voir()
        if sorte == "n":
            avancer()
            return ("n", valeur)
        if sorte == "i":
            avancer()
            if valeur in FONCTIONS:
                if voir() != ("o", "("):
                    raise ExpressionInvalide(f"« {valeur} » doit être suivi d'une parenthèse")
                avancer()
                dedans = somme(prof + 1)
                if voir() != ("o", ")"):
                    raise ExpressionInvalide("parenthèse non fermée")
                avancer()
                return ("f", valeur, dedans)
            if valeur in CONSTANTES and valeur not in permises:
                return ("c", valeur)
            if valeur in permises:
                return ("v", valeur)
            raise ExpressionInvalide(f"nom inconnu « {valeur} »")
        if (sorte, valeur) == ("o", "("):
            avancer()
            dedans = somme(prof + 1)
            if voir() != ("o", ")"):
                raise ExpressionInvalide("parenthèse non fermée")
            avancer()
            return dedans
        raise ExpressionInvalide("expression incomplète" if sorte is None else f"« {valeur} » inattendu")

    arbre = somme(0)
    if pos != len(jetons):
        raise ExpressionInvalide(f"« {jetons[pos][1]} » inattendu")
    return arbre


def _expr(valeur, nom, problemes, variables=()):
    """Une expression du paquet : texte analysable, ou nombre (accepté tel quel). Renvoie le texte normalisé."""
    if _nombre(valeur):
        return repr(float(valeur)) if valeur >= 0 else f"0-{abs(float(valeur))!r}"
    try:
        analyser_expression(valeur, variables)
    except ExpressionInvalide as e:
        problemes.append(f"{nom} : {e}")
        return ""
    return valeur.strip()


COULEURS_TRACE = {"encre", "bleu", "rouge", "vert", "orange", "violet"}
NOM_CURSEUR = re.compile(r"^[a-df-wyz]$")     # une lettre, sauf x (la variable) et e (la constante)
NOM_POINT = re.compile(r"^[A-Z]'{0,2}$")
OUTILS_CONSTRUCTION = {"point", "segment", "droite", "cercle", "perpendiculaire", "parallele", "milieu", "angle"}
TAILLE_MAX_DONNEES = 64 * 1024


def _fenetre(brut, ou, problemes):
    if not isinstance(brut, list) or len(brut) != 4 or not all(_nombre(v) for v in brut) \
            or not (brut[0] < brut[1] and brut[2] < brut[3]) or any(abs(v) > 1e6 for v in brut):
        problemes.append(f"{ou} : fenetre doit être [xmin, xmax, ymin, ymax] avec xmin < xmax et ymin < ymax")
        return [-5.0, 5.0, -5.0, 5.0]
    return [float(v) for v in brut]


def _inconnus(brut, permis, ou, problemes):
    for inconnu in sorted(set(brut) - permis):
        problemes.append(f"{ou} : champ « {inconnu} » inconnu")


def _liste(brut, ou, problemes, maximum, minimum=0):
    if brut is None and minimum == 0:
        return []
    if not isinstance(brut, list) or not minimum <= len(brut) <= maximum or not all(isinstance(b, dict) for b in brut):
        problemes.append(f"{ou} : liste de {minimum} à {maximum} objets attendue")
        return []
    return brut


def _trait(brut, sortie, ou, problemes):
    """Couleur, pointillé et étiquette d'un tracé."""
    couleur = brut.get("couleur", "encre")
    if couleur not in COULEURS_TRACE:
        problemes.append(f"{ou} : couleur « {couleur} » inconnue ({', '.join(sorted(COULEURS_TRACE))})")
        couleur = "encre"
    sortie["couleur"] = couleur
    if brut.get("pointille") is not None:
        if not isinstance(brut["pointille"], bool):
            problemes.append(f"{ou} : pointille doit être true ou false")
        sortie["pointille"] = bool(brut["pointille"])
    etiquette = _texte(brut.get("etiquette"), f"{ou} : etiquette", problemes, 60, obligatoire=False)
    if any(c in etiquette for c in "<>&"):
        problemes.append(f"{ou} : etiquette sans < > &")
    elif etiquette:
        sortie["etiquette"] = etiquette
    return sortie


def lire_graphique(brut, ou, problemes):
    """Valide un graphique (format 4) et renvoie ses données normalisées."""
    if not isinstance(brut, dict):
        problemes.append(f"{ou} : doit être un objet JSON")
        return {}
    _inconnus(brut, {"titre", "fenetre", "curseurs", "courbes", "droites", "points", "zones", "lectures", "tangente"}, ou, problemes)
    g = {"titre": _texte(brut.get("titre"), f"{ou} : titre", problemes, 120, obligatoire=False),
         "fenetre": _fenetre(brut.get("fenetre"), ou, problemes), "curseurs": [], "courbes": [], "droites": [],
         "points": [], "zones": [], "lectures": []}
    noms = []
    for k, c in enumerate(_liste(brut.get("curseurs"), f"{ou} : curseurs", problemes, 4), 1):
        ou_c = f"{ou}, curseur {k}"
        _inconnus(c, {"nom", "min", "max", "pas", "init", "etiquette"}, ou_c, problemes)
        nom = c.get("nom")
        if not isinstance(nom, str) or not NOM_CURSEUR.match(nom) or nom in noms:
            problemes.append(f"{ou_c} : nom doit être une lettre minuscule unique (ni x ni e)")
            continue
        mini, maxi, pas, init = c.get("min"), c.get("max"), c.get("pas", 0.1), c.get("init")
        init = mini if init is None else init
        if not all(_nombre(v) for v in (mini, maxi, pas, init)) or not mini < maxi or not 0 < pas <= maxi - mini \
                or not mini <= init <= maxi:
            problemes.append(f"{ou_c} : min < max, 0 < pas ≤ max − min et min ≤ init ≤ max attendus")
            continue
        noms.append(nom)
        curseur = {"nom": nom, "min": float(mini), "max": float(maxi), "pas": float(pas), "init": float(init)}
        etiquette = _texte(c.get("etiquette"), f"{ou_c} : etiquette", problemes, 60, obligatoire=False)
        if etiquette and not any(ch in etiquette for ch in "<>&"):
            curseur["etiquette"] = etiquette
        g["curseurs"].append(curseur)
    avec_x = ["x", *noms]
    for k, c in enumerate(_liste(brut.get("courbes"), f"{ou} : courbes", problemes, 6), 1):
        ou_c = f"{ou}, courbe {k}"
        _inconnus(c, {"expr", "de", "a", "couleur", "pointille", "etiquette"}, ou_c, problemes)
        courbe = _trait(c, {"expr": _expr(c.get("expr"), f"{ou_c} : expr", problemes, avec_x)}, ou_c, problemes)
        for borne in ("de", "a"):
            if c.get(borne) is not None:
                courbe[borne] = _expr(c[borne], f"{ou_c} : {borne}", problemes, noms)
        g["courbes"].append(courbe)
    for k, d in enumerate(_liste(brut.get("droites"), f"{ou} : droites", problemes, 8), 1):
        ou_d = f"{ou}, droite {k}"
        _inconnus(d, {"x", "y", "a", "b", "couleur", "pointille", "etiquette"}, ou_d, problemes)
        formes = [("x" in d), ("y" in d), ("a" in d and "b" in d)]
        if sum(formes) != 1 or ("a" in d) != ("b" in d):
            problemes.append(f"{ou_d} : donner soit x (verticale), soit y (horizontale), soit a et b (y = a·x + b)")
            continue
        droite = _trait(d, {}, ou_d, problemes)
        for champ in ("x", "y", "a", "b"):
            if champ in d:
                droite[champ] = _expr(d[champ], f"{ou_d} : {champ}", problemes, noms)
        g["droites"].append(droite)
    for k, pt in enumerate(_liste(brut.get("points"), f"{ou} : points", problemes, 12), 1):
        ou_p = f"{ou}, point {k}"
        _inconnus(pt, {"x", "y", "couleur", "etiquette", "pointille"}, ou_p, problemes)
        g["points"].append(_trait(pt, {"x": _expr(pt.get("x"), f"{ou_p} : x", problemes, noms),
                                       "y": _expr(pt.get("y"), f"{ou_p} : y", problemes, noms)}, ou_p, problemes))
    for k, z in enumerate(_liste(brut.get("zones"), f"{ou} : zones", problemes, 8), 1):
        ou_z = f"{ou}, zone {k}"
        _inconnus(z, {"de", "a", "sorte"}, ou_z, problemes)
        if not _nombre(z.get("de")) or not _nombre(z.get("a")) or not z["de"] < z["a"] or z.get("sorte") not in ("permis", "interdit"):
            problemes.append(f"{ou_z} : de < a et sorte « permis » ou « interdit » attendus")
            continue
        g["zones"].append({"de": float(z["de"]), "a": float(z["a"]), "sorte": z["sorte"]})
    for k, lec in enumerate(_liste(brut.get("lectures"), f"{ou} : lectures", problemes, 6), 1):
        ou_l = f"{ou}, lecture {k}"
        _inconnus(lec, {"etiquette", "expr"}, ou_l, problemes)
        etiquette = _texte(lec.get("etiquette"), f"{ou_l} : etiquette", problemes, 60)
        if any(ch in etiquette for ch in "<>&"):
            problemes.append(f"{ou_l} : etiquette sans < > &")
        g["lectures"].append({"etiquette": etiquette, "expr": _expr(lec.get("expr"), f"{ou_l} : expr", problemes, noms)})
    tangente = brut.get("tangente")
    if tangente is not None:
        if not isinstance(tangente, dict) or isinstance(tangente.get("courbe"), bool) or not isinstance(tangente.get("courbe"), int) \
                or not 1 <= tangente["courbe"] <= len(g["courbes"]):
            problemes.append(f"{ou} : tangente doit être {{courbe: numéro de la courbe (à partir de 1), en: expression}}")
        else:
            g["tangente"] = {"courbe": tangente["courbe"], "en": _expr(tangente.get("en"), f"{ou} : tangente.en", problemes, noms)}
    if not g["courbes"] and not g["points"] and not g["droites"]:
        problemes.append(f"{ou} : rien à dessiner (ni courbe, ni droite, ni point)")
    return g


def lire_construction(brut, ou, problemes):
    """Valide une construction de géométrie (format 4) : ce qui est donné, les outils, ce qui est attendu."""
    if not isinstance(brut, dict):
        problemes.append(f"{ou} : doit être un objet JSON")
        return {}
    _inconnus(brut, {"titre", "consigne", "fenetre", "grille", "donnes", "outils", "attendus", "tolerance"}, ou, problemes)
    c = {"titre": _texte(brut.get("titre"), f"{ou} : titre", problemes, 120, obligatoire=False),
         "consigne": _html(brut.get("consigne"), f"{ou} : consigne", problemes),
         "fenetre": _fenetre(brut.get("fenetre"), ou, problemes), "grille": brut.get("grille", True) is True,
         "donnes": [], "attendus": []}
    tolerance = brut.get("tolerance", 0.15)
    if not _nombre(tolerance) or not 0 < tolerance <= 1:
        problemes.append(f"{ou} : tolerance doit être un nombre entre 0 et 1 (en unités du dessin)")
        tolerance = 0.15
    c["tolerance"] = float(tolerance)
    outils = brut.get("outils", sorted(OUTILS_CONSTRUCTION))
    if not isinstance(outils, list) or not outils or set(outils) - OUTILS_CONSTRUCTION or len(set(outils)) != len(outils):
        problemes.append(f"{ou} : outils doit être une liste sans doublon parmi {', '.join(sorted(OUTILS_CONSTRUCTION))}")
        outils = sorted(OUTILS_CONSTRUCTION)
    c["outils"] = list(outils)
    points = set()

    def nom(valeur, ou_n):
        if valeur not in points:
            problemes.append(f"{ou_n} : point « {valeur} » inconnu (il doit être donné)")
        return valeur if isinstance(valeur, str) else ""

    def positif(valeur, ou_n, maximum=1e4):
        if not _nombre(valeur) or not 0 < valeur <= maximum:
            problemes.append(f"{ou_n} : nombre strictement positif attendu")
            return 1.0
        return float(valeur)

    donnes = _liste(brut.get("donnes"), f"{ou} : donnes", problemes, 30)
    for k, d in enumerate(donnes, 1):   # les points d'abord : les autres objets s'y réfèrent
        if d.get("type") == "point":
            ou_d = f"{ou}, donné {k}"
            _inconnus(d, {"type", "nom", "x", "y"}, ou_d, problemes)
            if not isinstance(d.get("nom"), str) or not NOM_POINT.match(d["nom"]) or d["nom"] in points \
                    or not _nombre(d.get("x")) or not _nombre(d.get("y")):
                problemes.append(f"{ou_d} : point {{nom: une majuscule unique, x, y}} attendu")
                continue
            points.add(d["nom"])
            c["donnes"].append({"type": "point", "nom": d["nom"], "x": float(d["x"]), "y": float(d["y"])})
    for k, d in enumerate(donnes, 1):
        ou_d = f"{ou}, donné {k}"
        genre = d.get("type")
        if genre == "point":
            continue
        if genre in ("segment", "droite"):
            _inconnus(d, {"type", "de", "a"}, ou_d, problemes)
            c["donnes"].append({"type": genre, "de": nom(d.get("de"), ou_d), "a": nom(d.get("a"), ou_d)})
            if d.get("de") == d.get("a"):
                problemes.append(f"{ou_d} : deux points différents attendus")
        elif genre == "cercle":
            _inconnus(d, {"type", "centre", "rayon"}, ou_d, problemes)
            c["donnes"].append({"type": "cercle", "centre": nom(d.get("centre"), ou_d), "rayon": positif(d.get("rayon"), f"{ou_d} : rayon")})
        else:
            problemes.append(f"{ou_d} : type « {genre} » inconnu (point, segment, droite, cercle)")

    def couple(d, ou_a):
        paire = d.get("a")
        if not isinstance(paire, list) or len(paire) != 2 or paire[0] == paire[1]:
            problemes.append(f"{ou_a} : a doit être [point, point]")
            return ["", ""]
        return [nom(paire[0], ou_a), nom(paire[1], ou_a)]

    for k, a in enumerate(_liste(brut.get("attendus"), f"{ou} : attendus", problemes, 12, minimum=1), 1):
        ou_a = f"{ou}, attendu {k}"
        genre = a.get("type")
        if genre == "segment":
            _inconnus(a, {"type", "de", "longueur"}, ou_a, problemes)
            c["attendus"].append({"type": genre, "de": nom(a.get("de"), ou_a), "longueur": positif(a.get("longueur"), f"{ou_a} : longueur")})
        elif genre in ("milieu", "mediatrice"):
            _inconnus(a, {"type", "de", "a"}, ou_a, problemes)
            c["attendus"].append({"type": genre, "de": nom(a.get("de"), ou_a), "a": nom(a.get("a"), ou_a)})
        elif genre in ("perpendiculaire", "parallele"):
            _inconnus(a, {"type", "a", "par"}, ou_a, problemes)
            c["attendus"].append({"type": genre, "a": couple(a, ou_a), "par": nom(a.get("par"), ou_a)})
        elif genre == "cercle":
            _inconnus(a, {"type", "centre", "rayon"}, ou_a, problemes)
            c["attendus"].append({"type": genre, "centre": nom(a.get("centre"), ou_a), "rayon": positif(a.get("rayon"), f"{ou_a} : rayon")})
        elif genre == "angle":
            _inconnus(a, {"type", "sommet", "cote", "mesure"}, ou_a, problemes)
            mesure = a.get("mesure")
            if not _nombre(mesure) or not 0 < mesure < 180:
                problemes.append(f"{ou_a} : mesure doit être un angle en degrés, entre 0 et 180")
                mesure = 90
            c["attendus"].append({"type": genre, "sommet": nom(a.get("sommet"), ou_a), "cote": nom(a.get("cote"), ou_a), "mesure": float(mesure)})
        elif genre == "triangle":
            _inconnus(a, {"type", "cotes"}, ou_a, problemes)
            cotes = a.get("cotes")
            if not isinstance(cotes, list) or len(cotes) != 3 or not all(_nombre(v) and v > 0 for v in cotes) \
                    or 2 * max(cotes) >= sum(cotes):
                problemes.append(f"{ou_a} : cotes doit donner trois longueurs d'un vrai triangle")
                cotes = [3, 4, 5]
            c["attendus"].append({"type": genre, "cotes": sorted(float(v) for v in cotes)})
        else:
            problemes.append(f"{ou_a} : type « {genre} » inconnu (segment, milieu, mediatrice, perpendiculaire, "
                             "parallele, cercle, angle, triangle)")
    return c


CHAMPS_EXERCICE = {"titre", "enonce", "niveau", "savoir_faire", "source", "figure", "indices", "correction", "reponse"}
TYPES_REPONSE = {"choix", "nombre", "redaction", "construction", "programme"}

# --- Format 5 : l'atelier « programme » (l'élève écrit du Python, essayé dans son navigateur) -----------------------
# Le code et les expressions Python d'un essai ne sont JAMAIS exécutés ici : ce sont des textes. Ils ne tournent que
# dans le cadre isolé du navigateur (frontend/public/python/cadre.html).
CODE_MAX = 20_000
CAS_MAX = 20
ENTREES_MAX = 100
STRUCTURES_PYTHON = {"for", "while", "if", "def", "return", "try", "with", "class", "import"}
NOM_PYTHON = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,59}$")


def _code(valeur, nom, problemes, maximum=CODE_MAX, obligatoire=True):
    """Du texte Python gardé tel quel (les espaces du début de ligne comptent)."""
    if valeur is None and not obligatoire:
        return ""
    if not isinstance(valeur, str) or (obligatoire and not valeur.strip()) or len(valeur) > maximum or "\0" in valeur:
        problemes.append(f"{nom} : texte{' obligatoire' if obligatoire else ''}, {maximum} caractères au plus")
        return ""
    return valeur


def _entrees(brut, ou, problemes):
    """Les valeurs tapées au clavier : textes d'une ligne ou nombres, rendus en textes."""
    if brut is None:
        return []
    if not isinstance(brut, list) or len(brut) > ENTREES_MAX:
        problemes.append(f"{ou} doit être une liste de {ENTREES_MAX} valeurs au plus")
        return []
    entrees = []
    for v in brut:
        if not (isinstance(v, str) or _nombre(v)) or len(str(v)) > 200 or "\n" in str(v):
            problemes.append(f"{ou} : chaque valeur est un nombre ou un texte d'une ligne (200 caractères au plus)")
            return []
        entrees.append(str(v))
    return entrees


def _lire_cas_programme(cb, ou, problemes):
    """Un essai : soit le programme entier avec des valeurs au clavier, soit l'appel d'une fonction de l'élève."""
    cas = {"nom": _texte(cb.get("nom"), f"{ou} : nom", problemes, 200),
           "attendu": _texte(cb.get("attendu"), f"{ou} : attendu", problemes, 300)}
    if "appel" in cb:
        _inconnus(cb, {"nom", "attendu", "appel", "vaut", "verif", "leve"}, ou, problemes)
        cas["appel"] = _code(cb.get("appel"), f"{ou} : appel", problemes, 500)
        controles = [c for c in ("vaut", "verif", "leve") if c in cb]
        if len(controles) != 1:
            problemes.append(f"{ou} : un appel se contrôle par exactement un de vaut, verif, leve")
        for c in controles:
            cas[c] = _code(cb[c], f"{ou} : {c}", problemes, 500)
        if "leve" in cb and cas.get("leve") and not NOM_PYTHON.match(cas["leve"]):
            problemes.append(f"{ou} : leve doit être le nom d'une erreur Python (ValueError…)")
        return cas
    _inconnus(cb, {"nom", "attendu", "entrees", "nombres", "contient", "affiche"}, ou, problemes)
    cas["entrees"] = _entrees(cb.get("entrees"), f"{ou} : entrees", problemes)
    if not any(c in cb for c in ("nombres", "contient", "affiche")):
        problemes.append(f"{ou} : il faut un contrôle (nombres, contient ou affiche), ou un appel")
    if "nombres" in cb:
        nombres = cb["nombres"]
        if not isinstance(nombres, list) or len(nombres) > 200 or not all(_nombre(v) for v in nombres):
            problemes.append(f"{ou} : nombres doit être une liste de 200 nombres au plus")
            nombres = []
        cas["nombres"] = nombres
    if "contient" in cb:
        cas["contient"] = _code(cb["contient"], f"{ou} : contient", problemes, 300)
    if "affiche" in cb:
        if not isinstance(cb["affiche"], str) or len(cb["affiche"]) > 4000:
            problemes.append(f"{ou} : affiche doit être un texte de 4000 caractères au plus")
        else:
            cas["affiche"] = cb["affiche"]
    return cas


def lire_programme(rb, ou, problemes):
    """Format 5 : {type, depart, entrees, cas, exige, interdit}."""
    _inconnus(rb, {"type", "depart", "entrees", "cas", "exige", "interdit"}, f"{ou} : reponse", problemes)
    exige, interdit = rb.get("exige", []), rb.get("interdit", [])
    if not isinstance(exige, list) or not all(isinstance(m, str) and m in STRUCTURES_PYTHON for m in exige):
        problemes.append(f"{ou} : reponse.exige : liste parmi {', '.join(sorted(STRUCTURES_PYTHON))}")
        exige = []
    if not isinstance(interdit, list) or len(interdit) > 20 \
            or not all(isinstance(m, str) and NOM_PYTHON.match(m) for m in interdit):
        problemes.append(f"{ou} : reponse.interdit : liste de 20 noms Python au plus")
        interdit = []
    return {
        "type": "programme",
        "depart": _code(rb.get("depart"), f"{ou} : reponse.depart", problemes, obligatoire=False),
        "entrees": _entrees(rb.get("entrees"), f"{ou} : reponse.entrees", problemes),
        "cas": [_lire_cas_programme(cb, f"{ou} : essai {k}", problemes)
                for k, cb in enumerate(_liste(rb.get("cas"), f"{ou} : reponse.cas", problemes, CAS_MAX, minimum=1), 1)],
        "exige": exige, "interdit": interdit,
    }


def lire_exercice(cle, brut, ou, problemes):
    """Valide un exercice (format 4). La correction et la bonne réponse restent sur le serveur tant que
    l'élève n'a pas répondu."""
    if not isinstance(brut, dict):
        problemes.append(f"{ou} : doit être un objet JSON")
        return None
    _inconnus(brut, CHAMPS_EXERCICE, ou, problemes)
    niveau = brut.get("niveau", 1)
    if niveau not in (1, 2, 3) or isinstance(niveau, bool):
        problemes.append(f"{ou} : niveau doit valoir 1 (application), 2 (entraînement) ou 3 (type examen)")
        niveau = 1
    indices_bruts = brut.get("indices", [])
    if not isinstance(indices_bruts, list) or len(indices_bruts) > 3:
        problemes.append(f"{ou} : indices doit être une liste de 3 textes au plus")
        indices_bruts = []
    indices = [_html(t, f"{ou} : indice {k}", problemes) for k, t in enumerate(indices_bruts, 1)]
    rb = brut.get("reponse")
    reponse = {"type": "redaction", "bareme": []}
    if not isinstance(rb, dict) or rb.get("type") not in TYPES_REPONSE:
        problemes.append(f"{ou} : reponse.type doit valoir {', '.join(sorted(TYPES_REPONSE))}")
    elif rb["type"] == "choix":
        _inconnus(rb, {"type", "choix"}, f"{ou} : reponse", problemes)
        choix = []
        for k, cb in enumerate(_liste(rb.get("choix"), f"{ou} : reponse.choix", problemes, 8, minimum=2), 1):
            _inconnus(cb, {"texte", "juste", "retour"}, f"{ou} : choix {k}", problemes)
            if not isinstance(cb.get("juste", False), bool):
                problemes.append(f"{ou} : choix {k} : juste doit être true ou false")
            choix.append({"texte": _html(cb.get("texte"), f"{ou} : choix {k} : texte", problemes),
                          "juste": cb.get("juste") is True,
                          "retour": _html(cb.get("retour"), f"{ou} : choix {k} : retour", problemes, obligatoire=False)})
        if choix and sum(c["juste"] for c in choix) != 1:
            problemes.append(f"{ou} : exactement un choix doit être juste")
        reponse = {"type": "choix", "choix": choix}
    elif rb["type"] == "nombre":
        _inconnus(rb, {"type", "valeur", "tolerance", "unite"}, f"{ou} : reponse", problemes)
        valeur, tolerance = rb.get("valeur"), rb.get("tolerance", 0)
        if not _nombre(valeur) or not _nombre(tolerance) or tolerance < 0 or abs(valeur) > 1e12:
            problemes.append(f"{ou} : reponse.valeur doit être un nombre et reponse.tolerance un nombre positif ou nul")
            valeur, tolerance = 0, 0
        reponse = {"type": "nombre", "valeur": float(valeur), "tolerance": float(tolerance),
                   "unite": _texte(rb.get("unite"), f"{ou} : reponse.unite", problemes, 20, obligatoire=False)}
    elif rb["type"] == "redaction":
        _inconnus(rb, {"type", "bareme"}, f"{ou} : reponse", problemes)
        bareme = []
        for k, lb in enumerate(_liste(rb.get("bareme"), f"{ou} : reponse.bareme", problemes, 12, minimum=1), 1):
            _inconnus(lb, {"intitule", "points"}, f"{ou} : barème {k}", problemes)
            points = lb.get("points")
            if not _nombre(points) or not 0 < points <= POINTS_MAX or not _quart(points):
                problemes.append(f"{ou} : barème {k} : points par quarts, de 0,25 à {POINTS_MAX}")
                points = 1
            bareme.append({"intitule": _texte(lb.get("intitule"), f"{ou} : barème {k} : intitule", problemes, 200), "points": float(points)})
        reponse = {"type": "redaction", "bareme": bareme}
    elif rb["type"] == "programme":
        reponse = lire_programme(rb, ou, problemes)
    else:
        _inconnus(rb, {"type", "construction"}, f"{ou} : reponse", problemes)
        reponse = {"type": "construction", "construction": _texte(rb.get("construction"), f"{ou} : reponse.construction", problemes, 60)}
    return ExerciceLu(
        cle=cle, titre=_texte(brut.get("titre"), f"{ou} : titre", problemes, 200, obligatoire=False),
        enonce=_html(brut.get("enonce"), f"{ou} : enonce", problemes), niveau=niveau,
        savoir_faire=_texte(brut.get("savoir_faire"), f"{ou} : savoir_faire", problemes, 60, obligatoire=False),
        source=_texte(brut.get("source"), f"{ou} : source", problemes, 200, obligatoire=False),
        figure=_texte(brut.get("figure"), f"{ou} : figure", problemes, 60, obligatoire=False),
        indices=indices, correction=_html(brut.get("correction"), f"{ou} : correction", problemes), reponse=reponse,
    )


def _lire_json_declare(db, dossier, ou, archive, noms, cles, problemes):
    """Une déclaration {cle, fichier} du manifeste : renvoie (cle, contenu JSON) ou (cle, None)."""
    if not isinstance(db, dict):
        problemes.append(f"{ou} : doit être un objet {{cle, fichier}}")
        return "", None
    cle = _texte(db.get("cle"), f"{ou} : cle", problemes, 60)
    if cle and not CLE.match(cle):
        problemes.append(f"{ou} : cle « {cle} » invalide")
    if cle in cles:
        problemes.append(f"{ou} : cle « {cle} » en double dans le parcours")
    cles.add(cle)
    fichier = db.get("fichier") or ""
    if not isinstance(fichier, str) or not fichier.startswith(f"{dossier}/") or not fichier.endswith(".json") \
            or ".." in fichier or "\\" in fichier:
        problemes.append(f"{ou} : fichier « {fichier} » invalide (attendu {dossier}/<nom>.json)")
        return cle, None
    if fichier not in noms:
        problemes.append(f"{ou} : fichier « {fichier} » absent de l'archive")
        return cle, None
    if noms[fichier].file_size > TAILLE_MAX_DONNEES:
        problemes.append(f"{ou} : fichier « {fichier} » trop lourd (64 Ko au plus)")
        return cle, None
    try:
        return cle, json.loads(archive.read(fichier).decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as e:
        problemes.append(f"{fichier} : JSON illisible : {e}")
        return cle, None


def _lire_format4_etape(eb, etape, ou, format_, archive, noms, cles, savoirs, problemes):
    """Format 4 : exercices, graphiques, constructions et savoir-faire d'une étape."""
    champs = ("exercices", "graphiques", "constructions", "savoir_faire", "rattrapage_de")
    if format_ < 4:
        for champ in champs:
            if eb.get(champ) is not None:
                problemes.append(f"{ou} : {champ} n'existe qu'à partir du format 4")
        return
    inspecteur = _inspecter(etape.html, "fragment") if etape.html else None
    places = inspecteur.emplacements if inspecteur else {"exercice": [], "graphique": [], "construction": []}
    for genre, dossier, lire in (("graphique", "graphiques", lire_graphique), ("construction", "constructions", lire_construction)):
        declarees = eb.get(dossier) or []
        if not isinstance(declarees, list):
            problemes.append(f"{ou} : {dossier} doit être une liste")
            declarees = []
        for k, db in enumerate(declarees, 1):
            cle, brut = _lire_json_declare(db, dossier, f"{ou}, {genre} {k}", archive, noms, cles["figures"], problemes)
            if brut is not None:
                etape.figures.append(FigureLue(cle, genre, lire(brut, f"{dossier}/{cle}.json", problemes)))
    figures = {f.cle: f.genre for f in etape.figures}
    declares = eb.get("exercices") or []
    if not isinstance(declares, list):
        problemes.append(f"{ou} : exercices doit être une liste")
        declares = []
    for k, db in enumerate(declares, 1):
        ou_x = f"{ou}, exercice {k}"
        cle, brut = _lire_json_declare(db, "exercices", ou_x, archive, noms, cles["exercices"], problemes)
        if brut is None:
            continue
        exercice = lire_exercice(cle, brut, f"exercices/{cle}.json", problemes)
        if exercice is None:
            continue
        if exercice.savoir_faire and exercice.savoir_faire not in savoirs:
            problemes.append(f"{ou_x} : savoir_faire « {exercice.savoir_faire} » non déclaré dans le manifeste")
        if exercice.figure and exercice.figure not in figures:
            problemes.append(f"{ou_x} : figure « {exercice.figure} » non déclarée dans l'étape")
        if exercice.reponse["type"] == "programme" and format_ < 5:
            problemes.append(f"{ou_x} : le type « programme » n'existe qu'à partir du format 5")
        if exercice.reponse["type"] == "construction":
            if figures.get(exercice.reponse["construction"]) != "construction":
                problemes.append(f"{ou_x} : construction « {exercice.reponse['construction']} » non déclarée dans l'étape")
            exercice.figure = exercice.reponse["construction"]
        etape.exercices.append(exercice)
        if places["exercice"].count(cle) != 1:
            problemes.append(f'{ou_x} : le fragment doit contenir exactement un emplacement '
                             f'<div data-composant="exercice" data-cle="{cle}"> (trouvé : {places["exercice"].count(cle)})')
    connus = {x.cle for x in etape.exercices} | {d.get("cle") for d in declares if isinstance(d, dict)}
    for cle in places["exercice"]:
        if cle not in connus:
            problemes.append(f"{ou} : emplacement d'exercice « {cle} » sans exercice déclaré dans l'étape")
    for genre in ("graphique", "construction"):
        for cle in places[genre]:
            if figures.get(cle) != genre:
                problemes.append(f"{ou} : emplacement de {genre} « {cle} » sans {genre} déclaré dans l'étape")
    liste = eb.get("savoir_faire") or []
    if not isinstance(liste, list) or not all(isinstance(c, str) for c in liste) or len(set(liste)) != len(liste):
        problemes.append(f"{ou} : savoir_faire doit être une liste de clés sans doublon")
        liste = []
    for cle in liste:
        if cle not in savoirs:
            problemes.append(f"{ou} : savoir_faire « {cle} » non déclaré dans le manifeste")
    etape.savoir_faire = list(liste)
    etape.rattrapage_de = _texte(eb.get("rattrapage_de"), f"{ou} : rattrapage_de", problemes, 60, obligatoire=False)


def _lire_savoir_faire(manifeste, format_, problemes):
    brut = manifeste.get("savoir_faire")
    if brut is None:
        return []
    if format_ < 4:
        problemes.append("savoir_faire n'existe qu'à partir du format 4")
        return []
    if not isinstance(brut, list) or len(brut) > 400:
        problemes.append("savoir_faire doit être une liste de 400 objets {cle, titre} au plus")
        return []
    savoirs, vus = [], set()
    for k, sb in enumerate(brut, 1):
        if not isinstance(sb, dict):
            problemes.append(f"savoir_faire {k} : doit être un objet {{cle, titre}}")
            continue
        _inconnus(sb, {"cle", "titre"}, f"savoir_faire {k}", problemes)
        cle = _texte(sb.get("cle"), f"savoir_faire {k} : cle", problemes, 60)
        if cle and not CLE.match(cle):
            problemes.append(f"savoir_faire {k} : cle « {cle} » invalide")
        if cle in vus:
            problemes.append(f"savoir_faire {k} : cle « {cle} » en double")
        vus.add(cle)
        savoirs.append({"cle": cle, "titre": _texte(sb.get("titre"), f"savoir_faire {k} : titre", problemes, 200)})
    return savoirs


def lire_paquet(donnees: bytes) -> PaquetLu:
    """Lit et valide un paquet. Lève PaquetInvalide avec la liste de tous les problèmes trouvés."""
    if len(donnees) > TAILLE_MAX_ARCHIVE:
        raise PaquetInvalide([f"archive trop lourde ({len(donnees) // 1024 // 1024} Mo, 25 Mo au plus)"])
    try:
        archive = zipfile.ZipFile(io.BytesIO(donnees))
    except zipfile.BadZipFile:
        raise PaquetInvalide(["ce fichier n'est pas une archive ZIP"])

    infos = archive.infolist()
    if len(infos) > NOMBRE_MAX_FICHIERS:
        raise PaquetInvalide([f"trop de fichiers dans l'archive ({len(infos)})"])
    if sum(i.file_size for i in infos) > TAILLE_MAX_DECOMPRESSEE:
        raise PaquetInvalide(["archive trop volumineuse une fois décompressée"])
    noms = {i.filename: i for i in infos if not i.is_dir()}

    if "manifeste.json" not in noms:
        raise PaquetInvalide(["manifeste.json absent de la racine de l'archive"])
    try:
        manifeste = json.loads(archive.read("manifeste.json").decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as e:
        raise PaquetInvalide([f"manifeste.json illisible : {e}"])
    if not isinstance(manifeste, dict):
        raise PaquetInvalide(["manifeste.json doit être un objet JSON"])

    problemes = []
    format_ = manifeste.get("format")
    if format_ not in FORMATS_ACCEPTES or isinstance(format_, bool):
        problemes.append(f"format {format_!r} non pris en charge (attendu : "
                         f"{' ou '.join(str(f) for f in FORMATS_ACCEPTES)})")
        format_ = FORMAT_ACTUEL

    p = manifeste.get("parcours") or {}
    if not isinstance(p, dict):
        p, _ = {}, problemes.append("parcours doit être un objet")
    slug = _texte(p.get("slug"), "parcours.slug", problemes, 60)
    if slug and not CLE.match(slug):
        problemes.append(f"parcours.slug « {slug} » invalide (minuscules, chiffres et tirets)")
    titre = _texte(p.get("titre"), "parcours.titre", problemes)
    matiere = _texte(p.get("matiere"), "parcours.matiere", problemes, 80)
    cycle = _texte(p.get("cycle"), "parcours.cycle", problemes, 20)
    if cycle and cycle not in CYCLES:
        problemes.append(f"parcours.cycle « {cycle} » invalide ({', '.join(sorted(CYCLES))})")
    description = _texte(p.get("description"), "parcours.description", problemes, 2000, obligatoire=False)
    # Format 3 : le thème est obligatoire ; niveau et couverture facultatifs (lus aussi s'ils sont là avant).
    theme = _texte(p.get("theme"), "parcours.theme", problemes, 80, obligatoire=format_ >= 3)
    niveau = _texte(p.get("niveau"), "parcours.niveau", problemes, 40, obligatoire=False)
    couverture = lire_couverture(p.get("couverture"), problemes)

    parties_brutes = manifeste.get("parties")
    if not isinstance(parties_brutes, list) or not parties_brutes:
        problemes.append("parties doit être une liste non vide")
        parties_brutes = []

    savoir_faire = _lire_savoir_faire(manifeste, format_, problemes)
    cles_savoirs = {s["cle"] for s in savoir_faire}
    cles_format4 = {"figures": set(), "exercices": set()}
    parties, cles_parties, cles_etapes, cles_evaluations = [], set(), set(), set()
    for i, pb in enumerate(parties_brutes, 1):
        if not isinstance(pb, dict):
            problemes.append(f"partie {i} : doit être un objet")
            continue
        cle_p = _texte(pb.get("cle"), f"partie {i} : cle", problemes, 60)
        if cle_p and not CLE.match(cle_p):
            problemes.append(f"partie {i} : cle « {cle_p} » invalide")
        if cle_p in cles_parties:
            problemes.append(f"partie {i} : cle « {cle_p} » en double")
        cles_parties.add(cle_p)
        partie = PartieLue(cle_p, _texte(pb.get("titre"), f"partie {cle_p or i} : titre", problemes))
        etapes_brutes = pb.get("etapes")
        if not isinstance(etapes_brutes, list) or not etapes_brutes:
            problemes.append(f"partie {cle_p or i} : etapes doit être une liste non vide")
            etapes_brutes = []
        for j, eb in enumerate(etapes_brutes, 1):
            ou = f"partie {cle_p or i}, étape {j}"
            if not isinstance(eb, dict):
                problemes.append(f"{ou} : doit être un objet")
                continue
            cle_e = _texte(eb.get("cle"), f"{ou} : cle", problemes, 60)
            if cle_e and not CLE.match(cle_e):
                problemes.append(f"{ou} : cle « {cle_e} » invalide")
            if cle_e in cles_etapes:
                problemes.append(f"{ou} : cle « {cle_e} » en double dans le parcours")
            cles_etapes.add(cle_e)
            titre_e = _texte(eb.get("titre"), f"{ou} : titre", problemes)
            acces = eb.get("acces", "inscrit")
            if acces not in ACCES:
                problemes.append(f"{ou} : acces « {acces} » invalide ({', '.join(sorted(ACCES))})")
            duree = eb.get("duree_min")
            if duree is not None and (not isinstance(duree, int) or isinstance(duree, bool) or not 0 < duree <= 600):
                problemes.append(f"{ou} : duree_min doit être un entier entre 1 et 600")
                duree = None
            fichier = eb.get("fichier") or ""
            html = ""
            if not isinstance(fichier, str) or not fichier.startswith("etapes/") or not fichier.endswith(".html") \
                    or ".." in fichier or "\\" in fichier:
                problemes.append(f"{ou} : fichier « {fichier} » invalide (attendu etapes/<nom>.html)")
            elif fichier not in noms:
                problemes.append(f"{ou} : fichier « {fichier} » absent de l'archive")
            elif noms[fichier].file_size > TAILLE_MAX_ETAPE:
                problemes.append(f"{ou} : fichier « {fichier} » trop lourd (2 Mo au plus)")
            else:
                try:
                    html = archive.read(fichier).decode("utf-8")
                except UnicodeDecodeError:
                    problemes.append(f"{fichier} : doit être encodé en UTF-8")
                problemes.extend(inspecter_html(html, fichier))
            etape = EtapeLue(cle_e, titre_e, acces, duree, html)
            _lire_evaluations_etape(eb, etape, ou, format_, archive, noms, cles_evaluations, problemes)
            _lire_format4_etape(eb, etape, ou, format_, archive, noms, cles_format4, cles_savoirs, problemes)
            partie.etapes.append(etape)
        parties.append(partie)
    for partie in parties:
        for etape in partie.etapes:
            if etape.rattrapage_de and etape.rattrapage_de not in cles_evaluations:
                problemes.append(f"étape {etape.cle} : rattrapage_de « {etape.rattrapage_de} » ne désigne aucune évaluation du parcours")
            for evaluation in etape.evaluations:
                for q in evaluation.questions:
                    if q.savoir_faire and q.savoir_faire not in cles_savoirs:
                        problemes.append(f"évaluation {evaluation.cle}, question {q.cle} : savoir_faire « {q.savoir_faire} » "
                                         "non déclaré dans le manifeste")

    if problemes:
        raise PaquetInvalide(problemes)
    return PaquetLu(
        empreinte=hashlib.sha256(donnees).hexdigest(),
        format=format_,
        manifeste=manifeste,
        slug=slug, titre=titre, matiere=matiere, cycle=cycle, description=description,
        parties=parties, theme=theme or "", niveau=niveau or "", couverture=couverture, savoir_faire=savoir_faire,
    )


# Entrées ZIP reproductibles : même contenu → mêmes octets, donc même empreinte (comme le moteur).
DATE_FIXE = (1980, 1, 1, 0, 0, 0)   # la plus petite date que le format ZIP sait écrire
SYSTEME_UNIX = 3
DROITS = 0o100644 << 16             # fichier ordinaire, rw-r--r--


def construire_paquet(manifeste: dict, fichiers: dict, compresser: bool = False) -> bytes:
    """Fabrique un paquet en mémoire (utilisé par les outils et les tests).

    L'archive est reproductible : chaque entrée a la même date, le même système et les mêmes
    droits, manifeste.json vient en premier et les autres fichiers suivent triés. Deux appels
    avec le même contenu donnent donc exactement les mêmes octets. Par défaut les entrées sont
    stockées sans compression, comme le fait le moteur ; `compresser=True` sert aux tests qui
    ont besoin d'une archive compressée (bombe de décompression).
    """
    contenus = {"manifeste.json": json.dumps(manifeste, ensure_ascii=False, indent=1), **fichiers}
    noms = sorted(contenus, key=lambda nom: (nom != "manifeste.json", nom))
    tampon = io.BytesIO()
    with zipfile.ZipFile(tampon, "w") as z:
        for nom in noms:
            info = zipfile.ZipInfo(nom, date_time=DATE_FIXE)
            info.compress_type = zipfile.ZIP_DEFLATED if compresser else zipfile.ZIP_STORED
            info.create_system = SYSTEME_UNIX
            info.external_attr = DROITS
            z.writestr(info, contenus[nom])
    return tampon.getvalue()
