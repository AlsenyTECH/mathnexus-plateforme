"""Lot 19 : un prof est affecté à une matière dans une classe ; l'admin crée son compte ou lui donne un code."""
import copy
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from comptes.models import JournalAudit, Utilisateur
from conftest import MDP, connecter
from contenus.importation import importer_paquet
from contenus.models import Matiere, Rattachement
from contenus.tests.test_paquets_et_lecture import FICHIERS, manifeste, paquet
from organisations.models import Enseignement, Inscription, InvitationProf

pytestmark = pytest.mark.django_db


@pytest.fixture
def deux_matieres(admin, terminale):
    """Terminale : un parcours de maths et un de physique, tous deux en ouverture progressive."""
    maths = importer_paquet(paquet(), par=admin)
    maths.publier()
    m = copy.deepcopy(manifeste())
    m["parcours"].update(slug="cinematique", titre="Cinématique", matiere="Sciences physiques")
    physique = importer_paquet(paquet(m, FICHIERS), par=admin)
    physique.publier()
    for v in (maths, physique):
        Rattachement.objects.create(groupe=terminale, parcours=v.parcours, ouverture="progressive")
    return Matiere.objects.get(nom="Mathématiques"), Matiere.objects.get(nom="Sciences physiques")


@pytest.fixture
def prof_maths(deux_matieres, terminale, creer_eleve):
    return creer_eleve(terminale, role="prof", matieres=[deux_matieres[0]])


def test_le_prof_n_a_de_droits_que_sur_sa_matiere(client_api, terminale, prof_maths, creer_eleve):
    creer_eleve(terminale)
    connecter(client_api, prof_maths)
    base = f"/api/groupes/{terminale.id}"
    # Sa matière : il lit une étape pas encore ouverte, voit la progression, ouvre des étapes.
    assert client_api.get(f"{base}/parcours/nombres-complexes/etapes/calcul/").status_code == 200
    assert client_api.get(f"{base}/parcours/nombres-complexes/progression/").status_code == 200
    assert client_api.post(f"{base}/parcours/nombres-complexes/ouverture/", {"etapes": ["calcul"]}, format="json").status_code == 200
    # Pas sa matière : il est un lecteur comme un autre, sans droit de prof.
    r = client_api.get(f"{base}/parcours/cinematique/etapes/calcul/")
    assert r.status_code == 403 and r.data["raison"] == "pas_encore_ouverte"
    assert client_api.get(f"{base}/parcours/cinematique/progression/").status_code == 404
    assert client_api.post(f"{base}/parcours/cinematique/ouverture/", {"etapes": ["calcul"]}, format="json").status_code == 404
    assert client_api.post(f"{base}/parcours/cinematique/series/", {"titre": "Série"}).status_code == 403
    # Les listes le disent, pour que l'écran du prof ne montre que ses matières.
    enseigne = {p["slug"]: p["enseigne"] for p in client_api.get(f"{base}/parcours/").data}
    assert enseigne == {"nombres-complexes": True, "cinematique": False}
    assert client_api.get(f"{base}/").data["mes_matieres"] == ["Mathématiques"]
    # La classe reste la sienne : il voit ses élèves.
    assert client_api.get(f"{base}/membres/").status_code == 200


def test_l_admin_voit_toutes_les_matieres(client_api, admin, terminale, deux_matieres):
    connecter(client_api, admin)
    base = f"/api/groupes/{terminale.id}"
    assert client_api.get(f"{base}/parcours/cinematique/progression/").status_code == 200
    assert client_api.get(f"{base}/").data["mes_matieres"] == ["Mathématiques", "Sciences physiques"]


def test_un_eleve_ne_gagne_aucun_droit(client_api, terminale, deux_matieres, creer_eleve):
    connecter(client_api, creer_eleve(terminale))
    assert client_api.get(f"/api/groupes/{terminale.id}/parcours/nombres-complexes/progression/").status_code == 404
    assert all(p["enseigne"] is False for p in client_api.get(f"/api/groupes/{terminale.id}/parcours/").data)


def test_l_admin_cree_un_prof_avec_mot_de_passe_provisoire(client_api, admin, terminale, deux_matieres):
    maths, physique = deux_matieres
    connecter(client_api, admin)
    r = client_api.post("/api/admin/profs/", {
        "prenom": "Prof", "nom": "Essai", "telephone": "776001122",
        "affectations": [{"groupe": str(terminale.id), "matiere": physique.id}],
    }, format="json")
    assert r.status_code == 201, r.data
    mdp = r.data["mot_de_passe_provisoire"]
    u = Utilisateur.objects.get(telephone="+221776001122")
    assert u.statut == "actif" and u.doit_changer_mot_de_passe and u.check_password(mdp)
    assert Inscription.objects.get(utilisateur=u, groupe=terminale).role == "prof"
    assert list(Enseignement.objects.filter(utilisateur=u).values_list("matiere__nom", flat=True)) == ["Sciences physiques"]
    assert JournalAudit.objects.filter(action="prof_cree", cible=str(u.id)).exists()
    assert r.data["affectations"][0]["matiere_nom"] == "Sciences physiques"
    # La liste ne redonne jamais le mot de passe.
    liste = client_api.get("/api/admin/profs/").data
    assert [p["telephone"] for p in liste] == ["+221776001122"] and "mot_de_passe_provisoire" not in liste[0]
    # Numéro déjà pris : refusé.
    assert client_api.post("/api/admin/profs/", {"prenom": "A", "nom": "B", "telephone": "776001122",
                                                 "affectations": [{"groupe": str(terminale.id), "matiere": maths.id}]},
                           format="json").status_code == 400


def test_gestion_des_profs_reservee_a_l_admin(client_api, terminale, prof_maths, deux_matieres):
    connecter(client_api, prof_maths)
    assert client_api.get("/api/admin/profs/").status_code == 403
    assert client_api.post("/api/admin/invitations-profs/", {"groupe": str(terminale.id), "matiere": deux_matieres[0].id},
                           format="json").status_code == 403
    assert client_api.post(f"/api/admin/profs/{prof_maths.id}/affectations/",
                           {"groupe": str(terminale.id), "matiere": deux_matieres[1].id}, format="json").status_code == 403


def test_retirer_la_derniere_matiere_retire_la_classe(client_api, admin, terminale, prof_maths, deux_matieres):
    connecter(client_api, admin)
    e = Enseignement.objects.get(utilisateur=prof_maths)
    r = client_api.post(f"/api/admin/profs/{prof_maths.id}/affectations/",
                        {"groupe": str(terminale.id), "matiere": deux_matieres[1].id}, format="json")
    assert r.status_code == 201
    assert client_api.delete(f"/api/admin/profs/{prof_maths.id}/affectations/{e.id}/").status_code == 204
    assert Inscription.objects.filter(utilisateur=prof_maths, groupe=terminale).exists()  # garde la physique
    assert client_api.delete(f"/api/admin/profs/{prof_maths.id}/affectations/{r.data['id']}/").status_code == 204
    assert not Inscription.objects.filter(utilisateur=prof_maths, groupe=terminale).exists()
    connecter(APIClient(), prof_maths)
    c = connecter(APIClient(), prof_maths)
    assert c.get(f"/api/groupes/{terminale.id}/membres/").status_code == 404


def inscription(code, telephone="776002233", **autres):
    return {"prenom": "Prof", "nom": "Invité", "telephone": telephone, "mot_de_passe": MDP, "est_mineur": False,
            "accepte_conditions": True, "code_classe": code, **autres}


def test_code_d_invitation_d_un_prof(client_api, admin, terminale, deux_matieres):
    maths, _ = deux_matieres
    connecter(client_api, admin)
    r = client_api.post("/api/admin/invitations-profs/", {"groupe": str(terminale.id), "matiere": maths.id}, format="json")
    assert r.status_code == 201
    code = r.data["code"]
    assert code.startswith("PROF-")
    # Montré une seule fois : ni la liste ni la base ne le gardent en clair.
    assert "code" not in client_api.get("/api/admin/invitations-profs/").data[0]
    assert not InvitationProf.objects.filter(empreinte=code).exists()

    c = APIClient()
    r = c.post("/api/auth/inscription/", inscription(code.lower()), format="json")
    assert r.status_code == 201, r.data
    u = Utilisateur.objects.get(telephone="+221776002233")
    assert u.statut == "actif"
    assert Inscription.objects.get(utilisateur=u, groupe=terminale).statut == "validee"
    assert list(Enseignement.objects.filter(utilisateur=u).values_list("matiere__nom", flat=True)) == ["Mathématiques"]
    assert r.data["destination"] == {"type": "prof"}
    assert JournalAudit.objects.filter(action="inscription_prof", cible=str(u.id)).exists()
    assert client_api.get("/api/admin/invitations-profs/").data[0]["etat"] == "utilisee"
    # Une seule fois.
    r = APIClient().post("/api/auth/inscription/", inscription(code, telephone="776002244"), format="json")
    assert r.status_code == 400 and "code_classe" in r.data


def test_code_expire_ou_pour_un_mineur_refuse(client_api, admin, terminale, deux_matieres):
    inv, code = InvitationProf.creer(terminale, deux_matieres[0], admin)
    r = APIClient().post("/api/auth/inscription/", inscription(code, est_mineur=True, telephone_parent="776665544"), format="json")
    assert r.status_code == 400 and "est_mineur" in r.data
    inv.expire_le = timezone.now() - timedelta(minutes=1)
    inv.save()
    assert APIClient().post("/api/auth/inscription/", inscription(code), format="json").status_code == 400
    assert not Utilisateur.objects.filter(telephone="+221776002233").exists()
    assert APIClient().post("/api/auth/inscription/", inscription("PROF-XXXX-XXXX"), format="json").status_code == 400


def test_les_profs_existants_gardent_leurs_matieres(terminale, deux_matieres, creer_eleve):
    """La migration 0002 affecte chaque prof déjà inscrit aux matières des parcours de sa classe."""
    import importlib

    from django.apps import apps

    prof = creer_eleve(terminale, role="prof", matieres=[])
    assert not Enseignement.objects.filter(utilisateur=prof).exists()
    module = importlib.import_module("organisations.migrations.0002_enseignements_invitations")
    module.affecter_profs_existants(apps, None)
    assert sorted(Enseignement.objects.filter(utilisateur=prof).values_list("matiere__nom", flat=True)) == [
        "Mathématiques", "Sciences physiques"]
