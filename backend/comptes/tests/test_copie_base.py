"""Lot 1f : copie d'une base par exporter_base | importer_base --remplacer (de Vercel vers le serveur au lot 1f ;
utile aussi pour un futur changement de serveur).

Aller-retour complet : mêmes lignes, mêmes identifiants ; la base d'arrivée est entièrement remplacée ; une erreur
pendant l'import ne change rien (une seule transaction). Les fichiers (volume) voyagent à part : verifier_fichiers.
"""
import io
import json

import pytest
from django.contrib.auth.models import Group, Permission
from django.core.management import call_command
from django.core.management.base import CommandError

from django.core.files.base import ContentFile

from comptes.bilan import compter
from comptes.models import JournalAudit, Utilisateur
from devoirs.models import Devoir, PieceJointe, Photo, Rendu
from devoirs.stockage import stockage_prive
from organisations.models import Groupe

pytestmark = pytest.mark.django_db(transaction=True)

PHOTO = b"\xff\xd8\xff\xe0" + b"\x00\x10JFIF\x00" + b"z" * 200 + b"\xff\xd9"


@pytest.fixture
def base_vercel(organisation, annee, admin, creer_eleve, settings):
    """Une base en service : pilote, un élève, un devoir rendu avec une photo et un sujet sur le disque."""
    call_command("preparer_pilote", stdout=io.StringIO())
    prepa = Groupe.objects.get(nom="Parcours prépa")
    eleve = creer_eleve(prepa, telephone="779990011")
    devoir = Devoir.objects.create(groupe=prepa, cree_par=admin, titre="Devoir 1")
    rendu = Rendu.objects.create(devoir=devoir, eleve=eleve, texte="Ma réponse")
    stockage = stockage_prive()
    Photo.objects.create(rendu=rendu, type_mime="image/jpeg", taille=len(PHOTO),
                         fichier=stockage.save("copies/a", ContentFile(PHOTO)))
    PieceJointe.objects.create(devoir=devoir, nom="td.pdf", type_mime="application/pdf", taille=9,
                               fichier=stockage.save("sujets/b", ContentFile(b"%PDF-1.4\n")))
    JournalAudit.noter(None, "connexion", cible=eleve.pk)
    profs = Group.objects.create(name="Profs")
    profs.permissions.add(Permission.objects.get(codename="view_devoir"))
    return {"eleve": eleve, "rendu": rendu}


def exporter():
    sortie = io.StringIO()
    call_command("exporter_base", stdout=sortie)
    return sortie.getvalue()


def importer(tmp_path, contenu, *args):
    chemin = tmp_path / "base.json"
    chemin.write_text(contenu, encoding="utf-8")
    call_command("importer_base", str(chemin), *args, stdout=io.StringIO())


def test_aller_retour_complet(base_vercel, tmp_path):
    avant, export = compter(), exporter()
    assert not any(o["model"] in ("contenttypes.contenttype", "sessions.session", "auth.permission")
                   for o in json.loads(export))
    Utilisateur.objects.create_user("776660000", "Mot-de-passe-1", prenom="Essai", nom="Serveur")  # à effacer

    importer(tmp_path, export, "--remplacer")

    apres = compter()
    assert apres.pop("comptes.journalaudit") == avant.pop("comptes.journalaudit") + 1
    assert apres == avant
    assert JournalAudit.objects.filter(action="base_remplacee_par_import").count() == 1
    assert not Utilisateur.objects.filter(telephone="+221776660000").exists()
    assert Utilisateur.objects.get(pk=base_vercel["eleve"].pk).telephone == "+221779990011"
    assert Photo.objects.get(rendu_id=base_vercel["rendu"].pk).fichier.read() == PHOTO
    assert Group.objects.get(name="Profs").permissions.filter(codename="view_devoir").exists()
    assert Utilisateur.objects.get(pk=base_vercel["eleve"].pk).check_password("Cahier-quadrille-2026")


def test_refuse_sans_remplacer(base_vercel, tmp_path):
    with pytest.raises(CommandError, match="--remplacer"):
        importer(tmp_path, exporter())


def test_un_export_illisible_ne_change_rien(base_vercel, tmp_path):
    avant = compter()
    with pytest.raises(CommandError, match="illisible"):
        importer(tmp_path, "<html>erreur</html>", "--remplacer")
    assert compter() == avant


def test_une_erreur_pendant_l_import_ne_change_rien(base_vercel, tmp_path):
    avant = compter()
    objets = json.loads(exporter())
    objets.append({"model": "devoirs.rendu", "pk": "00000000-0000-0000-0000-000000000001",
                   "fields": {"devoir": "00000000-0000-0000-0000-00000000dead", "eleve": ["+221779990011"]}})
    with pytest.raises(Exception):
        importer(tmp_path, json.dumps(objets), "--remplacer")
    assert compter() == avant


def test_apres_la_copie_chaque_ligne_retrouve_son_fichier(base_vercel, tmp_path):
    importer(tmp_path, exporter(), "--remplacer")
    sortie = io.StringIO()
    call_command("verifier_fichiers", stdout=sortie)
    assert "2 fichier(s) vérifié(s)." in sortie.getvalue()
