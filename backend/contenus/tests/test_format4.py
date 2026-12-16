"""Format 4 : exercices, graphiques et constructions en données, savoir-faire, expressions sans code."""
import copy
import json

import pytest

from contenus.exemple import fichiers4, manifeste4, paquet_exemple4
from contenus.importation import importer_paquet
from contenus.paquet import ExpressionInvalide, PaquetInvalide, analyser_expression, construire_paquet, lire_paquet

pytestmark = pytest.mark.django_db


def refus(manifeste=None, **fichiers_changes):
    """Les problèmes relevés pour un paquet d'exemple modifié."""
    fichiers = fichiers4()
    for nom, contenu in fichiers_changes.items():
        fichiers[nom.replace("__", "/").replace("_json", ".json").replace("_html", ".html")] = contenu
    with pytest.raises(PaquetInvalide) as e:
        lire_paquet(construire_paquet(manifeste or manifeste4(), fichiers))
    return " | ".join(e.value.problemes)


def modifie(nom, changer):
    d = json.loads(fichiers4()[nom])
    changer(d)
    return json.dumps(d)


def test_le_paquet_d_exemple_se_lit_et_s_importe():
    lu = lire_paquet(paquet_exemple4())
    etape = lu.parties[0].etapes[0]
    assert lu.format == 4 and [s["cle"] for s in lu.savoir_faire] == ["domaine-rationnelle", "domaine-racine", "mediatrice"]
    assert [x.reponse["type"] for x in etape.exercices] == ["choix", "nombre", "redaction"]
    assert etape.figures[0].genre == "graphique" and lu.parties[0].etapes[2].rattrapage_de == "demo-partie"
    version = importer_paquet(paquet_exemple4())
    assert version.exercices.count() == 4 and version.figures.count() == 2 and version.savoir_faire.count() == 3
    assert version.etapes.get(cle="domaine-rattrapage").rattrapage_de == "demo-partie"
    assert version.evaluations.get().questions.get(cle="racine").savoir_faire == "domaine-racine"


@pytest.mark.parametrize("texte", ["2x", "__import__('os')", "x.real", "f(x)", "sin x", "1+", "x)", "a*x", "x;1", "lambda: 1",
                                   "x" + "+x" * 150, "(" * 60 + "x" + ")" * 60])
def test_une_expression_n_est_jamais_du_code(texte):
    with pytest.raises(ExpressionInvalide):
        analyser_expression(texte, ["x"])


def test_expressions_permises():
    assert analyser_expression("-x^2", ["x"]) == ("-", ("^", ("v", "x"), ("n", 2.0)))
    for texte in ["sqrt(x^2-4)/(x-3)", "a*sin(x)+pi", "exp(-x)*ln(abs(x))", "2^-1", "e^x"]:
        analyser_expression(texte, ["x", "a"])


def test_un_paquet_ancien_ne_peut_pas_declarer_d_exercice():
    m = manifeste4()
    m["format"] = 3
    texte = refus(m)
    assert "exercices n'existe qu'à partir du format 4" in texte and "savoir_faire n'existe qu'à partir du format 4" in texte


@pytest.mark.parametrize("nom, changer, attendu", [
    ("graphiques/demo-domaine.json", lambda g: g["courbes"][0].update(expr="os.system(x)"), "caractère inattendu"),
    ("graphiques/demo-domaine.json", lambda g: g["courbes"][0].update(expr="y+1"), "nom inconnu « y »"),
    ("graphiques/demo-domaine.json", lambda g: g.update(fenetre=[3, 1, 0, 1]), "fenetre doit être"),
    ("graphiques/demo-domaine.json", lambda g: g["curseurs"][0].update(nom="x"), "lettre minuscule unique"),
    ("graphiques/demo-domaine.json", lambda g: g.update(script="alert(1)"), "champ « script » inconnu"),
    ("exercices/demo-choix.json", lambda x: x["reponse"]["choix"][1].update(juste=True), "exactement un choix doit être juste"),
    ("exercices/demo-choix.json", lambda x: x.update(enonce="<script>alert(1)</script>"), "balise <script> interdite"),
    ("exercices/demo-choix.json", lambda x: x.update(savoir_faire="inconnu"), "savoir_faire « inconnu » non déclaré"),
    ("exercices/demo-choix.json", lambda x: x.update(figure="absente"), "figure « absente » non déclarée"),
    ("exercices/demo-choix.json", lambda x: x.pop("correction"), "correction manquant"),
    ("exercices/demo-nombre.json", lambda x: x["reponse"].update(valeur="2,5"), "reponse.valeur doit être un nombre"),
    ("exercices/demo-redaction.json", lambda x: x["reponse"].update(bareme=[]), "reponse.bareme"),
    ("exercices/demo-construction.json", lambda x: x["reponse"].update(construction="demo-domaine"), "construction « demo-domaine » non déclarée"),
    ("constructions/demo-mediatrice.json", lambda c: c["attendus"][0].update(de="Z"), "point « Z » inconnu"),
    ("constructions/demo-mediatrice.json", lambda c: c.update(outils=["laser"]), "outils doit être"),
    ("constructions/demo-mediatrice.json", lambda c: c.update(attendus=[]), "attendus"),
])
def test_donnees_refusees(nom, changer, attendu):
    fichiers = fichiers4()
    fichiers[nom] = modifie(nom, changer)
    with pytest.raises(PaquetInvalide) as e:
        lire_paquet(construire_paquet(manifeste4(), fichiers))
    assert attendu in " | ".join(e.value.problemes)


def test_emplacements_et_references():
    fichiers = fichiers4()
    fichiers["etapes/domaine-types.html"] = fichiers["etapes/domaine-types.html"].replace(
        '<div data-composant="exercice" data-cle="demo-nombre"></div>', '<div data-composant="graphique" data-cle="fantome"></div>')
    with pytest.raises(PaquetInvalide) as e:
        lire_paquet(construire_paquet(manifeste4(), fichiers))
    texte = " | ".join(e.value.problemes)
    assert "exactement un emplacement" in texte and "emplacement de graphique « fantome »" in texte

    m = copy.deepcopy(manifeste4())
    m["parties"][0]["etapes"][2]["rattrapage_de"] = "nulle-part"
    assert "rattrapage_de « nulle-part » ne désigne aucune évaluation" in refus(m)


def test_le_college_est_un_cycle():
    m = manifeste4()
    m["parcours"]["cycle"] = "college"
    assert lire_paquet(construire_paquet(m, fichiers4())).cycle == "college"
