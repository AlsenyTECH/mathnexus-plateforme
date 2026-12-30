"""Lot 51 : le hibou connaît la leçon, ne sait pas qui est l'élève, et se tait quand il le doit."""
import json
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from conftest import connecter
from comptes.models import JournalAudit
from devoirs.models import Devoir, Rendu
from evaluations.models import Tentative
from ia import fournisseur, hibou
from ia.models import AccordHibou, AppelHibou
from seances.models import QuestionEleve
from seances.tests.test_conversations import ctx, photo, poser, vocal  # noqa: F401

pytestmark = pytest.mark.django_db


def dit(texte, **plus):
    return {"content": [{"type": "text", "text": texte}], "usage": {"input_tokens": 1000, "output_tokens": 90}, **plus}


@pytest.fixture
def allume(settings, ctx):  # noqa: F811
    settings.HIBOU_ACTIF, settings.IA_CLE, settings.HIBOU_MODELE = True, "cle-d-essai", "modele-d-essai"
    settings.HIBOU_PAR_JOUR, settings.HIBOU_PAR_MOIS = 3, 100
    AccordHibou.objects.create(eleve=ctx["u_eleve"])
    return ctx


@pytest.fixture
def fil(monkeypatch):
    """Remplace le seul endroit qui parle au fournisseur ; `reponses` : ce qu'il renverra, dans l'ordre."""
    etat = {"partis": [], "reponses": []}

    def faux(corps, delai=None):
        etat["partis"].append(corps)
        r = etat["reponses"].pop(0) if etat["reponses"] else dit("Regarde le signe de $x-2$.")
        if isinstance(r, Exception):
            raise r
        return r
    monkeypatch.setattr(fournisseur, "envoyer", faux)
    return etat


def exercice(ctx, cle):  # noqa: F811
    x = ctx["v"].exercices.get(cle=cle)
    return x, next(r["n"] for r in ctx["eleve"].get(ctx["url"]).data["reperes"] if r["titre"] == x.titre)


def test_eteint_par_defaut(ctx, fil):  # noqa: F811
    AccordHibou.objects.create(eleve=ctx["u_eleve"])
    assert ctx["eleve"].get(ctx["url"]).data["hibou"]["visible"] is False
    assert ctx["eleve"].post(ctx["url"], {"texte": "x", "vers": "hibou"}).status_code == 409
    assert fil["partis"] == [] and not QuestionEleve.objects.exists()


def test_sans_accord_rien_ne_part(allume, fil):
    AccordHibou.objects.all().delete()
    r = allume["eleve"].post(allume["url"], {"texte": "x", "vers": "hibou"})
    assert r.status_code == 409 and "parents" in r.data["detail"] and fil["partis"] == []


def test_il_connait_l_endroit_et_repond_sans_deranger_le_prof(allume, fil):
    x, n = exercice(allume, "demo-choix")
    base = f"/api/groupes/{allume['groupe'].id}/parcours/{allume['v'].parcours.slug}/exercices/demo-choix/reponse/"
    allume["eleve"].post(base, {"choix": 0}, format="json")
    q = poser(allume, texte="Je ne vois pas", repere=n, vers="hibou", photos=[photo()])
    assert q["etat"] == "repondu" and q["messages"][1]["auteur"] == "hibou" and "signe" in q["messages"][1]["texte"]
    corps = fil["partis"][0]
    parti = json.dumps(corps, ensure_ascii=False)
    systeme = corps["system"]
    for attendu in (allume["etape"].titre, allume["v"].parcours.titre, x.titre, hibou_texte(x.enonce), hibou_texte(x.correction),
                    hibou_texte(x.reponse["choix"][0]["texte"]), "La leçon entière"):
        assert attendu in systeme
    assert corps["messages"][0]["content"][1]["type"] == "image"
    eleve = allume["u_eleve"]
    for secret in (eleve.prenom, eleve.telephone, str(eleve.id), allume["groupe"].nom, q["id"]):
        assert secret not in parti
    assert hibou_texte(x.correction) not in json.dumps(q, ensure_ascii=False, default=str)
    assert allume["prof"].get("/api/questions/").data["en_attente"] == 0
    assert len(allume["prof"].get("/api/questions/?etat=hibou").data["questions"]) == 1       # mais il peut tout relire
    assert AppelHibou.objects.get().jetons_entree == 1000


def hibou_texte(html):
    from seances.reperes import en_texte
    return en_texte(html)


def test_le_fil_garde_l_ordre_puis_passe_au_prof(allume, fil):
    q = poser(allume, texte="1", vers="hibou")
    url = f"/api/questions/{q['id']}/"
    allume["eleve"].post(url + "messages/", {"texte": "2", "vers": "hibou"})
    assert [m["role"] for m in fil["partis"][1]["messages"]] == ["user", "assistant", "user"]
    d = allume["eleve"].patch(url, {"transmettre": True}, format="json").data
    assert d["etat"] == "attente" and len(d["messages"]) == 4
    recu = allume["prof"].get(url + "?comme=prof").data
    assert len(recu["messages"]) == 4                                                       # tout l'échange arrive
    m = recu["messages"][1]["id"]
    d = allume["prof"].patch(url + "?comme=prof", {"message": m, "fausse": True}, format="json").data
    assert d["messages"][1]["fausse"] and JournalAudit.objects.filter(action="hibou_reponse_signalee").exists()
    assert allume["eleve"].patch(url, {"message": m, "fausse": True}, format="json").status_code == 400
    assert allume["prof"].patch(url + "?comme=prof", {"message": "x", "fausse": True}, format="json").status_code == 400


def test_plafonds(allume, fil, settings):
    codes = [allume["eleve"].post(allume["url"], {"texte": "x", "vers": "hibou"}).status_code for _ in range(4)]
    assert codes == [201, 201, 201, 409] and len(fil["partis"]) == 3
    assert allume["eleve"].post(allume["url"], {"texte": "x"}).status_code == 201             # le prof reste joignable
    settings.HIBOU_PAR_JOUR, settings.HIBOU_PAR_MOIS = 50, 3
    assert "mois" in allume["eleve"].post(allume["url"], {"texte": "x", "vers": "hibou"}).data["detail"]


def test_il_se_tait_pendant_un_test_ou_un_devoir_chronometre(allume, fil):
    refuse = lambda: allume["eleve"].post(allume["url"], {"texte": "x", "vers": "hibou"}).status_code == 409  # noqa: E731
    e = allume["v"].evaluations.first()
    t = Tentative.objects.create(utilisateur=allume["u_eleve"], groupe=allume["groupe"], parcours=allume["v"].parcours, cle_evaluation=e.cle,
                                 evaluation=e, total=1)
    assert refuse()
    Tentative.objects.filter(pk=t.pk).update(commencee_le=timezone.now() - timedelta(hours=3))   # abandonné : plus fermé
    assert not refuse()
    d = Devoir.objects.create(groupe=allume["groupe"], titre="DS", duree_min=60, cree_par=allume["u_prof"])
    r = Rendu.objects.create(devoir=d, eleve=allume["u_eleve"], commence_le=timezone.now())
    assert refuse()
    Rendu.objects.filter(pk=r.pk).update(rendu_le=timezone.now())
    assert not refuse()


@pytest.mark.parametrize("panne", [fournisseur.IAIndisponible("x"), dit("", stop_reason="refusal"), dit("coupé", stop_reason="max_tokens"),
                                   dit("  "), {"erreur": 1}])
def test_une_panne_ne_perd_rien(allume, fil, panne):
    fil["reponses"] = [panne]
    q = poser(allume, texte="Au secours", vers="hibou")
    assert q["hibou"]["erreur"] and len(q["messages"]) == 1
    url = f"/api/questions/{q['id']}/relancer/"
    d = allume["eleve"].post(url).data
    assert not d["hibou"]["erreur"] and d["messages"][1]["auteur"] == "hibou"
    assert allume["eleve"].post(url).status_code == 409


def test_les_marques_conseillent_ou_alertent_le_prof(allume, fil):
    fil["reponses"] = [dit("Demande à ton prof.\n[[PROF]]"), dit("Parle à un adulte.\n[[ALERTE]]")]
    q = poser(allume, vers="hibou")
    assert q["hibou"]["conseille_prof"] and "[[" not in q["messages"][1]["texte"] and q["etat"] == "repondu"
    q = poser(allume, vers="hibou")
    assert q["etat"] == "attente" and "[[" not in q["messages"][1]["texte"]
    assert allume["prof"].get("/api/questions/").data["en_attente"] == 1


def test_pas_de_vocal_pour_le_hibou(allume, fil):
    assert allume["eleve"].post(allume["url"], {"vocal": vocal(), "duree": 3, "vers": "hibou"}).status_code == 400
    assert fil["partis"] == []


def test_trop_tard_et_deux_fois(allume, fil, monkeypatch):
    from ia import taches

    monkeypatch.setattr(taches.repondre_hibou, "delay", lambda *a: None)                     # le worker est arrêté
    q = poser(allume, texte="x", vers="hibou")
    appel = AppelHibou.objects.get()
    assert q["etat"] == "hibou" and q["hibou"]["reflechit"]
    assert allume["eleve"].post(f"/api/questions/{q['id']}/messages/", {"texte": "y", "vers": "hibou"}).status_code == 409
    QuestionEleve.objects.update(hibou_depuis=timezone.now() - timedelta(minutes=5))
    assert allume["eleve"].get(f"/api/questions/{q['id']}/").data["hibou"]["erreur"]
    assert hibou.repondre(q["id"], appel.id) == "trop tard" and fil["partis"] == []
    QuestionEleve.objects.update(hibou_depuis=timezone.now(), hibou_etat="reflechit")
    assert hibou.repondre(q["id"], appel.id) == "répondu" and hibou.repondre(q["id"], appel.id) == "rien à faire"


def test_accord_reserve_a_l_admin(ctx, admin):  # noqa: F811
    url = f"/api/admin/eleves/{ctx['u_eleve'].id}/accord-hibou/"
    assert ctx["prof"].post(url).status_code == ctx["eleve"].post(url).status_code == 403
    a = connecter(APIClient(), admin)
    assert a.post(url).data["accord"] and AccordHibou.objects.get().note_par == admin
    assert a.delete(url).data["accord"] is False
    assert set(JournalAudit.objects.values_list("action", flat=True)) >= {"hibou_accord_note", "hibou_accord_retire"}
