from django.contrib import admin
from django.urls import include, path

from comptes import vues as c
from contenus import vues as ct
from devoirs import vues as dv
from evaluations import vues as ev
from exercices import vues as ex
from ia import vues as ia
from organisations import vues as o
from organisations import vues_eleves as oe
from organisations import vues_profs as op
from ressources import bibliotheque as bi
from progression import vues as pr
from suivi import vues as sv
from suivi import tableaux as tb
from suivi import parcours as sp
from comptes import vues_totp as ct2
from contenus import vues_videos as vv
from suivi import outils as so
from suivi import eleves as sl
from systeme import vues as sy
from ressources import vues as rs
from ressources import banque as bq
from seances import vues as se
from seances import vues_questions as sq

api = [
    # Santé (moniteur de disponibilité) et erreurs du navigateur (lot 1g)
    path("sante/", sy.Sante.as_view()),
    path("erreurs-client/", sy.ErreursClient.as_view()),
    path("mes-rappels/", sy.MesRappels.as_view()),
    path("mes-rappels/<uuid:pk>/lu/", sy.RappelLu.as_view()),
    # Session
    path("auth/csrf/", c.JetonCsrf.as_view()),
    path("auth/session/", c.EtatSession.as_view()),
    path("auth/inscription/", c.Inscription_.as_view()),
    path("auth/connexion/", c.Connexion.as_view()),
    path("auth/deconnexion/", c.Deconnexion.as_view()),
    path("auth/mot-de-passe-oublie/", c.MotDePasseOublie.as_view()),  # lot 25
    path("auth/totp/", ct2.CodeConnexion.as_view()),
    path("moi/deconnecter-autres/", c.DeconnecterAutres.as_view()),  # lot 24
    path("moi/totp/", ct2.EtatTotp.as_view()),
    path("moi/totp/enrolement/", ct2.Enrolement.as_view()),
    path("moi/totp/activer/", ct2.Activer.as_view()),
    path("moi/totp/codes-secours/", ct2.NouveauxCodesSecours.as_view()),
    path("moi/totp/desactiver/", ct2.Desactiver.as_view()),
    # Mon compte
    path("moi/", c.Moi.as_view()),
    path("moi/mot-de-passe/", c.ChangerMotDePasse.as_view()),
    path("moi/groupe-courant/", c.GroupeCourant.as_view()),
    # Groupes, vus par l'élève ou le prof
    path("groupes/", o.MesGroupes.as_view()),
    path("groupes/<uuid:pk>/", o.DetailGroupe.as_view()),
    path("groupes/<uuid:pk>/membres/", o.MembresGroupe.as_view()),
    # Parcours d'un groupe : sommaire, lecture, validation, ouverture, progression
    path("groupes/<uuid:pk>/parcours/", ct.ParcoursDuGroupe.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/", ct.SommaireParcours.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/etapes/<slug:cle>/", ct.LireEtape.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/etapes/<slug:cle>/valider/", pr.ValiderEtape.as_view()),
    # Lot 26 : exercices suivis (format 4)
    path("groupes/<uuid:pk>/parcours/<slug:slug>/etapes/<slug:cle>/exercices/", ex.ExercicesEtape.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/exercices/<slug:cle>/reponse/", ex.RepondreExercice.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/exercices/<slug:cle>/indice/", ex.IndiceExercice.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/exercices/<slug:cle>/auto-evaluation/", ex.AutoEvaluation.as_view()),
    path("groupes/<uuid:pk>/exercices-a-revoir/", ex.ExercicesARevoir.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/maitrise/", ex.MaitriseEleve.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/maitrise-classe/", ex.MaitriseClasse.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/ouverture/", ct.OuvrirEtapes.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/progression/", pr.ProgressionDuGroupe.as_view()),
    # Évaluations (format 2) : les réponses restent sur le serveur jusqu'à la fin de la tentative
    path("groupes/<uuid:pk>/parcours/<slug:slug>/evaluations/<slug:cle>/", ev.DetailEvaluation.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/evaluations/<slug:cle>/tentatives/", ev.CommencerTentative.as_view()),
    path("tentatives/<uuid:tentative_id>/", ev.DetailTentative.as_view()),
    path("tentatives/<uuid:tentative_id>/reponses/<slug:cle>/", ev.Repondre.as_view()),
    path("tentatives/<uuid:tentative_id>/terminer/", ev.Terminer.as_view()),
    # Devoirs : le prof donne du travail et corrige, l'élève rend et lit sa correction
    path("groupes/<uuid:pk>/devoirs/", dv.DevoirsDuGroupe.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/evaluations/", dv.EvaluationsDuParcours.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/videos/<str:guid>/", vv.LectureVideo.as_view()),
    path("devoirs/<uuid:pk>/", dv.DetailDevoir.as_view()),
    path("devoirs/<uuid:pk>/rendu/", dv.RendreDevoir.as_view()),
    path("devoirs/<uuid:pk>/rendu/photos/", dv.PhotosDuRendu.as_view()),
    path("devoirs/<uuid:pk>/eleves/<uuid:eleve_id>/", dv.CopieEleve.as_view()),
    path("devoirs/<uuid:pk>/eleves/<uuid:eleve_id>/photos/", dv.PhotosCorrection.as_view()),
    # Aide à la correction par IA : éteinte par défaut (IA_ACTIVE)
    path("devoirs/<uuid:pk>/eleves/<uuid:eleve_id>/ia/", ia.EtatIA.as_view()),
    path("devoirs/<uuid:pk>/eleves/<uuid:eleve_id>/ia/proposer/", ia.ProposerCorrection.as_view()),
    path("admin/eleves/<uuid:pk>/accord-ia/", ia.AccordEleve.as_view()),
    path("mes-devoirs/", dv.MesDevoirs.as_view()),
    path("a-corriger/", dv.ACorriger.as_view()),
    path("photos/<uuid:pk>/", dv.DetailPhoto.as_view()),
    path("devoirs/<uuid:pk>/commencer/", dv.CommencerDevoir.as_view()),
    path("devoirs/<uuid:pk>/sujet/", dv.SujetDuDevoir.as_view()),
    path("pieces/<uuid:pk>/", dv.DetailPiece.as_view()),
    path("mes-commentaires/", dv.MesCommentaires.as_view()),
    # Carnet d'erreurs, séance du jour, suivi
    path("carnet/", ev.Carnet.as_view()),
    path("carnet/<uuid:pk>/repondre/", ev.RepondreCarnet.as_view()),
    path("groupes/<uuid:pk>/seance/", sv.SeanceDuJour.as_view()),
    # Tableaux de bord (lot 14)
    path("tableau-eleve/", tb.TableauEleve.as_view()),
    path("groupes/<uuid:pk>/tableau-prof/", tb.TableauProf.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/suivi/", sp.SuiviParcours.as_view()),
    path("suivi-eleves/", sl.SuiviEleves.as_view()),  # lot 47
    path("suivi-eleves/<uuid:pk>/", sl.JournalEleve.as_view()),
    path("aujourdhui/", tb.Aujourdhui.as_view()),
    path("groupes/<uuid:pk>/notes/<str:type>/", so.ExporterNotes.as_view()),
    path("groupes/<uuid:pk>/objectif/", so.ObjectifSemaine.as_view()),
    path("banque/", bq.Banque.as_view()),
    path("banque/notions/", bq.NotionsBanque.as_view()),
    path("banque/<uuid:pk>/", bq.DetailExercice.as_view()),
    path("groupes/<uuid:pk>/suivi/", sv.TableauDeClasse.as_view()),
    path("groupes/<uuid:pk>/eleves/<uuid:eleve_id>/", sv.FicheEleve.as_view()),
    path("groupes/<uuid:pk>/eleves/<uuid:eleve_id>/bilan/", sv.BilanParent.as_view()),
    # Séries d'exercices d'un parcours (lot 10)
    path("groupes/<uuid:pk>/parcours/<slug:slug>/series/", rs.SeriesDuParcours.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/evaluations-chapitre/", ev.EvaluationsDuChapitre.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/diagnostic/", ev.Diagnostic.as_view()),
    path("series/<uuid:pk>/", rs.DetailSerie.as_view()),
    path("groupes/<uuid:pk>/ressources/", bi.RessourcesDeLaClasse.as_view()),
    path("ressources/<uuid:pk>/enonce/", bi.EnonceRessource.as_view()),
    path("ressources/<uuid:pk>/corrige/", bi.CorrigeRessource.as_view()),
    path("bibliotheque/", bi.Bibliotheque.as_view()),
    path("bibliotheque/ressources/", bi.RessourcesBibliotheque.as_view()),
    path("bibliotheque/ressources/<uuid:pk>/", bi.DetailRessource.as_view()),
    path("series/<uuid:pk>/enonce/", rs.EnonceSerie.as_view()),
    path("series/<uuid:pk>/corrige/", rs.CorrigeSerie.as_view()),
    # Séance en direct et « Je ne comprends pas » (lot 15)
    path("groupes/<uuid:pk>/direct/", se.Direct.as_view()),
    path("groupes/<uuid:pk>/direct/questions/", se.QuestionsDirect.as_view()),
    path("direct/questions/<uuid:qid>/", se.DetailQuestionDirect.as_view()),
    path("direct/questions/<uuid:qid>/reponse/", se.RepondreDirect.as_view()),
    path("groupes/<uuid:pk>/parcours/<slug:slug>/etapes/<slug:cle>/je-ne-comprends-pas/", se.JeNeComprendsPas.as_view()),
    path("groupes/<uuid:pk>/questions-eleves/", se.QuestionsEleves.as_view()),
    path("questions-eleves/<uuid:pk>/", se.DetailQuestionEleve.as_view()),
    # Lots 50 et 51 : la question dans son contexte, la conversation avec le prof ou le hibou
    path("groupes/<uuid:pk>/parcours/<slug:slug>/etapes/<slug:cle>/questions/", sq.QuestionsDeLaLecon.as_view()),
    path("groupes/<uuid:pk>/mes-questions/", sq.MesQuestions.as_view()),
    path("questions/", sq.QuestionsRecues.as_view()),
    path("questions/<uuid:pk>/", sq.DetailQuestion.as_view()),
    path("questions/<uuid:pk>/messages/", sq.MessagesQuestion.as_view()),
    path("questions/<uuid:pk>/relancer/", sq.RelancerHibou.as_view()),
    path("pieces-question/<uuid:pk>/", sq.DetailPieceQuestion.as_view()),
    path("admin/eleves/<uuid:pk>/accord-hibou/", ia.AccordHibouEleve.as_view()),
    # Vitrine publique
    path("public/parcours/<slug:slug>/etapes/<slug:cle>/", ct.EtapePublique.as_view()),
    # Administration
    path("admin/comptes-en-attente/", c.ComptesEnAttente.as_view()),
    path("admin/comptes/<uuid:pk>/valider/", c.ValiderCompte.as_view()),
    path("admin/comptes/<uuid:pk>/refuser/", c.RefuserCompte.as_view()),
    path("admin/comptes/<uuid:pk>/suspendre/", c.SuspendreCompte.as_view()),
    path("admin/comptes/<uuid:pk>/reactiver/", c.ReactiverCompte.as_view()),
    path("admin/comptes/<uuid:pk>/reinitialiser-mot-de-passe/", c.ReinitialiserMotDePasse.as_view()),
    path("admin/referentiel/", o.Referentiel.as_view()),
    path("admin/groupes/", o.GroupesAdmin.as_view()),
    path("admin/groupes/<uuid:pk>/", o.GroupeAdmin.as_view()),
    path("admin/groupes/<uuid:pk>/regenerer-code/", o.RegenererCode.as_view()),
    path("admin/groupes/<uuid:pk>/dupliquer/", o.DupliquerGroupe.as_view()),
    path("admin/groupes/<uuid:pk>/importer/", o.ImporterEleves.as_view()),
    path("admin/groupes/<uuid:pk>/profs/", o.AjouterProf.as_view()),
    path("admin/matieres/", op.MatieresAdmin.as_view()),
    path("admin/eleves/", oe.ElevesAdmin.as_view()),  # lot 25
    path("admin/eleves/<uuid:pk>/", oe.EleveAdmin.as_view()),
    path("admin/eleves/<uuid:pk>/archiver/", oe.ArchiverEleve.as_view()),
    path("admin/eleves/<uuid:pk>/desarchiver/", oe.DesarchiverEleve.as_view()),
    path("admin/eleves/<uuid:pk>/classes/", oe.ClassesEleve.as_view()),
    path("admin/eleves/<uuid:pk>/classes/<uuid:groupe>/", oe.ClasseEleve.as_view()),
    path("admin/profs/", op.ProfsAdmin.as_view()),
    path("admin/profs/<uuid:pk>/affectations/", op.AffectationsProf.as_view()),
    path("admin/profs/<uuid:pk>/affectations/<uuid:affectation>/", op.AffectationProf.as_view()),
    path("admin/invitations-profs/", op.InvitationsProfs.as_view()),
    path("admin/invitations-profs/<uuid:pk>/", op.InvitationProfAdmin.as_view()),
    path("admin/groupes/<uuid:pk>/parcours/", ct.RattacherParcours.as_view()),
    path("admin/groupes/<uuid:pk>/parcours/<slug:slug>/", ct.DetacherParcours.as_view()),
    path("admin/contenus/import/", ct.ImporterPaquet.as_view()),
    path("admin/videos/", vv.VideosAdmin.as_view()),
    path("admin/videos/<uuid:pk>/", vv.DetailVideoAdmin.as_view()),
    path("admin/videos/<uuid:pk>/envoyee/", vv.VideoEnvoyee.as_view()),
    path("admin/contenus/parcours/", ct.ParcoursAdmin.as_view()),
    path("admin/contenus/parcours/<slug:slug>/", ct.UnParcoursAdmin.as_view()),
    path("admin/contenus/versions/<uuid:pk>/", ct.VersionAdmin.as_view()),
    path("admin/contenus/versions/<uuid:pk>/etapes/<slug:cle>/", ct.EtapeVersionAdmin.as_view()),
    path("admin/contenus/versions/<uuid:pk>/couverture/", ct.CouvertureVersion.as_view()),
    path("admin/contenus/versions/<uuid:pk>/publier/", ct.PublierVersion.as_view()),
    path("admin/contenus/versions/<uuid:pk>/relecture/", ct.RelireVersion.as_view()),
    path("admin/tableau/", sy.TableauAdmin.as_view()),
    path("admin/contenus/versions/<uuid:pk>/evaluations/<slug:cle>/", ct.EvaluationVersionAdmin.as_view()),
]

urlpatterns = [
    path("gestion/", admin.site.urls),  # l'admin Django, hors du chemin /admin trop connu
    path("api/", include(api)),
]
