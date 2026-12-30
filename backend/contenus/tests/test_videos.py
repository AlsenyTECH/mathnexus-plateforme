"""Lot 7 : vidéos Bunny Stream (désactivées sans réglages) : envoi direct du navigateur à Bunny (signature TUS),
encodage suivi par Celery, lecture par jeton signé à durée limitée, après contrôle des droits."""
import hashlib
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from comptes.models import JournalAudit
from conftest import connecter
from contenus import bunny
from contenus.exemple import paquet_exemple
from contenus.importation import importer_paquet
from contenus.models import Rattachement, Video

pytestmark = pytest.mark.django_db


@pytest.fixture
def configure(settings, monkeypatch):
    settings.BUNNY_BIBLIOTHEQUE = "12345"
    settings.BUNNY_CLE_API = "cle-api-secrete"
    settings.BUNNY_CLE_JETON = "cle-jeton-secrete"
    etats = {"statut": 3}
    monkeypatch.setattr(bunny, "creer_video", lambda titre: "guid-0001")
    monkeypatch.setattr(bunny, "etat_video", lambda guid: {"status": etats["statut"], "length": 312})
    monkeypatch.setattr(bunny, "supprimer_video", lambda guid: None)
    return etats


@pytest.fixture
def parcours(admin, terminale):
    v = importer_paquet(paquet_exemple(), par=admin)
    v.publier()
    Rattachement.objects.create(groupe=terminale, parcours=v.parcours, ouverture=Rattachement.Ouverture.TOUT)
    return v.parcours


def test_sans_reglages_tout_est_desactive(admin, parcours, terminale, creer_eleve):
    r = connecter(APIClient(), admin).post("/api/admin/videos/", {"titre": "Intro", "parcours": parcours.slug}, format="json")
    assert r.status_code == 503
    Video.objects.create(titre="x", parcours=parcours, bunny_id="g", statut=Video.Statut.PRETE)
    eleve = creer_eleve(terminale)
    assert connecter(APIClient(), eleve).get(f"/api/groupes/{terminale.id}/parcours/{parcours.slug}/videos/g/").status_code == 404


def test_envoi_signe_puis_encodage_suivi(configure, admin, parcours):
    client = connecter(APIClient(), admin)
    r = client.post("/api/admin/videos/", {"titre": "Intro", "parcours": parcours.slug}, format="json")
    assert r.status_code == 201, r.data
    envoi = r.data["envoi"]
    attendu = hashlib.sha256(f"12345cle-api-secrete{envoi['expire']}guid-0001".encode()).hexdigest()
    assert envoi["signature"] == attendu and envoi["video_id"] == "guid-0001"
    assert "cle-api-secrete" not in str(r.data)                        # la clé ne quitte jamais le serveur
    assert JournalAudit.objects.filter(action="video_creee").exists()
    video = Video.objects.get()
    client.post(f"/api/admin/videos/{video.id}/envoyee/")
    video.refresh_from_db()
    assert video.statut == Video.Statut.ENCODAGE                       # Bunny encode encore (statut 3)
    configure["statut"] = 4
    from contenus.taches import suivre_encodage
    suivre_encodage(str(video.id))
    video.refresh_from_db()
    assert video.statut == Video.Statut.PRETE and video.duree_s == 312


def test_lecture_par_jeton_signe(configure, parcours, terminale, creer_eleve):
    Video.objects.create(titre="Intro", parcours=parcours, bunny_id="guid-0001", statut=Video.Statut.PRETE)
    eleve = creer_eleve(terminale)
    r = connecter(APIClient(), eleve).get(f"/api/groupes/{terminale.id}/parcours/{parcours.slug}/videos/guid-0001/")
    assert r.status_code == 200
    url = urlparse(r.data["url"])
    q = parse_qs(url.query)
    assert url.netloc == "player.mediadelivery.net" and url.path == "/embed/12345/guid-0001"
    expire = int(q["expires"][0])
    assert 0 < expire - timezone.now().timestamp() <= 4 * 3600
    assert q["token"][0] == hashlib.sha256(f"cle-jeton-secreteguid-0001{expire}".encode()).hexdigest()


def test_la_csp_autorise_le_lecteur_et_l_envoi():
    # Une adresse changée ici sans changer la CSP du site : le navigateur bloquerait la vidéo en production.
    csp = (Path(__file__).resolve().parents[3] / "frontend" / "Caddyfile").read_text(encoding="utf-8")
    lecteur, envoi = urlparse(bunny.LECTEUR), urlparse(bunny.ENVOI_TUS)
    assert f"frame-src 'self' {lecteur.scheme}://{lecteur.netloc};" in csp
    assert f"connect-src 'self' {envoi.scheme}://{envoi.netloc};" in csp


def test_lecture_refusee_hors_classe_ou_video_pas_prete(configure, parcours, terminale, prepa, creer_eleve):
    Video.objects.create(titre="Prête", parcours=parcours, bunny_id="g1", statut=Video.Statut.PRETE)
    Video.objects.create(titre="En cours", parcours=parcours, bunny_id="g2", statut=Video.Statut.ENCODAGE)
    dans = connecter(APIClient(), creer_eleve(terminale))
    dehors = connecter(APIClient(), creer_eleve(prepa))
    base = f"/api/groupes/{terminale.id}/parcours/{parcours.slug}/videos"
    assert dehors.get(f"{base}/g1/").status_code == 404
    assert dans.get(f"{base}/g2/").status_code == 404
    assert dans.get(f"{base}/inconnue/").status_code == 404


def test_gestion_reservee_a_l_admin(configure, parcours, terminale, creer_eleve):
    prof = creer_eleve(terminale, role="prof")
    assert connecter(APIClient(), prof).post("/api/admin/videos/", {"titre": "x"}, format="json").status_code == 403
    assert connecter(APIClient(), prof).get("/api/admin/videos/").status_code == 403


def test_supprimer(configure, admin, parcours):
    v = Video.objects.create(titre="Intro", parcours=parcours, bunny_id="g1", statut=Video.Statut.PRETE)
    assert connecter(APIClient(), admin).delete(f"/api/admin/videos/{v.id}/").status_code == 204
    assert not Video.objects.exists() and JournalAudit.objects.filter(action="video_supprimee").exists()
