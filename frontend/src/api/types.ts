import type { NiveauClasse } from '../niveaux'
/** Les formes des réponses de l'API (voir le README du dépôt). */

export type Destination =
  | { type: 'admin' }
  | { type: 'attente' }
  | { type: 'changer_mot_de_passe' }
  | { type: 'double_authentification' }
  | { type: 'prof' }
  | { type: 'groupe'; groupe: string }
  | { type: 'choix_groupe'; groupes: string[] }
  | { type: 'aucun_groupe' }

export interface Utilisateur {
  id: string
  prenom: string
  nom: string
  /** Lot 41b : au moins l'un des deux ; un élève sans téléphone se connecte avec son identifiant (« awa-k7m4 »). */
  telephone: string | null
  identifiant: string | null
  email: string
  statut: 'en_attente' | 'actif' | 'suspendu' | 'archive'
  doit_changer_mot_de_passe: boolean
  est_admin: boolean
  /** Les classes où le compte travaille comme élève (bouton « Espace élève »). */
  classes_eleve: { id: string; nom: string }[]
  /** Le compte enseigne (ou administre) : bouton « Mes classes ». */
  enseigne: boolean
  /** Lot 5 : double authentification active ; requise (TOTP_OBLIGATOIRE) mais pas encore activée. */
  totp_active: boolean
  totp_requis: boolean
}

export interface Session {
  utilisateur: Utilisateur
  destination: Destination
}

export interface Groupe {
  id: string
  nom: string
  cycle: NiveauClasse
  organisation: string
  organisation_nom: string
  annee: number
  annee_libelle: string
  mon_role: 'eleve' | 'prof' | 'admin' | null
  /** Lot 19 : les matières que le compte enseigne dans ce groupe (vide pour un élève). */
  mes_matieres?: string[]
}

export interface Avancement {
  validees: number
  total: number
}

export interface ResumeParcours {
  slug: string
  titre: string
  matiere: string
  description: string
  ouverture: 'tout' | 'progressive'
  version: number
  avancement: Avancement
  // Catalogue « Mes cours » (format 3, lot 13)
  theme: string
  niveau: string
  couverture: { symbole: string; couleur: string }
  nb_parties: number
  nb_etapes: number
  duree_min: number
  reprendre: { cle: string; titre: string; partie: string } | null
  derniere_activite: string | null
  /** Lot 19 : le compte enseigne ce parcours (sa matière, dans ce groupe). */
  enseigne?: boolean
}

export type Acces = 'public' | 'inscrit' | 'premium'
export type Raison = 'premium' | 'pas_encore_ouverte' | null

export interface EtapeSommaire {
  cle: string
  titre: string
  duree_min: number | null
  acces: Acces
  ouverte: boolean
  accessible: boolean
  raison: Raison
  validee: boolean
  /** Ouverte pour les élèves (utile au prof, qui voit tout). */
  ouverte_eleves: boolean
  /** Format 4 : nombre d'exercices suivis ; clé de l'évaluation dont l'étape est le rattrapage. */
  exercices?: number
  rattrapage_de?: string
  /** Lot 28 : la dernière tentative de l'évaluation est sous le seuil et l'étape n'est pas validée. */
  rattrapage_conseille?: boolean
}

export interface PartieSommaire {
  cle: string
  titre: string
  etapes: EtapeSommaire[]
}

export interface Sommaire extends ResumeParcours {
  parties: PartieSommaire[]
}

export interface EtapeLue {
  cle: string
  titre: string
  partie: string
  duree_min: number | null
  acces: Acces
  html: string
  /** Format 4 : graphiques et constructions de l'étape, par clé. */
  figures?: Record<string, { genre: 'graphique' | 'construction'; donnees: unknown }>
  savoir_faire?: string[]
  validee: boolean
  precedente: string | null
  suivante: string | null
}

export interface Membre {
  utilisateur: string
  prenom: string
  nom: string
  role: 'eleve' | 'prof'
  valide_le: string | null
}

export interface TableauProgression {
  etapes: { cle: string; titre: string }[]
  eleves: { utilisateur: string; prenom: string; nom: string; validees: string[]; derniere_activite: string | null }[]
}

export interface CompteEnAttente {
  id: string
  prenom: string
  nom: string
  telephone: string
  email: string
  niveau_declare: string
  etablissement_frequente: string
  telephone_parent: string
  date_joined: string
  demandes: { inscription: string; groupe: string; groupe_nom: string }[]
}

export interface GroupeAdmin {
  id: string
  nom: string
  cycle: Groupe['cycle']
  organisation: string
  annee: number
  code_inscription: string
  inscriptions_ouvertes: boolean
  validation_automatique: boolean
  archive: boolean
  effectif: number
}

export interface ResumeVersion {
  id: string
  parcours: string
  /** Lot 24 : le titre lisible (parcours est le slug). */
  parcours_titre: string
  numero: number
  statut: 'brouillon' | 'publiee' | 'archivee'
  importee_le: string
  publiee_le: string | null
  /** Lot 21 : la relecture a commencé (étape 3). */
  relecture_le?: string | null
  nombre_etapes: number
}

export interface ParcoursCatalogue {
  slug: string
  titre: string
  matiere: string
  cycle: string
  /** Lot 24 : pour la recherche (format 3 ; vides pour les anciens paquets). */
  theme?: string
  niveau?: string
  versions: ResumeVersion[]
  groupes: string[]
}

// --- Lot 47 : suivi de tous les élèves --------------------------------------------------

export type EtatActivite = 'aujourdhui' | 'semaine' | 'inactif' | 'jamais'
export interface LigneSuiviEleve {
  id: string
  prenom: string
  nom: string
  groupe: string
  classes: string[]
  derniere_activite: string | null
  etat: EtatActivite
  parcours: { slug: string; titre: string; validees: number; total: number }[]
  fait: { lecons: number; tests: number; exercices: number; devoirs: number }
  moyenne: number | null
  tendance: 'hausse' | 'baisse' | 'stable' | null
}
export interface SuiviElevesDonnees {
  maintenant: string
  jours: number
  eleves: LigneSuiviEleve[]
  chiffres: { eleves: number; aujourdhui: number; semaine: number; a_relancer: number }
  choix: { classes: { id: string; nom: string }[]; parcours: { slug: string; titre: string }[] }
}
export interface Evenement { quand: string; genre: string; texte: string; parcours: string }
export interface JournalEleveDonnees extends LigneSuiviEleve {
  jours: number
  evenements: Evenement[]
  courbe: PointCourbe[]
  choix: { parcours: { slug: string; titre: string }[] }
}

/** Lot 46 : ce que la suppression d'un parcours effacerait (des nombres). */
export interface BilanSuppression {
  slug: string
  titre: string
  classes: string[]
  perdu: { eleves: number; etapes: number; tests: number; exercices: number; devoirs: number; copies: number; pdf: number }
  titre_exige: boolean
}

// --- Devoirs ---------------------------------------------------------------------------

export type TypeDevoir = 'etape' | 'evaluation' | 'libre' | 'serie'
export type StatutDevoir = 'a_faire' | 'en_retard' | 'rendu' | 'fait' | 'corrige'

export interface Devoir {
  id: string
  groupe: string
  groupe_nom: string
  type: TypeDevoir
  titre: string
  consigne: string
  date_limite: string | null
  note_sur: number
  parcours: string | null
  parcours_titre: string | null
  cle_etape: string | null
  cle_evaluation: string | null
  serie: { id: string; titre: string } | null
  bareme: { intitule: string; points: number }[]
  eleve: string | null
  eleve_nom: string | null
  cree_le: string
  duree_min: number | null
  sujet_masque: boolean
  pieces: PieceJointe[]
}

export interface PieceJointe {
  id: string
  nom: string
  type_mime: string
  taille: number
  url: string
}

export interface EtatDevoir {
  statut: StatutDevoir
  commence_le: string | null
  fin_prevue: string | null
  hors_temps: boolean
  rendu_le: string | null
  note: number | null
  corrige_le: string | null
  score: number | null
  total: number | null
  tentative_terminee_le: string | null
}

export interface PhotoCopie {
  id: string
  taille: number
  url: string
}

export interface Rendu {
  texte: string
  rendu_le: string | null
  note: number | null
  commentaire: string
  correction: string
  corrige_le: string | null
  points_bareme: number[]
  photos: PhotoCopie[]
  photos_correction: PhotoCopie[]
}

export interface DevoirProf extends Devoir {
  effectif: number
  a_corriger: number
  termines: number
  corriges: number
}

export type DevoirEleve = Devoir & EtatDevoir & { vue: 'eleve'; rendu: Rendu | null }

export type SuiviDevoir = Devoir & {
  vue: 'prof'
  eleves: (EtatDevoir & { eleve: string; prenom: string; nom: string })[]
}

export type CopieEleve = EtatDevoir & {
  devoir: Devoir
  eleve: { id: string; prenom: string; nom: string }
  rendu: Rendu | null
}

export interface CopieACorriger {
  devoir: string
  titre: string
  groupe: string
  groupe_nom: string
  eleve: string
  prenom: string
  nom: string
  rendu_le: string
}

export interface EvaluationResume {
  cle: string
  titre: string
  cle_etape: string
  etape_titre: string
  duree_min: number | null
  total: number
}

// --- Séance du jour, carnet d'erreurs, suivi -------------------------------------------------

export interface SeanceDuJour {
  date: string
  devoirs: {
    id: string; titre: string; type: TypeDevoir; date_limite: string | null; duree_min: number | null
    statut: StatutDevoir; commence_le: string | null; pour_aujourd_hui: boolean; sujet_masque: boolean
  }[]
  etapes: {
    parcours: string; parcours_titre: string; cle: string; titre: string; duree_min: number | null
    partie: string; commencee: boolean; rattrapage?: boolean
  }[]
  autres_parcours: number
  revisions: number
  /** Lot 26 : exercices ratés à refaire aujourd'hui. */
  exercices_a_revoir?: number
}

export interface EntreeCarnet {
  id: string
  groupe: string
  question: { enonce: string; choix: string[]; type: string; multiple: boolean }
  evaluation: string
  parcours: string
  parcours_titre: string
  cle_etape: string
  etape_titre: string
  ajoutee_le: string
  a_revoir_le: string
  due: boolean
  revisions: number
  reussites_de_suite: number
  maitrisee_le: string | null
}

export interface Carnet {
  a_revoir: number
  en_cours: number
  maitrisees: number
  entrees: EntreeCarnet[]
}

export interface ReponseCarnet {
  juste: boolean
  bonnes: number[]
  explication: string
  entree: EntreeCarnet
}

export interface LigneSuivi {
  eleve: string
  prenom: string
  nom: string
  devoirs: number
  termines: number
  en_retard: number
  a_corriger: number
  moyenne: number | null
  etapes_validees: number
  etapes_total: number
  carnet_a_revoir: number
  carnet_maitrisees: number
  derniere_activite: string | null
}

export interface FicheEleve extends LigneSuivi {
  telephone: string
  telephone_parent: string
  derniere_connexion: string | null
  liste_devoirs: (EtatDevoir & { id: string; titre: string; type: TypeDevoir; date_limite: string | null; note_sur: number; sur_20: number | null })[]
  evaluations: { titre: string; parcours_titre: string; score: number | null; total: number | null; terminee_le: string; reussie: boolean | null }[]
  progression: { slug: string; titre: string; validees: number; total: number; derniere_ouverture: string | null }[]
}

export interface Bilan {
  jours: number
  texte: string
  telephone_parent: string
  telephone: string
  travaux_faits: number
  travaux_donnes: number
  en_retard: number
  etapes: number
  moyenne: number | null
}

/** Lot 10 : une série d'exercices d'un parcours. */
export interface Serie {
  id: string
  titre: string
  description: string
  cree_le: string
  enonce: string
  corrige: string | null
  corrige_disponible: boolean
  devoir: { id: string; date_limite: string | null } | null
  a_corrige?: boolean
  corrige_publie_le?: string | null
}

/** Lot 10 : une évaluation du chapitre et le meilleur résultat de l'élève. */
export interface EvaluationChapitre {
  cle: string
  titre: string
  role: string
  duree_min: number | null
  cle_etape: string
  etape_titre: string
  accessible: boolean
  tentatives: number
  meilleur: { score: number; total: number; reussie: boolean | null } | null
}

/** Lot 14 : tableaux de bord. */
export interface Indicateur { nom: string; valeur: string; note: string }
export interface TableauEleveDonnees {
  indicateurs: Indicateur[]
  travail: { id: string; titre: string; type: TypeDevoir; duree_min: number | null; date_limite: string | null; statut: StatutDevoir; chapitre: string }[]
  notes: { devoir: string; titre: string; chapitre: string; date: string | null; note: number }[]
  moyenne_classe: number | null
  chapitres: { slug: string; titre: string; pct: number }[]
  points_faibles: { id: string; notion: string; source: string; revisions: number; a_revoir_le: string }[]
  objectif?: ObjectifDonnees
  felicitations?: Felicitation[]
}
/** Lot 16 : objectif de la semaine et félicitations. */
export interface ObjectifDonnees { semaine: string; etapes: number | null; faites: number; atteint: boolean }
export interface Felicitation { type: 'objectif' | 'note' | 'regularite'; texte: string }
/** Lot 16 : un exercice de la banque. */
export interface Exercice {
  id: string
  organisation: number
  notion: string
  titre: string
  difficulte: number
  enonce: string
  corrige: string
  auteur: string
  modifiable: boolean
  modifie_le: string
}
export interface TableauProfDonnees {
  indicateurs: Indicateur[]
  a_corriger: { devoir_id: string; devoir: string; eleve_id: string; eleve: string; initiales: string; rendu_le: string }[]
  resultats: { devoir: string; titre: string; chapitre: string; date: string | null; rendus: string; moyenne: number; min: number; max: number }[]
  questions: { texte: string; source: string; pct: number; reponses: number }[]
  eleves_a_suivre: { eleve: string; nom: string; initiales: string; raisons: string[] }[]
}
export interface AujourdhuiDonnees {
  copies: number
  classes: { id: string; nom: string; copies: number; eleves: number }[]
  decroches: { eleve: string; nom: string; classe: string; groupe: string; derniere_activite: string | null }[]
  questions: QuestionRecue[]
}

/** Lots 50 et 51 : la question d'un élève, avec l'endroit de la leçon dont elle parle, et sa conversation. */
export interface QuestionRecue {
  id: string; groupe: string; classe: string
  /** Absent quand l'élève lit sa propre question. */
  eleve?: string
  parcours: string; parcours_titre: string; cle_etape: string; etape_titre: string
  cible: 'lecon' | 'section' | 'exercice'; cible_titre: string
  texte: string; etat: 'attente' | 'hibou' | 'repondu' | 'compris' | 'close'
  pour_prof: boolean; cree_le: string; active_le: string; non_lus: number
}
export interface MessageFil {
  id: string; auteur: 'eleve' | 'prof' | 'hibou'; texte: string; cree_le: string; fausse: boolean
  pieces: { id: string; type: 'photo' | 'vocal'; duree_s: number | null; url: string }[]
}
export interface QuestionComplete extends QuestionRecue {
  extrait: string; repere: number; lecon_disponible: boolean; messages: MessageFil[]
  hibou: { reflechit: boolean; conseille_prof: boolean; erreur: boolean }
  reponse_exercice: { texte: string; juste: boolean | null; le: string } | null
}
export interface LeconQuestions {
  reperes: { n: number; type: 'section' | 'exercice'; titre: string }[]
  questions: QuestionRecue[]
  hibou: { visible: boolean; raison: string | null; reste: number }
}

/** Lot 15 : séance en direct. */
export interface QuestionEclairVue {
  id: string
  enonce: string
  choix: string[]
  ouverte: boolean
  correction_montree: boolean
  ma_reponse?: number | null
  histogramme?: number[]
  reponses?: number
  bonne?: number | null
}
export interface EtatDirect {
  active: boolean
  id?: string
  parcours?: string
  parcours_titre?: string
  cle_etape?: string
  mode?: 'suivre' | 'libre'
  debut?: string
  question?: QuestionEclairVue | null
  eleves_total?: number
  presents?: number
  sur_l_etape?: number
  eleves?: { id: string; initiales: string; nom: string; etat: 'etape' | 'ailleurs' | 'absent' }[]
  je_ne_comprends_pas?: number
}

/** Lot 6 : un rappel de l'élève. */
export interface Rappel { id: string; type: 'devoir' | 'revision' | 'question'; texte: string; lien: string; cree_le: string; lu: boolean }

// --- Lot 19 : profs affectés à une matière dans une classe ---------------------------------
export interface Affectation { id: string; groupe: string; groupe_nom: string; matiere: number; matiere_nom: string }
export interface ProfAdmin { id: string; prenom: string; nom: string; telephone: string; statut: string; affectations: Affectation[]; mot_de_passe_provisoire?: string }
export interface InvitationProfAdmin { id: string; groupe: string; groupe_nom: string; matiere_nom: string; cree_le: string; expire_le: string; etat: 'active' | 'utilisee' | 'expiree'; utilisee_par: string | null; code?: string }

// --- Lot 20 : bibliothèque (documents par matière et par chapitre) -------------------------
export type TypeRessource = 'serie' | 'fiche' | 'ressource' | 'sujet'
export interface RessourceDoc {
  id: string; type: TypeRessource; titre: string; description: string; examen: string; annee: number | null
  matiere: string; matiere_id: number; parcours: string | null; parcours_titre: string | null
  enonce: string; corrige: string | null; corrige_disponible: boolean; cree_le: string
  // Ce que seul le prof voit
  publiee?: boolean; a_corrige?: boolean; corrige_publie_le?: string | null; modifiable?: boolean; masquee?: boolean; masquee_pour?: string[]
}
export interface MatiereBibliotheque {
  id: number; nom: string; classes: { id: string; nom: string }[]
  chapitres: { slug: string; titre: string; theme: string; documents: number }[]; sans_chapitre: number
}

// --- Lot 21 : publication en quatre étapes, accueil de l'admin ------------------------------
export interface Changements {
  depuis: number
  ajoutees: { cle: string; titre: string }[]
  retirees: { cle: string; titre: string }[]
  modifiees: { cle: string; titre: string }[]
  evaluations_ajoutees: string[]
  evaluations_retirees: string[]
}
export interface TableauAdmin {
  comptes_en_attente: number; demandes_mot_de_passe?: number; eleves: number; eleves_actifs_7j: number; profs: number; classes: number
  parcours_publies: number; versions_a_relire: number
  taches: { nom: string; debut: string | null; statut: string | null }[]
}

/** Lot 25 : un compte d'élève, pour l'admin (Administration › Élèves). */
export interface EleveAdmin {
  id: string
  prenom: string
  nom: string
  telephone: string
  mineur: boolean
  telephone_parent: string
  statut: 'actif' | 'en_attente' | 'suspendu' | 'archive'
  inscrit_le: string
  demande_mot_de_passe: boolean
  classes: { id: string; nom: string; statut: string }[]
}

/** Lot 38 : suivi d'un parcours dans une classe (GET groupes/<id>/parcours/<slug>/suivi/, relu toutes les 15 s). */
export type EtatCase = 'pas_commencee' | 'en_cours' | 'validee' | 'rattrapage'
export interface NoteSuivi { cle: string; titre: string; role: 'entree' | 'sortie' | 'evaluation'; sur_20: number | null; reussie: boolean | null; tentatives: number; le: string }
export interface PointCourbe { le: string; sur_20: number | null; source: string }
export interface LigneSuiviParcours {
  id: string
  prenom: string
  nom: string
  derniere_activite: string | null
  en_ligne: boolean
  validees: number
  cases: Record<string, { etat: EtatCase; notes: NoteSuivi[] }>
  moyenne_tests: number | null
  moyenne_devoirs: number | null
  maitrise: Partial<Record<'pas_commence' | 'en_cours' | 'fragile' | 'acquis', number>>
  courbe: PointCourbe[]
}
export interface SuiviParcoursDonnees {
  maintenant: string
  etapes: { cle: string; titre: string; partie: string; rattrapage: boolean; evaluations: { cle: string; titre: string; role: string }[]; validees: number; moyenne: number | null }[]
  eleves: LigneSuiviParcours[]
  classe: { semaines: { debut: string; moyenne: number | null; etapes_validees: number }[]; moyenne: number | null }
  en_ce_moment: { quand: string; eleve: string; type: string; texte: string }[]
}
