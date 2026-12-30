"""Lot 50 : le serveur retrouve la partie ou l'exercice dont parle la question."""
import re
import zipfile
from pathlib import Path

import pytest

from seances.reperes import en_texte, reperes

LECON = """<p>Avant.</p>
<h3>Ce que <em>c'est</em></h3><p>Le domaine \\(D_f\\).</p>
<div class="retenir"><h3>Exemple &amp; suite</h3><p>x &lt; 3</p></div>
<h3 class="exos-h">À toi</h3>
<article class="exo"><p class="exo-n">Exercice 1</p><div><p>Énoncé 1</p></div><details><summary>Voir</summary><p>Corrigé 1</p></details></article>
<div data-composant="exercice" data-cle="suivi"></div>
<article class='exo'><p>Sans titre<br>x</p></article><p>Fin.</p>"""


def test_ordre_titres_et_passages():
    r = reperes(LECON, {"suivi": "Le bon intervalle"})
    assert [(x["n"], x["type"], x["titre"]) for x in r] == [
        (1, "section", "Ce que c'est"), (2, "section", "Exemple & suite"), (3, "section", "À toi"),
        (4, "exercice", "Exercice 1"), (5, "exercice", "Le bon intervalle"), (6, "exercice", "Exercice 3")]
    assert r[0]["extrait"].startswith("<h3>Ce que") and "Exemple" not in r[0]["extrait"] and "D_f" in r[0]["extrait"]
    assert "Corrigé 1" in r[3]["extrait"] and "suivi" not in r[3]["extrait"] and r[4]["cle"] == "suivi"
    assert "Fin." not in r[5]["extrait"]


def test_texte_pour_l_ia_garde_les_formules():
    assert en_texte("<h3>A</h3><p>\\(x&lt;3\\)&nbsp;ok</p><script>non</script>") == "A\n\\(x<3\\) ok"
    assert en_texte("<tr><td>a</td><td>b</td></tr>") == "a | b |"


@pytest.mark.parametrize("paquet", sorted(Path(__file__).parents[2].joinpath("contenus_initiaux").glob("*.zip")), ids=lambda p: p.stem)
def test_sur_les_vraies_lecons(paquet):
    """Autant de repères que d'éléments dans la page (le navigateur compte les mêmes), jamais de titre ni de passage vide."""
    vus = 0
    with zipfile.ZipFile(paquet) as z:
        for nom in z.namelist():
            if nom.startswith("etapes/"):
                html = z.read(nom).decode()
                attendus = len(re.findall(r"<h[23][\s>]|class=[\"'](?:[^\"']* )?exo(?: [^\"']*)?[\"']|data-composant=[\"']exercice[\"']", html))
                r = reperes(html)
                assert len(r) == attendus, nom
                assert all(x["titre"].strip() and x["extrait"].strip() for x in r), nom
                vus += len(r)
    assert vus
