# Format des paquets de parcours (format 5)

Le moteur de parcours produit, pour chaque parcours, une archive ZIP que la plateforme importe.

```
manifeste.json
etapes/carte.html
etapes/algebrique.html
evaluations/carte-sortie.json      (format 2)
…
```

| Format | Ce qu'il apporte | Accepté |
| --- | --- | --- |
| 1 | manifeste + fragments HTML | oui, sans limite de date |
| 2 | + évaluations en données ([plus bas](#format-2--les-évaluations-en-données)) | oui |
| 3 | + catalogue : `theme` (obligatoire), `niveau`, `couverture` ([plus bas](#format-3--le-catalogue)) | oui |
| 4 | + exercices suivis, graphiques, constructions, savoir-faire | oui |
| 5 | + exercice « programme » : un atelier Python dans la leçon ([plus bas](#format-5--latelier-python-lot-48)) | oui (`FORMAT_ACTUEL`) |

Un paquet au format 1 reste valable tel quel. Le champ `evaluations` n'existe qu'à partir du format 2.

## manifeste.json

```json
{
  "format": 1,
  "parcours": {
    "slug": "nombres-complexes",
    "titre": "Nombres complexes",
    "matiere": "Mathématiques",
    "cycle": "lycee",
    "description": "Tout le chapitre de Terminale S2, sauf les transformations du plan."
  },
  "parties": [
    {
      "cle": "forme-algebrique",
      "titre": "La forme algébrique",
      "etapes": [
        {"cle": "carte", "titre": "La carte d'un exercice de bac", "fichier": "etapes/carte.html",
         "acces": "public", "duree_min": 6}
      ]
    }
  ]
}
```

| Champ | Règle |
| --- | --- |
| `slug`, `cle` | minuscules, chiffres et tirets, 60 caractères au plus ; **stables d'une version à l'autre** : la progression des élèves y est accrochée |
| `cycle` | `lycee`, `prepa` ou `universite` |
| `acces` | `public` (vitrine, sans compte), `inscrit` (tout élève validé de la classe, par défaut), `premium` (offre payante) |
| `duree_min` | entier de 1 à 600, facultatif |
| `fichier` | `etapes/<nom>.html`, présent dans l'archive, UTF-8, 2 Mo au plus |

Limites de l'archive : 25 Mo, 40 Mo décompressée, 1 000 fichiers.

## Les fragments HTML

Un fragment contient le corps de l'étape, sans `<html>`, `<head>` ni `<body>`.
Les formules restent en TeX (`\( … \)`, `\[ … \]`) : l'application les rend.

**Interdits** (le paquet est refusé, avec la liste des lignes en cause) : `<script>`, `<style>`,
`<iframe>`, `<object>`, `<embed>`, `<form>` et les champs de saisie, `<base>`, `<meta>`, `<link>`,
tout attribut `on…` (`onclick`…), `srcdoc`, les URL `javascript:` et `data:` autres que des images.

Les composants interactifs se déclarent par des attributs, et c'est l'application qui les anime :

```html
<div class="graph" data-fig="second-degre"></div>
```

Ainsi, même un paquet modifié par un tiers ne peut pas exécuter de code chez les élèves.

## Format 2 : les évaluations en données

Une évaluation (QCM d'entrée ou de sortie, évaluation chronométrée) n'est plus écrite en HTML :
c'est un fichier JSON `evaluations/<nom>.json`, déclaré par l'étape qui la contient. La plateforme
range les bonnes réponses en base et **ne les envoie au navigateur qu'après la fin de la tentative**
de l'élève ; le score et l'échéance sont calculés par le serveur.

Dans le manifeste, une étape déclare ses évaluations :

```json
{"cle": "carte", "titre": "La carte d'un exercice de bac", "fichier": "etapes/carte.html",
 "evaluations": [{"cle": "carte-sortie", "fichier": "evaluations/carte-sortie.json"}]}
```

Dans le fragment de cette étape, un emplacement marque où l'évaluation s'affiche :

```html
<div data-composant="evaluation" data-cle="carte-sortie"></div>
```

Le fichier `evaluations/carte-sortie.json` :

```json
{
  "titre": "Test de sortie",
  "role": "sortie",
  "consigne": "<p>Réponds, puis termine pour voir la correction.</p>",
  "duree_min": 5,
  "seuil": 2,
  "questions": [
    {"cle": "module", "type": "choix_unique",
     "enonce": "<p>Le module de \\(z = 3 + 4i\\) vaut :</p>",
     "choix": ["\\(5\\)", "\\(7\\)", "\\(25\\)", "\\(\\sqrt{7}\\)"],
     "bonnes": [0], "points": 1,
     "explication": "<p>\\(|z| = \\sqrt{3^2 + 4^2} = 5\\).</p>"},
    {"cle": "reels", "type": "choix_multiple",
     "enonce": "<p>Lesquels sont réels ?</p>",
     "choix": ["\\(i^2\\)", "\\(i^3\\)", "\\((1+i)(1-i)\\)"],
     "bonnes": [0, 2], "points": 2}
  ]
}
```

| Champ | Règle |
| --- | --- |
| `cle` (évaluation, dans le manifeste) | comme une clé d'étape ; **unique dans tout le parcours** et **stable** : les tentatives des élèves y sont accrochées |
| `fichier` | `evaluations/<nom>.json`, présent dans l'archive, UTF-8, 512 Ko au plus |
| emplacement | le fragment de l'étape contient **exactement un** `data-composant="evaluation"` avec ce `data-cle` ; un emplacement sans évaluation déclarée par l'étape est refusé |
| `titre` | obligatoire, 200 caractères au plus |
| `role` | `entree` (test d'entrée), `sortie` (test de sortie), `evaluation` (par défaut) ; informatif pour l'instant |
| `consigne` | HTML facultatif |
| `duree_min` | entier de 1 à 600, facultatif ; présent : l'évaluation est chronométrée et le serveur refuse les réponses après l'échéance |
| `seuil` | points à atteindre pour réussir, facultatif, par quarts de point, au plus le total |
| `questions` | liste non vide, 200 au plus |
| `cle` (question) | comme une clé d'étape, unique dans l'évaluation, **stable** (le temps par question se compare d'une version à l'autre) |
| `type` | `choix_unique` (par défaut) ou `choix_multiple` |
| `enonce` | HTML obligatoire |
| `choix` | 2 à 12 textes HTML |
| `bonnes` | indices des bonnes réponses, **à partir de 0** ; exactement un pour `choix_unique` ; pour `choix_multiple`, au moins un et pas tous |
| `points` | de 0,25 à 100, par quarts de point, 1 par défaut ; une question à choix multiple est notée tout ou rien |
| `explication` | HTML facultatif, montré avec la correction |

Tout champ inconnu est refusé (une faute de frappe comme `bonne` au lieu de `bonnes` ne passe pas).
Les morceaux de HTML (`consigne`, `enonce`, `choix`, `explication`) suivent les mêmes règles que
les fragments ; les formules restent en TeX.

## Import

- Par l'admin connecté : `POST /api/admin/contenus/import/` (champ `paquet`).
- Par le moteur (GitHub Actions) : même route, en-tête `Authorization: Cle-Deploiement <clé>`.
  La plateforme ne garde que l'empreinte SHA-256 de la clé (`CLE_DEPLOIEMENT_SHA256`).

Chaque import crée une nouvelle **version en brouillon**. L'admin la prévisualise, puis la publie :
la version publiée précédente est archivée. Un paquet identique au dernier importé est refusé.


## Format 3 : le catalogue

Trois champs de plus dans `parcours`, pour la page « Mes cours » (chapitres rangés par thème, en cartes) :

```json
"parcours": {
  "slug": "nombres-complexes", "titre": "Nombres complexes", "matiere": "Mathématiques", "cycle": "lycee",
  "theme": "Nombres complexes et géométrie",
  "niveau": "Terminale",
  "couverture": {"symbole": "z = a + ib", "couleur": "#0f6e78"}
}
```

| Champ | Règle |
| --- | --- |
| `theme` | **obligatoire** au format 3, texte de 80 caractères au plus ; les parcours d'un même thème sont rangés ensemble |
| `niveau` | facultatif, 40 caractères au plus (« Terminale », « ECG1 », « M1 ») ; affiché en étiquette sur la carte |
| `couverture` | facultatif ; exactement `symbole` (texte de 1 à 24 caractères, sans `<`, `>` ni `&`) et `couleur` (`#rrggbb`) |

Le symbole est écrit en blanc sur la couleur : une couleur trop claire (contraste inférieur à 4,5:1 avec le blanc)
est refusée. Pas d'image : rien à téléverser ni à servir. Sans couverture, la plateforme en fabrique une (initiales
du titre, couleur de sa palette). Un paquet au format 1 ou 2 réimporté **n'efface pas** le thème, le niveau ni la
couverture posés par une version précédente ou par le catalogue des parcours préchargés (`contenus/catalogue.py`).

## Vidéos (lot 7)

Dans un fragment (tous formats), une vidéo hébergée chez Bunny Stream s'écrit :

```html
<div data-composant="video" data-video="<identifiant Bunny de la vidéo>"></div>
```

L'identifiant est donné par la page « Vidéos » de l'administration. La plateforme remplace l'emplacement par le
lecteur de Bunny, avec un jeton signé à durée limitée, pour les seuls comptes qui voient le parcours ; la vidéo doit
être rattachée à ce parcours. Aucun changement de `FORMAT_ACTUEL` : ce n'est qu'un emplacement `data-*`.

## Format 4 : exercices suivis, graphiques, constructions, savoir-faire (lot 26)

`"format": 4`. Les formats 1 à 3 restent acceptés ; aucun de leurs champs ne change. Nouveautés, toutes facultatives :

```
manifeste.json
  parcours.cycle            + "college" et "elementaire"
  savoir_faire              [{ "cle", "titre" }]  — la plus petite chose qu'on sait faire ou non
  parties[].etapes[]
    savoir_faire            ["cle", …]            — ceux que l'étape travaille
    rattrapage_de           "cle d'évaluation"    — l'étape est le rattrapage de cette évaluation (lot 28)
    graphiques              [{ "cle", "fichier": "graphiques/<nom>.json" }]
    constructions           [{ "cle", "fichier": "constructions/<nom>.json" }]
    exercices               [{ "cle", "fichier": "exercices/<nom>.json" }]
evaluations/*.json          questions[].savoir_faire : "cle" (facultatif)
```

Les clés de graphiques et de constructions sont uniques dans le parcours (un seul espace de noms), celles des
exercices aussi. Fichiers de 64 Ko au plus. Emplacements dans le fragment :

```html
<div data-composant="graphique" data-cle="…"></div>      facultatif (un exercice peut aussi montrer la figure)
<div data-composant="construction" data-cle="…"></div>   facultatif
<div data-composant="exercice" data-cle="…"></div>       exactement un par exercice déclaré
```

### Expressions

Un graphique ne contient jamais de code : ses formules sont des **expressions** lues par un petit analyseur, le
même sur le serveur (`analyser_expression`) et dans le navigateur (`lecteur/expression.ts`).

- opérateurs `+ - * / ^`, parenthèses, nombres à point décimal (`2.5`) ;
- fonctions `sqrt ln exp sin cos tan abs` ; constantes `pi`, `e` ;
- variables : `x` (dans une courbe) et les noms des curseurs ;
- **pas de multiplication implicite** : `2*x`, jamais `2x` ; 200 caractères au plus.

### graphiques/<nom>.json

| Champ | Contenu |
| --- | --- |
| `titre` | texte |
| `fenetre` | `[xmin, xmax, ymin, ymax]` (obligatoire) |
| `curseurs` | 4 au plus : `{nom, min, max, pas, init, etiquette}` ; `nom` = une lettre minuscule, ni `x` ni `e` |
| `courbes` | 6 au plus : `{expr, de, a, couleur, pointille, etiquette}` ; `de` et `a` bornent le tracé |
| `droites` | 8 au plus : `{x}` verticale, `{y}` horizontale ou `{a, b}` pour y = a·x + b |
| `points` | 12 au plus : `{x, y, couleur, etiquette}` ; un point qui n'existe pas est dessiné vide sur l'axe |
| `zones` | 8 au plus : `{de, a, sorte}` avec `sorte` = `permis` ou `interdit` (bandes verticales) |
| `lectures` | 6 au plus : `{etiquette, expr}`, valeurs écrites sous le graphique |
| `tangente` | `{courbe: numéro à partir de 1, en: expression}` |

Couleurs : `encre`, `bleu`, `rouge`, `vert`, `orange`, `violet`. Tout champ inconnu est refusé.

### constructions/<nom>.json (atelier de géométrie, lot 29)

| Champ | Contenu |
| --- | --- |
| `titre`, `consigne` | texte ; HTML contrôlé |
| `fenetre`, `grille` | comme un graphique ; quadrillage affiché par défaut |
| `donnes` | ce qui est déjà dessiné : `{type: "point", nom, x, y}` (nom = une majuscule), `{type: "segment" ou "droite", de, a}`, `{type: "cercle", centre, rayon}` |
| `outils` | parmi `point segment droite cercle perpendiculaire parallele milieu angle` (tous par défaut) |
| `attendus` | 1 à 12 choses à trouver dans la figure de l'élève (voir ci-dessous) |
| `tolerance` | écart accepté, en unités du dessin (0,15 par défaut) |

Attendus : `{type: "segment", de, longueur}` · `{type: "milieu", de, a}` · `{type: "mediatrice", de, a}` ·
`{type: "perpendiculaire" ou "parallele", a: [P, Q], par}` · `{type: "cercle", centre, rayon}` ·
`{type: "angle", sommet, cote, mesure}` (degrés) · `{type: "triangle", cotes: [a, b, c]}`.

### exercices/<nom>.json

| Champ | Contenu |
| --- | --- |
| `titre` | texte (facultatif) |
| `enonce` | HTML contrôlé (obligatoire) |
| `niveau` | 1 application, 2 entraînement, 3 type examen (1 par défaut) |
| `savoir_faire` | clé déclarée dans le manifeste |
| `source` | par exemple « Bac S2 2025, problème, B.1 » |
| `figure` | clé d'un graphique ou d'une construction de la même étape, montré avec l'énoncé |
| `indices` | 3 morceaux de HTML au plus, donnés un par un à la demande |
| `correction` | HTML contrôlé (obligatoire) |
| `reponse` | obligatoire, voir ci-dessous |

```json
{"type": "choix", "choix": [{"texte": "…", "juste": true}, {"texte": "…", "retour": "<p>Tu as oublié…</p>"}]}
{"type": "nombre", "valeur": 2.5, "tolerance": 0.001, "unite": "cm"}
{"type": "redaction", "bareme": [{"intitule": "La condition est écrite", "points": 0.5}]}
{"type": "construction", "construction": "cle-de-la-construction"}
```

- `choix` : 2 à 8 choix, **un seul juste** ; chaque mauvais choix peut porter son `retour` (l'erreur qu'il révèle).
- `nombre` : l'élève peut écrire `2,5` ; juste si l'écart ne dépasse pas `tolerance`.
- `redaction` : l'élève rédige sur sa feuille, ouvre la correction et le barème, puis s'évalue (tout, une partie, rien).
- `construction` : la figure est vérifiée dans le navigateur contre les `attendus`.

**Règle de sécurité** : avant la réponse de l'élève, le serveur n'envoie que l'énoncé, les textes des choix, l'unité
et le nombre d'indices. `juste`, `retour`, `valeur`, `bareme`, `correction` et les indices non demandés restent sur
le serveur (`exercices/tests/test_exercices.py::test_rien_de_la_correction_avant_la_reponse`).

Exemple complet : `python manage.py paquet_exemple --format4 exemple-format4.zip` (`contenus/exemple.py`).

## Format 5 : l'atelier Python (lot 48)

`"format": 5`. Rien ne change dans les formats 1 à 4. Une seule nouveauté : un exercice (`exercices/<nom>.json`, mêmes
champs qu'au format 4) peut avoir une réponse de type `programme`. L'élève écrit du Python dans la leçon, l'exécute, puis
le teste. L'emplacement est celui de tout exercice : `<div data-composant="exercice" data-cle="…"></div>`.

```json
{"type": "programme",
 "depart": "n = int(input(\"Combien de notes ? \"))\n# À toi\n",
 "entrees": [3, 12, 8, 16],
 "cas": [
   {"nom": "3 notes", "entrees": [3, 12, 8, 16], "nombres": [12], "attendu": "12.0"},
   {"nom": "Aucune note", "entrees": [0], "nombres": [], "contient": "aucune note", "attendu": "Aucune note"},
   {"nom": "La fonction", "appel": "moyenne([10, 20])", "vaut": "15", "attendu": "15.0"}
 ],
 "exige": ["for"], "interdit": ["sum"]}
```

| Champ | Contenu |
| --- | --- |
| `depart` | le code affiché au début (facultatif, 20 000 caractères au plus) |
| `entrees` | les valeurs proposées au clavier pour « Exécuter », dans l'ordre des `input` : nombres ou textes d'une ligne, 100 au plus |
| `cas` | 1 à 20 essais lancés par « Tester » (voir ci-dessous) ; `nom` et `attendu` (ce qu'on dit à l'élève) sont obligatoires |
| `exige` | structures que le programme doit contenir : `for while if def return try with class import` |
| `interdit` | 20 noms au plus que le programme ne doit pas utiliser (`sum`, `sorted`, `while`…) |

**Un essai lance le programme entier**, avec ses `entrees` au clavier, et contrôle l'affichage par au moins un de :

- `nombres` : les nombres affichés par `print`, dans l'ordre et sans aucun de plus (écart accepté : un millionième) ;
- `contient` : un texte présent dans l'affichage, sans tenir compte des majuscules ;
- `affiche` : l'affichage exact (espaces de fin de ligne et lignes vides de la fin ignorés).

Le texte des `input("…")` ne compte pas dans l'affichage. Une valeur du clavier non lue fait échouer l'essai.

**Ou un essai appelle une fonction** de l'élève : `appel` (expression Python), contrôlé par exactement un de :

- `vaut` : expression Python de la valeur attendue ;
- `verif` : expression Python vraie, où `r` est le résultat (`"r == (True, 6)"`) ;
- `leve` : nom de l'erreur attendue (`"ValueError"`).

Dans ce cas, le programme est lancé avec les `entrees` de la réponse, dans un espace neuf pour chaque essai.

Le programme corrigé s'écrit dans `correction`, comme pour tout exercice : il reste sur le serveur jusqu'à la réussite de
l'élève, ou jusqu'à ce qu'il demande le corrigé après un premier test (l'exercice revient alors en révision). Les essais,
eux, partent avec l'énoncé, puisque c'est le navigateur qui les lance : ne rien y mettre de secret.

**Où tourne le code.** Jamais sur le serveur. Dans le navigateur, un cadre isolé (`frontend/public/python/cadre.html`) fait
tourner Python 3.12 (Pyodide 0.26.4) sans accès à la page, aux cookies ni au réseau, et arrête un programme après
10 secondes. Bibliothèque standard seulement ; absents : `numpy`, `sqlite3`, `ssl`, `hashlib.scrypt`, `hashlib.pbkdf2_hmac`.

Le banc d'essai est `frontend/src/partages/banc.py`. Le même fichier sert à vérifier les corrigés avant l'envoi :
`rapport(code, cas, exige, interdit, entrees)`.

Exemple complet : `python manage.py paquet_exemple --format5 exemple-format5.zip`.
