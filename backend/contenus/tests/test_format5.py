"""Format 5 : l'atelier « programme ». Le serveur lit le code comme un texte et ne l'exécute jamais."""
import copy
import json

import pytest

from contenus.exemple import EXERCICE_FONCTION, EXERCICE_PROGRAMME, fichiers5, manifeste5, paquet_exemple5
from contenus.importation import importer_paquet
from contenus.paquet import PaquetInvalide, construire_paquet, lire_paquet

pytestmark = pytest.mark.django_db


def refus(changer=None, format_=5):
    manifeste, fichiers, x = manifeste5(), fichiers5(), copy.deepcopy(EXERCICE_PROGRAMME)
    manifeste["format"] = format_
    if changer:
        changer(x["reponse"])
    fichiers["exercices/demo-programme.json"] = json.dumps(x)
    with pytest.raises(PaquetInvalide) as e:
        lire_paquet(construire_paquet(manifeste, fichiers))
    return " | ".join(e.value.problemes)


def test_le_paquet_d_exemple_s_importe():
    lu = lire_paquet(paquet_exemple5())
    programme, fonction = lu.parties[0].etapes[0].exercices
    assert lu.format == 5 and programme.reponse["type"] == "programme"
    assert programme.reponse["entrees"] == ["3", "12", "8", "16"]                       # le clavier donne des textes
    assert programme.reponse["depart"] == EXERCICE_PROGRAMME["reponse"]["depart"]        # espaces gardés
    assert fonction.reponse["cas"][-1]["leve"] == EXERCICE_FONCTION["reponse"]["cas"][-1]["leve"] == "ValueError"
    assert importer_paquet(paquet_exemple5()).exercices.filter(type="programme").count() == 2


def test_un_format_4_ne_peut_pas_porter_un_programme():
    assert "« programme » n'existe qu'à partir du format 5" in refus(format_=4)


@pytest.mark.parametrize("changer, message", [
    (lambda r: r.update(cas=[]), "reponse.cas"),
    (lambda r: r.pop("cas"), "reponse.cas"),
    (lambda r: r.update(solution="x"), "solution"),
    (lambda r: r.update(depart="x" * 20_001), "reponse.depart"),
    (lambda r: r.update(depart=3), "reponse.depart"),
    (lambda r: r.update(exige=["pour"]), "reponse.exige"),
    (lambda r: r.update(interdit=["sum()"]), "reponse.interdit"),
    (lambda r: r.update(entrees="3"), "reponse.entrees"),
    (lambda r: r.update(entrees=[True]), "reponse.entrees"),
    (lambda r: r.update(entrees=["a\nb"]), "reponse.entrees"),
    (lambda r: r["cas"][0].pop("nombres"), "il faut un contrôle"),
    (lambda r: r["cas"][0].update(nombres=["12"]), "nombres"),
    (lambda r: r["cas"][0].update(nombre=[12]), "nombre"),
    (lambda r: r["cas"][0].pop("attendu"), "attendu"),
    (lambda r: r["cas"].append({"nom": "f", "attendu": "1", "appel": "f(1)"}), "exactement un de vaut, verif, leve"),
    (lambda r: r["cas"].append({"nom": "f", "attendu": "1", "appel": "f(1)", "vaut": "1", "leve": "ValueError"}), "exactement un"),
    (lambda r: r["cas"].append({"nom": "f", "attendu": "1", "appel": "f(1)", "leve": "Value Error"}), "leve"),
    (lambda r: r["cas"].append({"nom": "f", "attendu": "1", "appel": "f(1)", "vaut": "1", "entrees": [1]}), "entrees"),
])
def test_un_programme_mal_ecrit_est_refuse(changer, message):
    assert message in refus(changer)
