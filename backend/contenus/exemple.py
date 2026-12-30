"""Un petit parcours au format 2, pour les tests et pour essayer la plateforme en local.

    python manage.py paquet_exemple exemple-format2.zip

Deux étapes sur les nombres complexes : un QCM de sortie (correction à la fin, seuil) et une
évaluation chronométrée de 5 minutes avec une question à choix multiple notée sur 2 points.
"""
import json

from .paquet import construire_paquet

QCM_SORTIE = {
    "titre": "Test de sortie — module et conjugué",
    "role": "sortie",
    "consigne": "<p>Réponds aux trois questions, puis termine pour voir la correction.</p>",
    "seuil": 2,
    "questions": [
        {
            "cle": "module",
            "type": "choix_unique",
            "enonce": r"<p>Le module de \(z = 3 + 4i\) vaut :</p>",
            "choix": [r"\(5\)", r"\(7\)", r"\(25\)", r"\(\sqrt{7}\)"],
            "bonnes": [0],
            "explication": r"<p>\(|z| = \sqrt{3^2 + 4^2} = \sqrt{25} = 5\).</p>",
        },
        {
            "cle": "conjugue",
            "type": "choix_unique",
            "enonce": r"<p>Le conjugué de \(z = 2 - 5i\) est :</p>",
            "choix": [r"\(-2 + 5i\)", r"\(2 + 5i\)", r"\(-2 - 5i\)", r"\(5 - 2i\)"],
            "bonnes": [1],
            "explication": "<p>On garde la partie réelle et on change le signe de la partie imaginaire.</p>",
        },
        {
            "cle": "reels",
            "type": "choix_multiple",
            "enonce": "<p>Parmi ces nombres, lesquels sont <b>réels</b> ? (plusieurs réponses)</p>",
            "choix": [r"\(i^2\)", r"\(i^3\)", r"\((1 + i)(1 - i)\)", r"\(1 + i\)"],
            "bonnes": [0, 2],
            "explication": r"<p>\(i^2 = -1\) et \((1 + i)(1 - i) = 1 - i^2 = 2\) ; \(i^3 = -i\) et \(1 + i\) ne sont pas réels.</p>",
        },
    ],
}

EVALUATION_CHRONO = {
    "titre": "Évaluation chronométrée — calculs dans ℂ",
    "role": "evaluation",
    "consigne": "<p>5 minutes. Tu peux revenir sur une question tant que tu n'as pas terminé.</p>",
    "duree_min": 5,
    "seuil": 3,
    "questions": [
        {
            "cle": "puissance",
            "enonce": r"<p>\(i^{4}\) vaut :</p>",
            "choix": [r"\(1\)", r"\(-1\)", r"\(i\)", r"\(-i\)"],
            "bonnes": [0],
            "explication": r"<p>\(i^4 = (i^2)^2 = (-1)^2 = 1\).</p>",
        },
        {
            "cle": "argument",
            "enonce": r"<p>Un argument de \(z = 1 + i\) est :</p>",
            "choix": [r"\(\frac{\pi}{4}\)", r"\(\frac{\pi}{2}\)", r"\(\pi\)", r"\(-\frac{\pi}{4}\)"],
            "bonnes": [0],
            "explication": r"<p>\(z = \sqrt{2}\left(\cos\frac{\pi}{4} + i \sin\frac{\pi}{4}\right)\).</p>",
        },
        {
            "cle": "proprietes",
            "type": "choix_multiple",
            "points": 2,
            "enonce": r"<p>Pour <b>tout</b> nombre complexe \(z\), lesquelles sont vraies ?</p>",
            "choix": [
                r"\(z\,\overline{z} = |z|^2\)",
                r"\(|z|^2 = z^2\)",
                r"\(z + \overline{z}\) est réel",
                r"\(z - \overline{z}\) est réel",
            ],
            "bonnes": [0, 2],
            "explication": r"<p>\(z + \overline{z} = 2\,\mathrm{Re}(z)\) est réel, mais \(z - \overline{z} = 2i\,\mathrm{Im}(z)\) "
                           r"est imaginaire pur ; \(z^2\) n'est pas réel en général (\(i^2 = -1 \ne 1 = |i|^2\)).</p>",
        },
    ],
}


def manifeste():
    return {
        "format": 3,
        "parcours": {
            "slug": "demo-evaluations",
            "titre": "Démonstration des évaluations",
            "matiere": "Mathématiques",
            "cycle": "lycee",
            "theme": "Démonstration",
            "niveau": "Terminale",
            "couverture": {"symbole": "QCM", "couleur": "#1c3bb0"},
            "description": "Parcours d'essai du format 2 : un QCM de sortie et une évaluation chronométrée.",
        },
        "parties": [
            {
                "cle": "complexes",
                "titre": "Nombres complexes",
                "etapes": [
                    {
                        "cle": "module-conjugue", "titre": "Module et conjugué", "fichier": "etapes/module-conjugue.html",
                        "acces": "inscrit", "duree_min": 10,
                        "evaluations": [{"cle": "demo-qcm-sortie", "fichier": "evaluations/demo-qcm-sortie.json"}],
                    },
                    {
                        "cle": "evaluation-c", "titre": "Évaluation chronométrée", "fichier": "etapes/evaluation-c.html",
                        "duree_min": 5,
                        "evaluations": [{"cle": "demo-evaluation-chrono", "fichier": "evaluations/demo-evaluation-chrono.json"}],
                    },
                ],
            }
        ],
    }


def fichiers():
    return {
        "etapes/module-conjugue.html": (
            "<h2>Module et conjugué</h2>"
            r"<p>Pour \(z = a + ib\), le module est \(|z| = \sqrt{a^2 + b^2}\) et le conjugué \(\overline{z} = a - ib\).</p>"
            '<div data-composant="evaluation" data-cle="demo-qcm-sortie"></div>'
        ),
        "etapes/evaluation-c.html": (
            "<h2>Évaluation chronométrée</h2>"
            "<p>Lance l'évaluation quand tu es prêt : le temps commence au premier clic.</p>"
            '<div data-composant="evaluation" data-cle="demo-evaluation-chrono"></div>'
        ),
        "evaluations/demo-qcm-sortie.json": json.dumps(QCM_SORTIE, ensure_ascii=False, indent=1),
        "evaluations/demo-evaluation-chrono.json": json.dumps(EVALUATION_CHRONO, ensure_ascii=False, indent=1),
    }


def paquet_exemple() -> bytes:
    return construire_paquet(manifeste(), fichiers())


# --- Format 4 : exercices suivis, graphique en données, construction de géométrie, savoir-faire ---------------------

GRAPHIQUE_DOMAINE = {
    "titre": "Où f existe-t-elle ?",
    "fenetre": [-7, 9, -6, 8],
    "curseurs": [{"nom": "t", "min": -6.5, "max": 8.5, "pas": 0.05, "init": 4.5, "etiquette": "x"}],
    "courbes": [{"expr": "sqrt(x^2-4)/(x-3)", "couleur": "bleu", "etiquette": "f"}],
    "droites": [{"x": 3, "couleur": "rouge", "pointille": True, "etiquette": "x = 3"}],
    "zones": [{"de": -7, "a": -2, "sorte": "permis"}, {"de": -2, "a": 2, "sorte": "interdit"}, {"de": 2, "a": 9, "sorte": "permis"}],
    "points": [{"x": "t", "y": "sqrt(t^2-4)/(t-3)", "couleur": "rouge"}],
    "lectures": [{"etiquette": "f(x)", "expr": "sqrt(t^2-4)/(t-3)"}],
}

CONSTRUCTION_MEDIATRICE = {
    "titre": "La médiatrice de [AB]",
    "consigne": "<p>Construis la médiatrice du segment [AB] : place le milieu, puis trace la perpendiculaire.</p>",
    "fenetre": [0, 10, 0, 8],
    "donnes": [{"type": "point", "nom": "A", "x": 2, "y": 3}, {"type": "point", "nom": "B", "x": 8, "y": 3},
               {"type": "segment", "de": "A", "a": "B"}],
    "outils": ["point", "segment", "droite", "milieu", "perpendiculaire", "cercle"],
    "attendus": [{"type": "milieu", "de": "A", "a": "B"}, {"type": "mediatrice", "de": "A", "a": "B"}],
}

EXERCICE_CHOIX = {
    "titre": "Une racine au numérateur",
    "enonce": r"<p>Quel est le domaine de définition de \(f(x)=\dfrac{\sqrt{x^2-4}}{x-3}\) ?</p>",
    "niveau": 1, "savoir_faire": "domaine-racine", "figure": "demo-domaine",
    "indices": ["<p>Deux conditions doivent être vraies en même temps.</p>",
                r"<p>La racine demande \(x^2-4\geq 0\) ; le dénominateur demande \(x\neq 3\).</p>"],
    "reponse": {"type": "choix", "choix": [
        {"texte": r"\(]-\infty;-2]\cup[2;3[\,\cup\,]3;+\infty[\)", "juste": True},
        {"texte": r"\(]-\infty;-2]\cup[2;+\infty[\)", "retour": r"<p>Tu as oublié le dénominateur : \(x=3\) annule \(x-3\).</p>"},
        {"texte": r"\(]-\infty;-2[\,\cup\,]2;3[\,\cup\,]3;+\infty[\)", "retour": r"<p>La racine accepte 0 : \(-2\) et \(2\) sont dans le domaine.</p>"},
        {"texte": r"\(\mathbb{R}\setminus\{3\}\)", "retour": r"<p>Tu as oublié la racine : il faut \(x^2-4\geq 0\).</p>"},
    ]},
    "correction": r"<p>\(f(x)\) existe si et seulement si \(x^2-4\geq0\) et \(x-3\neq0\). "
                  r"Or \(x^2-4\geq0\) pour \(x\leq-2\) ou \(x\geq2\). Donc \(D_f=]-\infty;-2]\cup[2;3[\,\cup\,]3;+\infty[\).</p>",
}

EXERCICE_NOMBRE = {
    "titre": "La valeur interdite",
    "enonce": r"<p>Pour \(g(x)=\dfrac{2x+1}{4x-10}\), quelle valeur de \(x\) est interdite ?</p>",
    "niveau": 1, "savoir_faire": "domaine-rationnelle",
    "reponse": {"type": "nombre", "valeur": 2.5, "tolerance": 0.001},
    "correction": r"<p>Il faut \(4x-10\neq0\), c'est-à-dire \(x\neq\dfrac{10}{4}=2{,}5\).</p>",
}

EXERCICE_REDACTION = {
    "titre": "Comme sur la copie",
    "enonce": r"<p>Rédige sur ta feuille la recherche du domaine de \(h(x)=\dfrac{1}{\sqrt{6-2x}}\).</p>",
    "niveau": 3, "savoir_faire": "domaine-racine", "source": "Exercice type bac",
    "reponse": {"type": "redaction", "bareme": [
        {"intitule": "La condition est écrite : 6 − 2x > 0 (strictement)", "points": 0.5},
        {"intitule": "L'inéquation est résolue : x < 3", "points": 0.5},
        {"intitule": "Le domaine est donné en intervalle : ]−∞ ; 3[", "points": 0.5},
    ]},
    "correction": r"<p>\(h(x)\) existe si et seulement si \(6-2x>0\), soit \(x<3\). Donc \(D_h=]-\infty;3[\).</p>",
}

EXERCICE_CONSTRUCTION = {
    "titre": "À toi de construire",
    "enonce": "<p>Construis la médiatrice de [AB] avec les outils, puis vérifie.</p>",
    "niveau": 2, "savoir_faire": "mediatrice",
    "reponse": {"type": "construction", "construction": "demo-mediatrice"},
    "correction": "<p>La médiatrice passe par le milieu de [AB] et elle est perpendiculaire à (AB).</p>",
}

EVALUATION_PARTIE = {
    "titre": "Évaluation de la partie", "role": "evaluation", "duree_min": 5, "seuil": 2,
    "questions": [
        {"cle": "rationnelle", "savoir_faire": "domaine-rationnelle",
         "enonce": r"<p>Le domaine de \(\dfrac{1}{x-1}\) est :</p>",
         "choix": [r"\(\mathbb{R}\setminus\{1\}\)", r"\(\mathbb{R}\)", r"\(]1;+\infty[\)"], "bonnes": [0]},
        {"cle": "racine", "savoir_faire": "domaine-racine",
         "enonce": r"<p>Le domaine de \(\sqrt{x-2}\) est :</p>",
         "choix": [r"\(]2;+\infty[\)", r"\([2;+\infty[\)", r"\(\mathbb{R}\)"], "bonnes": [1]},
        {"cle": "melange", "savoir_faire": "domaine-racine",
         "enonce": r"<p>Le domaine de \(\dfrac{1}{\sqrt{x}}\) est :</p>",
         "choix": [r"\([0;+\infty[\)", r"\(]0;+\infty[\)", r"\(\mathbb{R}^*\)"], "bonnes": [1]},
    ],
}


def manifeste4():
    return {
        "format": 4,
        "parcours": {
            "slug": "demo-format-4", "titre": "Démonstration du format 4", "matiere": "Mathématiques", "cycle": "lycee",
            "theme": "Démonstration", "niveau": "Terminale", "couverture": {"symbole": "f(x)", "couleur": "#0e6293"},
            "description": "Parcours d'essai : exercices suivis, graphique en données, construction, seuil et rattrapage.",
        },
        "savoir_faire": [
            {"cle": "domaine-rationnelle", "titre": "Trouver le domaine d'une fonction rationnelle"},
            {"cle": "domaine-racine", "titre": "Trouver le domaine d'une fonction avec une racine"},
            {"cle": "mediatrice", "titre": "Construire la médiatrice d'un segment"},
        ],
        "parties": [{
            "cle": "domaine", "titre": "Domaine de définition",
            "etapes": [
                {"cle": "domaine-types", "titre": "Le domaine, type par type", "fichier": "etapes/domaine-types.html",
                 "duree_min": 15, "savoir_faire": ["domaine-rationnelle", "domaine-racine"],
                 "graphiques": [{"cle": "demo-domaine", "fichier": "graphiques/demo-domaine.json"}],
                 "exercices": [{"cle": "demo-choix", "fichier": "exercices/demo-choix.json"},
                               {"cle": "demo-nombre", "fichier": "exercices/demo-nombre.json"},
                               {"cle": "demo-redaction", "fichier": "exercices/demo-redaction.json"}]},
                {"cle": "domaine-evaluation", "titre": "Évaluation de la partie", "fichier": "etapes/domaine-evaluation.html",
                 "duree_min": 5,
                 "evaluations": [{"cle": "demo-partie", "fichier": "evaluations/demo-partie.json"}]},
                {"cle": "domaine-rattrapage", "titre": "Rattrapage : reprendre les deux conditions",
                 "fichier": "etapes/domaine-rattrapage.html", "duree_min": 10, "rattrapage_de": "demo-partie",
                 "savoir_faire": ["domaine-racine"]},
                {"cle": "mediatrice", "titre": "Atelier : la médiatrice", "fichier": "etapes/mediatrice.html",
                 "duree_min": 10, "savoir_faire": ["mediatrice"],
                 "constructions": [{"cle": "demo-mediatrice", "fichier": "constructions/demo-mediatrice.json"}],
                 "exercices": [{"cle": "demo-construction", "fichier": "exercices/demo-construction.json"}]},
            ],
        }],
    }


def fichiers4():
    def j(d):
        return json.dumps(d, ensure_ascii=False, indent=1)

    return {
        "etapes/domaine-types.html": (
            "<h2>Le domaine, type par type</h2>"
            r"<p>Une fonction existe là où on peut la calculer. Déplace le curseur : hors du domaine, le point disparaît.</p>"
            '<div data-composant="graphique" data-cle="demo-domaine"></div>'
            "<h3>À toi</h3>"
            '<div data-composant="exercice" data-cle="demo-choix"></div>'
            '<div data-composant="exercice" data-cle="demo-nombre"></div>'
            '<div data-composant="exercice" data-cle="demo-redaction"></div>'
        ),
        "etapes/domaine-evaluation.html": (
            "<h2>Évaluation de la partie</h2><p>Il faut 2 points sur 3 pour passer à la suite.</p>"
            '<div data-composant="evaluation" data-cle="demo-partie"></div>'
        ),
        "etapes/domaine-rattrapage.html": (
            "<h2>Reprendre les deux conditions</h2>"
            r"<p>Une racine demande \(u(x)\geq 0\). Une racine au dénominateur demande \(u(x)>0\).</p>"
        ),
        "etapes/mediatrice.html": (
            "<h2>La médiatrice</h2><p>La médiatrice d'un segment passe par son milieu et lui est perpendiculaire.</p>"
            '<div data-composant="exercice" data-cle="demo-construction"></div>'
        ),
        "graphiques/demo-domaine.json": j(GRAPHIQUE_DOMAINE),
        "constructions/demo-mediatrice.json": j(CONSTRUCTION_MEDIATRICE),
        "exercices/demo-choix.json": j(EXERCICE_CHOIX),
        "exercices/demo-nombre.json": j(EXERCICE_NOMBRE),
        "exercices/demo-redaction.json": j(EXERCICE_REDACTION),
        "exercices/demo-construction.json": j(EXERCICE_CONSTRUCTION),
        "evaluations/demo-partie.json": j(EVALUATION_PARTIE),
    }


def paquet_exemple4() -> bytes:
    return construire_paquet(manifeste4(), fichiers4())


# --- Format 5 (lot 48) : l'atelier Python, avec un programme entier puis une fonction -------------------------------

EXERCICE_PROGRAMME = {
    "titre": "La moyenne de n notes",
    "enonce": "<p>Le programme demande le nombre de notes, puis chaque note, et affiche leur moyenne. "
              "S'il n'y a aucune note, il affiche <code>Aucune note</code>.</p>",
    "niveau": 2, "savoir_faire": "boucle-for",
    "indices": ["<p>Que doit valoir <code>total</code> avant la première note ?</p>"],
    "reponse": {
        "type": "programme",
        "depart": 'n = int(input("Combien de notes ? "))\ntotal = 0\nfor i in range(n):\n    note = float(input("Note ? "))\n'
                  "    # À toi : ajoute la note au total\n\n# À toi : affiche la moyenne\n",
        "entrees": [3, 12, 8, 16],
        "cas": [
            {"nom": "3 notes : 12, 8, 16", "entrees": [3, 12, 8, 16], "nombres": [12], "attendu": "12.0"},
            {"nom": "1 seule note : 15.5", "entrees": [1, 15.5], "nombres": [15.5], "attendu": "15.5"},
            {"nom": "Aucune note", "entrees": [0], "nombres": [], "contient": "aucune note", "attendu": "Aucune note"},
        ],
        "exige": ["for"], "interdit": ["sum"],
    },
    "correction": '<pre>n = int(input("Combien de notes ? "))\ntotal = 0\nfor i in range(n):\n'
                  '    total += float(input("Note ? "))\nif n == 0:\n    print("Aucune note")\nelse:\n    print(total / n)</pre>'
                  "<p>On ne divise jamais par zéro : le cas sans note se traite à part.</p>",
}

EXERCICE_FONCTION = {
    "titre": "La même chose, en fonction",
    "enonce": "<p>Écris <code>moyenne(notes)</code>, qui renvoie la moyenne d'une liste. Une liste vide lève "
              "<code>ValueError</code>.</p>",
    "niveau": 2, "savoir_faire": "fonction",
    "reponse": {
        "type": "programme", "depart": "def moyenne(notes):\n    pass\n",
        "cas": [
            {"nom": "Trois notes", "appel": "moyenne([12, 8, 16])", "vaut": "12", "attendu": "12.0"},
            {"nom": "La liste n'est pas modifiée", "appel": "(lambda t: (moyenne(t), t))([10, 20])",
             "verif": "r[1] == [10, 20]", "attendu": "[10, 20]"},
            {"nom": "Liste vide", "appel": "moyenne([])", "leve": "ValueError", "attendu": "une erreur ValueError"},
        ],
        "exige": ["def"],
    },
    "correction": '<pre>def moyenne(notes):\n    if not notes:\n        raise ValueError("aucune note")\n'
                  "    return sum(notes) / len(notes)</pre>",
}


def manifeste5():
    return {
        "format": 5,
        "parcours": {
            "slug": "demo-python", "titre": "Démonstration de l'atelier Python", "matiere": "Informatique", "cycle": "universite",
            "theme": "Démonstration", "niveau": "Débutant", "couverture": {"symbole": "for n in notes:", "couleur": "#1f5f8b"},
            "description": "Parcours d'essai : écrire un programme Python et le tester dans la leçon.",
        },
        "savoir_faire": [{"cle": "boucle-for", "titre": "Cumuler avec une boucle for"},
                         {"cle": "fonction", "titre": "Écrire une fonction"}],
        "parties": [{"cle": "ateliers", "titre": "Ateliers", "etapes": [
            {"cle": "atelier-python", "titre": "Écrire et tester un programme", "fichier": "etapes/atelier-python.html",
             "duree_min": 20, "savoir_faire": ["boucle-for", "fonction"],
             "exercices": [{"cle": "demo-programme", "fichier": "exercices/demo-programme.json"},
                           {"cle": "demo-fonction", "fichier": "exercices/demo-fonction.json"}]},
        ]}],
    }


def fichiers5():
    return {
        "etapes/atelier-python.html": (
            "<h2>Écrire et tester un programme</h2><p>Écris ton programme, essaie-le, puis teste-le.</p>"
            '<div data-composant="exercice" data-cle="demo-programme"></div>'
            '<div data-composant="exercice" data-cle="demo-fonction"></div>'
        ),
        "exercices/demo-programme.json": json.dumps(EXERCICE_PROGRAMME, ensure_ascii=False, indent=1),
        "exercices/demo-fonction.json": json.dumps(EXERCICE_FONCTION, ensure_ascii=False, indent=1),
    }


def paquet_exemple5() -> bytes:
    return construire_paquet(manifeste5(), fichiers5())
