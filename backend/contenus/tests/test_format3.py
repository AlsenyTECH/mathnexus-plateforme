"""Lot 13 : format 3 (thème, niveau, couverture) et catalogue « Mes cours »."""
import copy
import zipfile
from pathlib import Path

import pytest

from conftest import connecter
from contenus.catalogue import CATALOGUE_INITIAL, appliquer_catalogue_initial, couverture_par_defaut
from contenus.importation import importer_paquet
from contenus.models import Parcours, Rattachement
from contenus.paquet import FORMAT_ACTUEL, FORMATS_ACCEPTES, PaquetInvalide, construire_paquet, lire_paquet
from contenus.tests.test_paquets_et_lecture import FICHIERS, manifeste

pytestmark = pytest.mark.django_db


def m3(**parcours):
    m = manifeste()
    m["format"] = 3
    m["parcours"].update({"theme": "Nombres complexes et géométrie", "niveau": "Terminale",
                          "couverture": {"symbole": "z = a + ib", "couleur": "#0f6e78"}})
    m["parcours"].update(parcours)
    return m


def lire(m):
    return lire_paquet(construire_paquet(m, FICHIERS))


def test_format_3_actuel_et_anciens_toujours_acceptes():
    assert FORMAT_ACTUEL == 5 and FORMATS_ACCEPTES == (1, 2, 3, 4, 5)
    lu = lire(m3())
    assert (lu.theme, lu.niveau, lu.couverture) == ("Nombres complexes et géométrie", "Terminale",
                                                     {"symbole": "z = a + ib", "couleur": "#0f6e78"})
    ancien = lire(manifeste())
    assert ancien.format == 1 and ancien.theme == "" and ancien.couverture is None


def test_format_3_exige_un_theme():
    m = m3()
    del m["parcours"]["theme"]
    with pytest.raises(PaquetInvalide, match="parcours.theme"):
        lire(m)


@pytest.mark.parametrize("couverture,attendu", [
    ({"symbole": "z", "couleur": "bleu"}, "couleur"),
    ({"symbole": "z", "couleur": "#ffff00"}, "contraste"),        # texte blanc illisible
    ({"symbole": "<b>z</b>", "couleur": "#0f6e78"}, "symbole"),
    ({"symbole": "x" * 30, "couleur": "#0f6e78"}, "symbole"),
    ({"symbole": "z", "couleur": "#0f6e78", "image": "x.png"}, "inconnu"),
    ("z", "couverture"),
])
def test_couverture_validee(couverture, attendu):
    with pytest.raises(PaquetInvalide, match=attendu):
        lire(m3(couverture=couverture))


def test_import_range_theme_et_couverture_sans_les_effacer_ensuite(admin):
    v = importer_paquet(construire_paquet(m3(), FICHIERS), par=admin)
    p = v.parcours
    assert (p.theme, p.niveau, p.couverture_symbole, p.couverture_couleur) == (
        "Nombres complexes et géométrie", "Terminale", "z = a + ib", "#0f6e78")
    ancien = manifeste()
    ancien["parcours"]["description"] = "nouvelle description"     # paquet différent, format 1
    importer_paquet(construire_paquet(ancien, FICHIERS), par=admin)
    p.refresh_from_db()
    assert p.theme == "Nombres complexes et géométrie" and p.couverture_couleur == "#0f6e78"


def test_catalogue_initial_couvre_les_14_parcours_precharges():
    dossier = Path(__file__).resolve().parents[2] / "contenus_initiaux"
    slugs = set()
    for z in dossier.glob("*.zip"):
        import json
        slugs.add(json.loads(zipfile.ZipFile(z).read("manifeste.json"))["parcours"]["slug"])
    slugs.discard("demo-format-4")   # le parcours d'essai du format 4 porte lui-même son thème et sa couverture
    assert len(slugs) == 14 and slugs <= set(CATALOGUE_INITIAL)
    for valeurs in CATALOGUE_INITIAL.values():
        lire(m3(theme=valeurs["theme"], niveau=valeurs["niveau"],
                couverture={"symbole": valeurs["symbole"], "couleur": valeurs["couleur"]}))  # chaque valeur est valide


def test_catalogue_initial_ne_remplace_pas_un_theme_existant(admin):
    v = importer_paquet(construire_paquet(manifeste(), FICHIERS), par=admin)
    p = v.parcours
    p.slug = "nombres-complexes"
    p.save()
    assert appliquer_catalogue_initial() == 1
    p.refresh_from_db()
    assert p.theme == CATALOGUE_INITIAL["nombres-complexes"]["theme"]
    p.theme = "Choisi par le prof"
    p.save()
    assert appliquer_catalogue_initial() == 0
    p.refresh_from_db()
    assert p.theme == "Choisi par le prof"


def test_couverture_par_defaut_lisible():
    from contenus.paquet import contraste_sur_blanc
    for titre in ("Nombres complexes", "Étude de fonction", "x"):
        c = couverture_par_defaut(titre)
        assert c["symbole"] and contraste_sur_blanc(c["couleur"]) >= 4.5


@pytest.fixture
def classe(admin, terminale):
    v = importer_paquet(construire_paquet(m3(), FICHIERS), par=admin)
    v.publier()
    Rattachement.objects.create(groupe=terminale, parcours=v.parcours, ouverture=Rattachement.Ouverture.TOUT)
    return terminale


def test_mes_cours_donne_la_carte_de_chaque_chapitre(client_api, classe, creer_eleve):
    connecter(client_api, creer_eleve(classe))
    r = client_api.get(f"/api/groupes/{classe.id}/parcours/")
    assert r.status_code == 200
    c = r.data[0]
    assert c["theme"] == "Nombres complexes et géométrie" and c["niveau"] == "Terminale"
    assert c["couverture"] == {"symbole": "z = a + ib", "couleur": "#0f6e78"}
    assert (c["nb_parties"], c["nb_etapes"], c["duree_min"]) == (2, 4, 6)
    assert c["reprendre"]["cle"] == "carte" and c["derniere_activite"] is None


def test_reprendre_la_derniere_etape_lue_puis_la_suivante(client_api, classe, creer_eleve):
    connecter(client_api, creer_eleve(classe))
    base = f"/api/groupes/{classe.id}/parcours/nombres-complexes"
    client_api.get(f"{base}/etapes/calcul/")
    c = client_api.get(f"/api/groupes/{classe.id}/parcours/").data[0]
    assert c["reprendre"] == {"cle": "calcul", "titre": "Calculer", "partie": "La forme algébrique"}
    assert c["derniere_activite"] is not None
    client_api.post(f"{base}/etapes/calcul/valider/")
    c = client_api.get(f"/api/groupes/{classe.id}/parcours/").data[0]
    assert c["reprendre"]["cle"] == "carte"     # première étape accessible pas encore validée


def test_mes_cours_reste_dans_la_classe(client_api, classe, prepa, creer_eleve):
    connecter(client_api, creer_eleve(prepa))
    assert client_api.get(f"/api/groupes/{classe.id}/parcours/").status_code == 404
