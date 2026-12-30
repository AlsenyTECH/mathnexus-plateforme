"""Lot 50 : de quel endroit de la leçon parle la question ?

Un « repère » est un titre (h2, h3), un exercice des pages cahier (class="exo") ou un exercice suivi (format 4). Les
repères sont numérotés dans l'ordre de la page : le navigateur compte les mêmes éléments, dans le même ordre
(frontend/src/lecteur/reperes.ts), et n'envoie que le numéro. Le titre et le passage sont relus ICI, dans la version
publiée : personne ne peut faire dire au prof ou à l'IA que le cours contient autre chose que le cours.
"""
import html as entites
import re
from html.parser import HTMLParser

VIDES = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
BLOCS = {"p", "div", "li", "tr", "h1", "h2", "h3", "h4", "h5", "table", "ul", "ol", "article", "details", "summary", "figure",
         "figcaption", "section", "pre", "blockquote", "br"}
EXTRAIT_MAX = 30_000


class _Lecteur(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.reperes, self._pile = [], []
        self._lignes, position = [0], 0
        for ligne in source.split("\n"):   # HTMLParser ne compte que les \n (splitlines couperait aussi ailleurs)
            position += len(ligne) + 1
            self._lignes.append(position)
        self._titre = None   # (repère dont on lit le titre, profondeur de l'élément qui le porte)
        self.feed(source)
        self.close()

    def _ici(self):
        ligne, colonne = self.getpos()
        return self._lignes[ligne - 1] + colonne

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        classes = (a.get("class") or "").split()
        repere = None
        if tag in ("h2", "h3"):
            repere = {"type": "section", "cle": "", "titre": "", "debut": self._ici(), "fin": None}
        elif a.get("data-composant") == "exercice" and a.get("data-cle"):
            repere = {"type": "exercice", "cle": a["data-cle"], "titre": "", "debut": self._ici(), "fin": None}
        elif "exo" in classes:
            repere = {"type": "exercice", "cle": "", "titre": "", "debut": self._ici(), "fin": None}
        if repere is not None:
            self.reperes.append(repere)
        if tag in VIDES:
            return
        self._pile.append((tag, repere))
        if tag in ("h2", "h3"):
            self._titre = (repere, len(self._pile))
        elif "exo-n" in classes:
            parent = next((r for _, r in reversed(self._pile) if r and r["type"] == "exercice"), None)
            if parent is not None and not parent["titre"]:
                self._titre = (parent, len(self._pile))

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VIDES:
            self.handle_endtag(tag)

    def handle_data(self, data):
        if self._titre:
            self._titre[0]["titre"] += data

    def handle_endtag(self, tag):
        if not any(t == tag for t, _ in self._pile):
            return   # fermeture orpheline : le navigateur l'ignore aussi
        while self._pile:
            ouvert, repere = self._pile.pop()
            if self._titre and self._titre[1] > len(self._pile):
                self._titre = None
            if repere is not None and repere["type"] == "exercice":
                repere["fin"] = self._ici()   # juste avant la balise fermante : l'affichage la remet
            if ouvert == tag:
                break


def _propre(texte, maximum=200):
    texte = re.sub(r"\s+", " ", texte).strip()
    return texte if len(texte) <= maximum else texte[:maximum - 1] + "…"


def reperes(html, titres_exercices=None):
    """[{n, type, cle, titre, extrait}] dans l'ordre de la page ; n commence à 1 (0 : toute la leçon)."""
    bruts = _Lecteur(html).reperes
    titres_exercices = titres_exercices or {}
    sections = [r for r in bruts if r["type"] == "section"]
    resultat, exercices = [], 0
    for n, r in enumerate(bruts, 1):
        if r["type"] == "section":
            suivante = next((s["debut"] for s in sections if s["debut"] > r["debut"]), len(html))
            extrait, titre = html[r["debut"]:suivante], _propre(r["titre"]) or "Partie sans titre"
        else:
            exercices += 1
            extrait = html[r["debut"]:r["fin"] if r["fin"] is not None else len(html)]
            titre = _propre(titres_exercices.get(r["cle"], "") if r["cle"] else r["titre"]) or f"Exercice {exercices}"
        resultat.append({"n": n, "type": r["type"], "cle": r["cle"], "titre": titre, "extrait": extrait[:EXTRAIT_MAX]})
    return resultat


def en_texte(html):
    """Le HTML d'un fragment en texte simple, formules LaTeX gardées telles quelles (pour l'IA)."""
    html = re.sub(r"<(script|style)\b.*?</\1>", "", html, flags=re.S | re.I)
    html = re.sub(r"</t[dh]>", " | ", html, flags=re.I)   # sinon les cases d'un tableau se collent
    texte = re.sub(r"</?([a-zA-Z0-9]+)[^>]*>", lambda m: "\n" if m.group(1).lower() in BLOCS else "", html)
    texte = entites.unescape(texte).replace("\xa0", " ")
    return re.sub(r"\n\s*\n+", "\n", re.sub(r"[ \t]+", " ", texte)).strip()
