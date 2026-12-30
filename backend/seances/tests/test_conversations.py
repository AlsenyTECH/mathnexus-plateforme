"""Lot 50 : la question garde son contexte, la conversation se relit, et chacun ne voit que ce qui le concerne."""
from datetime import timedelta

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework.test import APIClient

from comptes.models import Utilisateur
from conftest import connecter
from contenus.exemple import paquet_exemple4
from contenus.importation import importer_paquet
from contenus.models import Matiere, Rattachement
from devoirs.stockage import stockage_prive
from organisations.models import Inscription
from seances.conversations import VOCAL_EFFACE, effacer_vieux_vocaux
from seances.models import MessageQuestion, PieceQuestion, QuestionEleve
from systeme.models import Rappel

pytestmark = pytest.mark.django_db
PNG = (b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
       b"\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82")
WEBM = b"\x1a\x45\xdf\xa3" + bytes(range(100))


def photo(nom="copie.png", octets=PNG):
    return SimpleUploadedFile(nom, octets, content_type="image/png")


def vocal(octets=WEBM):
    return SimpleUploadedFile("vocal.webm", octets, content_type="audio/webm")


@pytest.fixture
def ctx(admin, terminale, creer_eleve):
    v = importer_paquet(paquet_exemple4(), par=admin)
    v.publier()
    Rattachement.objects.create(groupe=terminale, parcours=v.parcours, ouverture=Rattachement.Ouverture.TOUT)
    etape = v.etapes.get(cle="domaine-types")
    prof, eleve = creer_eleve(terminale, role="prof"), creer_eleve(terminale)
    return {"v": v, "etape": etape, "groupe": terminale, "u_prof": prof, "u_eleve": eleve,
            "prof": connecter(APIClient(), prof), "eleve": connecter(APIClient(), eleve),
            "url": f"/api/groupes/{terminale.id}/parcours/{v.parcours.slug}/etapes/{etape.cle}/questions/"}


def poser(ctx, **champs):
    r = ctx["eleve"].post(ctx["url"], champs, format="multipart")
    assert r.status_code == 201, r.data
    return r.data


def test_la_question_porte_la_partie_et_le_passage(ctx):
    lecon = ctx["eleve"].get(ctx["url"]).data
    partie = next(r for r in lecon["reperes"] if r["type"] == "section" and r["titre"] == "À toi")
    q = poser(ctx, texte="Pourquoi ?", repere=partie["n"])
    assert q["cible_titre"] == "À toi" and "<h3>À toi</h3>" in q["extrait"] and q["repere"] == partie["n"]
    recue = ctx["prof"].get("/api/questions/").data["questions"][0]
    assert recue["cible_titre"] == "À toi" and recue["etape_titre"] == ctx["etape"].titre and recue["texte"] == "Pourquoi ?"
    vue = ctx["prof"].get(f"/api/questions/{q['id']}/?comme=prof").data
    assert "À toi" in vue["extrait"] and vue["eleve"].startswith("Élève")


def test_sur_un_exercice_suivi_le_prof_voit_la_reponse_et_jamais_l_eleve_la_correction(ctx):
    x = ctx["v"].exercices.get(cle="demo-choix")
    n = next(r["n"] for r in ctx["eleve"].get(ctx["url"]).data["reperes"] if r["type"] == "exercice" and r["titre"] == x.titre)
    q = poser(ctx, repere=n)
    assert q["extrait"] == x.enonce and x.correction not in str(q) and q["reponse_exercice"] is None
    base = f"/api/groupes/{ctx['groupe'].id}/parcours/{ctx['v'].parcours.slug}/exercices/demo-choix/reponse/"
    assert ctx["eleve"].post(base, {"choix": 0}, format="json").status_code == 201
    vue = ctx["prof"].get(f"/api/questions/{q['id']}/?comme=prof").data
    assert vue["reponse_exercice"]["texte"] == x.reponse["choix"][0]["texte"]


def test_un_repere_inconnu_vaut_pour_toute_la_lecon_et_le_navigateur_n_ecrit_pas_le_contexte(ctx):
    q = poser(ctx, repere=400, extrait="<b>faux cours</b>", cible_titre="Faux")
    assert q["cible"] == "lecon" and q["extrait"] == "" and q["cible_titre"] == ""


def test_la_question_reste_lisible_quand_la_lecon_change(ctx):
    q = poser(ctx, repere=2)
    etape = ctx["etape"]
    etape.html = "<h2>Autre</h2>"
    etape.save()
    d = ctx["eleve"].get(f"/api/questions/{q['id']}/").data
    assert d["extrait"] == q["extrait"] and d["repere"] == 0 and d["lecon_disponible"]


def test_conversation_complete(ctx):
    q = poser(ctx, texte="Je bloque")
    url = f"/api/questions/{q['id']}/"
    assert q["etat"] == "attente"
    assert ctx["prof"].post(url + "messages/?comme=prof", {"texte": ""}).status_code == 400
    assert ctx["prof"].post(url + "messages/?comme=prof", {"texte": "Regarde le signe."}).status_code == 201
    assert ctx["prof"].get("/api/questions/").data == {"questions": [], "en_attente": 0}
    assert len(ctx["prof"].get("/api/questions/?etat=toutes").data["questions"]) == 1       # répondue, jamais perdue
    rappel = Rappel.objects.get(utilisateur=ctx["u_eleve"])
    assert "a répondu" in rappel.texte and rappel.lien == f"/classe/{ctx['groupe'].id}/questions/{q['id']}"
    mes = f"/api/groupes/{ctx['groupe'].id}/mes-questions/"
    assert ctx["eleve"].get(mes + "?compte=1").data == {"total": 1, "non_lues": 1}
    d = ctx["eleve"].get(url).data
    assert d["etat"] == "repondu" and [m["auteur"] for m in d["messages"]] == ["eleve", "prof"]
    assert ctx["eleve"].get(mes + "?compte=1").data["non_lues"] == 0
    rappel.refresh_from_db()
    assert rappel.lu_le
    assert ctx["eleve"].patch(url, {"comprise": True}, format="json").data["etat"] == "compris"
    assert ctx["eleve"].post(url + "messages/", {"texte": "En fait non"}).data["etat"] == "attente"   # il rouvre en écrivant
    assert ctx["prof"].patch(url + "?comme=prof", {"classee": True}, format="json").data["etat"] == "close"
    assert ctx["eleve"].get(mes).data[0]["etat"] == "close"                                  # close, mais toujours là


def test_la_conversation_qui_vient_de_bouger_passe_en_tete(ctx):
    premiere, seconde = poser(ctx, texte="1"), poser(ctx, texte="2")
    mes = f"/api/groupes/{ctx['groupe'].id}/mes-questions/"
    assert [q["id"] for q in ctx["eleve"].get(mes).data] == [seconde["id"], premiere["id"]]
    ctx["prof"].post(f"/api/questions/{premiere['id']}/messages/?comme=prof", {"texte": "Voilà"})
    assert [q["id"] for q in ctx["eleve"].get(mes).data] == [premiere["id"], seconde["id"]]


def test_chacun_ne_voit_que_ce_qui_le_concerne(ctx, prepa, creer_eleve):
    q = poser(ctx, texte="Privé", photos=[photo()])
    url, piece = f"/api/questions/{q['id']}/", q["messages"][0]["pieces"][0]["url"]
    autre_matiere = Matiere.objects.create(nom="Philosophie")
    camarade = connecter(APIClient(), creer_eleve(ctx["groupe"]))
    ailleurs = connecter(APIClient(), creer_eleve(prepa, role="prof"))
    philo = connecter(APIClient(), creer_eleve(ctx["groupe"], role="prof", matieres=[autre_matiere]))
    for qui in (camarade, ailleurs, philo):
        for suffixe in ("", "?comme=prof"):
            assert qui.get(url + suffixe).status_code == 404
            assert qui.patch(url + suffixe, {"classee": True, "comprise": True}, format="json").status_code == 404
            assert qui.post(url + "messages/" + suffixe, {"texte": "x"}).status_code == 404
        assert qui.get(piece).status_code == 404
    assert camarade.get("/api/questions/").status_code == 404
    assert ailleurs.get("/api/questions/?etat=toutes").data["questions"] == philo.get("/api/questions/?etat=toutes").data["questions"] == []
    assert APIClient().get(piece).status_code == 403
    assert ctx["eleve"].get(url + "?comme=prof").status_code == 404                          # un élève ne se dit pas prof
    assert ctx["prof"].get(piece).status_code == ctx["eleve"].get(piece).status_code == 200


def test_plus_dans_la_classe_plus_d_acces(ctx):
    q = poser(ctx)
    Inscription.objects.filter(utilisateur=ctx["u_eleve"]).delete()
    assert ctx["eleve"].get(f"/api/questions/{q['id']}/").status_code == 404


def test_etape_fermee_et_prof(ctx):
    assert ctx["prof"].post(ctx["url"], {"texte": "x"}).status_code == 403
    Rattachement.objects.update(ouverture=Rattachement.Ouverture.PROGRESSIVE)
    assert ctx["eleve"].get(ctx["url"]).status_code == ctx["eleve"].post(ctx["url"], {"texte": "x"}).status_code == 404


def test_l_admin_qui_etudie_dans_sa_classe_pose_ses_questions(ctx, admin):
    client = connecter(APIClient(), admin)
    assert client.post(ctx["url"], {"texte": "x"}).status_code == 403
    Inscription.objects.create(utilisateur=admin, groupe=ctx["groupe"], role="eleve").valider(par=admin)
    q = client.post(ctx["url"], {"texte": "x"}).data
    assert client.get(f"/api/questions/{q['id']}/").status_code == client.get(f"/api/questions/{q['id']}/?comme=prof").status_code == 200


@pytest.mark.parametrize("champs, mot", [
    ({"photos": [photo(octets=b"GIF89a....")]}, "JPEG"), ({"photos": [photo() for _ in range(4)]}, "3 photos"),
    ({"vocal": vocal(b"<html>non</html>"), "duree": 5}, "vocal"), ({"vocal": vocal(), "duree": 300}, "minute"),
    ({"vocal": vocal()}, "Durée"), ({"vocal": vocal(WEBM + b"0" * (2 * 1024 * 1024)), "duree": 5}, "lourd"),
    ({"vocal": vocal(), "duree": "inf"}, "Durée"),
])
def test_pieces_refusees_rien_n_est_ecrit(ctx, champs, mot):
    r = ctx["eleve"].post(ctx["url"], {"texte": "x", **champs}, format="multipart")
    assert r.status_code == 400 and mot in str(r.data)
    assert not QuestionEleve.objects.exists() and not PieceQuestion.objects.exists()


def test_vocal_lu_par_morceaux_pour_l_iphone(ctx):
    q = poser(ctx, vocal=vocal(), duree="12.4")
    p = q["messages"][0]["pieces"][0]
    assert p["type"] == "vocal" and p["duree_s"] == 12
    entier = ctx["prof"].get(p["url"])
    assert entier["Content-Type"] == "audio/webm" and entier["X-Content-Type-Options"] == "nosniff" and entier["Accept-Ranges"] == "bytes"
    assert b"".join(entier.streaming_content) == WEBM
    for demande, attendu, plage in (("bytes=0-1", WEBM[:2], "0-1"), ("bytes=10-", WEBM[10:], "10-103"), ("bytes=-4", WEBM[-4:], "100-103")):
        r = ctx["prof"].get(p["url"], headers={"range": demande})
        assert r.status_code == 206 and r.content == attendu and r["Content-Range"] == f"bytes {plage}/104"
    assert ctx["prof"].get(p["url"], headers={"range": "bytes=900-"}).status_code == 416


def test_limite_d_envois_pour_l_eleve_pas_pour_le_prof(ctx):
    q = poser(ctx)
    url = f"/api/questions/{q['id']}/messages/"
    assert 429 in [ctx["eleve"].post(url, {"texte": "x"}).status_code for _ in range(42)]
    assert {ctx["prof"].post(url + "?comme=prof", {"texte": "x"}).status_code for _ in range(42)} == {201}
    assert 429 in [ctx["eleve"].post(ctx["url"], {}).status_code for _ in range(21)]


def test_supprimer_le_compte_efface_les_fichiers(ctx, django_capture_on_commit_callbacks):
    poser(ctx, photos=[photo()])
    nom = PieceQuestion.objects.get().fichier.name
    assert stockage_prive().exists(nom)
    with django_capture_on_commit_callbacks(execute=True):
        Utilisateur.objects.get(pk=ctx["u_eleve"].pk).delete()
    assert not stockage_prive().exists(nom) and not QuestionEleve.objects.exists()


def test_les_vieux_vocaux_sont_effaces_pas_les_photos(ctx, django_capture_on_commit_callbacks):
    vieille, recente = poser(ctx, vocal=vocal(), duree=5, photos=[photo()]), poser(ctx, vocal=vocal(), duree=5)
    maintenant = timezone.now()
    QuestionEleve.objects.filter(pk=vieille["id"]).update(resolue_le=maintenant - timedelta(days=184))
    QuestionEleve.objects.filter(pk=recente["id"]).update(resolue_le=maintenant - timedelta(days=100))
    nom = PieceQuestion.objects.get(message__question=vieille["id"], type="vocal").fichier.name
    with django_capture_on_commit_callbacks(execute=True):
        assert effacer_vieux_vocaux() == 1
    assert not stockage_prive().exists(nom)
    assert MessageQuestion.objects.get(question=vieille["id"]).texte == VOCAL_EFFACE
    assert set(PieceQuestion.objects.values_list("message__question", "type")) == {
        (QuestionEleve.objects.get(pk=vieille["id"]).pk, "photo"), (QuestionEleve.objects.get(pk=recente["id"]).pk, "vocal")}
    assert effacer_vieux_vocaux(maintenant + timedelta(days=366)) == 1                       # au plus un an


def test_les_anciennes_questions_deviennent_des_conversations(ctx):
    import importlib

    from django.apps import apps

    q = QuestionEleve.objects.create(groupe=ctx["groupe"], parcours=ctx["v"].parcours, cle_etape="domaine-types", eleve=ctx["u_eleve"],
                                     texte="Ancienne", resolue_le=timezone.now())
    importlib.import_module("seances.migrations.0003_premiers_messages").ouvrir_les_conversations(apps, None)
    d = ctx["eleve"].get(f"/api/questions/{q.id}/").data
    assert d["etat"] == "close" and [m["texte"] for m in d["messages"]] == ["Ancienne"]
    assert ctx["prof"].get("/api/questions/").data["en_attente"] == 0
