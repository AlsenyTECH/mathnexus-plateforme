import { PageJournalEleve, PageSuiviEleves } from './pages/SuiviEleves'
import { lazy, Suspense } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { Cadre, Chargement, Protege } from './composants/communs'
import { HibouFond } from './composants/Hibou'
import { AucuneClasse, Attente, ChoisirClasse, Connexion, Inscription, MotDePasse } from './pages/Entree'
import { FournisseurSession, routePour, useSession } from './session'
import { Guide } from './pages/Guide'

// Chargés à la demande : la page de connexion reste légère sur un téléphone en 3G.
const eleve = () => import('./pages/Eleve')
const prof = () => import('./pages/Prof')
const admin = () => import('./pages/Admin')
const devoirs = () => import('./pages/Devoirs')
const suivi = () => import('./pages/Suivi')
const TableauDeBordClasse = lazy(() => eleve().then((m) => ({ default: m.TableauDeBordClasse })))
const PageChapitre = lazy(() => import('./pages/Chapitre').then((m) => ({ default: m.PageChapitre })))
const LecteurEtape = lazy(() => eleve().then((m) => ({ default: m.LecteurEtape })))
const MesClasses = lazy(() => prof().then((m) => ({ default: m.MesClasses })))
const ClasseProf = lazy(() => prof().then((m) => ({ default: m.ClasseProf })))
const ProgressionProf = lazy(() => prof().then((m) => ({ default: m.ProgressionProf })))
const PageDevoirEleve = lazy(() => devoirs().then((m) => ({ default: m.PageDevoirEleve })))
const SuiviDevoir = lazy(() => devoirs().then((m) => ({ default: m.SuiviDevoir })))
const CorrigerCopie = lazy(() => devoirs().then((m) => ({ default: m.CorrigerCopie })))
const PageTableauEleve = lazy(() => import('./pages/Tableaux').then((m) => ({ default: m.PageTableauEleve })))
const PageSeanceEleve = lazy(() => import('./pages/Direct').then((m) => ({ default: m.PageSeanceEleve })))
const Securite = lazy(() => import('./pages/Securite').then((m) => ({ default: m.Securite })))
const PageProfil = lazy(() => import('./pages/Profil').then((m) => ({ default: m.PageProfil })))
const PageMotDePasse = lazy(() => import('./pages/Profil').then((m) => ({ default: m.PageMotDePasse })))
const PageAffichage = lazy(() => import('./pages/Profil').then((m) => ({ default: m.PageAffichage })))
const PageProgres = lazy(() => import('./pages/Tableaux').then((m) => ({ default: m.PageProgres })))
const FicheHibou = lazy(() => import('./pages/FicheHibou').then((m) => ({ default: m.FicheHibou })))
const Conditions = lazy(() => import('./pages/Conditions').then((m) => ({ default: m.Conditions })))
const PageBanque = lazy(() => import('./pages/Banque').then((m) => ({ default: m.PageBanque })))
const PageSeanceProf = lazy(() => import('./pages/Direct').then((m) => ({ default: m.PageSeanceProf })))
const questions = () => import('./pages/Questions')
const PageMesQuestions = lazy(() => questions().then((m) => ({ default: m.PageMesQuestions })))
const PageQuestionEleve = lazy(() => questions().then((m) => ({ default: m.PageQuestionEleve })))
const PageQuestionsProf = lazy(() => questions().then((m) => ({ default: m.PageQuestionsProf })))
const PageQuestionProf = lazy(() => questions().then((m) => ({ default: m.PageQuestionProf })))
const PageCarnet = lazy(() => suivi().then((m) => ({ default: m.PageCarnet })))
const PageFicheEleve = lazy(() => suivi().then((m) => ({ default: m.PageFicheEleve })))
const AccueilAdmin = lazy(() => admin().then((m) => ({ default: m.AccueilAdmin })))
const Classes = lazy(() => admin().then((m) => ({ default: m.Classes })))
const Contenus = lazy(() => admin().then((m) => ({ default: m.Contenus })))
const Videos = lazy(() => admin().then((m) => ({ default: m.Videos })))
const PageBibliotheque = lazy(() => import('./pages/Bibliotheque').then((m) => ({ default: m.PageBibliotheque })))
const PageProfs = lazy(() => import('./pages/Profs').then((m) => ({ default: m.PageProfs })))
const PageEleves = lazy(() => import('./pages/Eleves').then((m) => ({ default: m.PageEleves })))
const PageMotDePasseOublie = lazy(() => import('./pages/MotDePasseOublie').then((m) => ({ default: m.PageMotDePasseOublie })))
const ApercuVersion = lazy(() => admin().then((m) => ({ default: m.ApercuVersion })))

/** L'accueil envoie chacun là où l'API l'attend. */
function Accueil() {
  const { chargement, session } = useSession()
  if (chargement) return <Chargement />
  return <Navigate to={session ? routePour(session.destination) : '/connexion'} replace />
}

function Introuvable() {
  return (
    <Cadre>
      {/* Lot 35 : le hibou en grand, et un chemin pour repartir. */}
      <section className="banniere introuvable fond-hibou" aria-labelledby="titre-introuvable">
        <HibouFond />
        <h1 id="titre-introuvable" className="cadre-titre">Page introuvable</h1>
        <p className="hibou-parole"><span className="sr-only">Le hibou de MathNexus : </span>Même moi, je ne vois rien ici.</p>
        <p>Cette page n'existe pas, ou elle a changé d'adresse.</p>
        <Link className="btn" to="/">Revenir à l'accueil</Link>
      </section>
    </Cadre>
  )
}

export function Itineraires() {
  return (
    <Suspense fallback={<Chargement />}>
    <Routes>
      <Route path="/" element={<Accueil />} />
      <Route path="/connexion" element={<Connexion />} />
      <Route path="/inscription" element={<Inscription />} />
      <Route path="/guide" element={<Guide />} />
      <Route path="/attente" element={<Protege><Attente /></Protege>} />
      <Route path="/mot-de-passe" element={<Protege><MotDePasse /></Protege>} />
      <Route path="/compte/securite" element={<Protege><Securite /></Protege>} />
      <Route path="/compte/profil" element={<Protege><PageProfil /></Protege>} />
      <Route path="/compte/mot-de-passe" element={<Protege><PageMotDePasse /></Protege>} />
      <Route path="/compte/affichage" element={<Protege><PageAffichage /></Protege>} />
      <Route path="/conditions" element={<Conditions />} />
      <Route path="/guide-hibou" element={<FicheHibou />} />
      <Route path="/choisir" element={<Protege><ChoisirClasse /></Protege>} />
      <Route path="/aucune-classe" element={<Protege><AucuneClasse /></Protege>} />
      <Route path="/classe/:groupe" element={<Protege><TableauDeBordClasse /></Protege>} />
      <Route path="/classe/:groupe/devoirs/:devoir" element={<Protege><PageDevoirEleve /></Protege>} />
      <Route path="/classe/:groupe/tableau" element={<Protege><PageTableauEleve /></Protege>} />
      <Route path="/classe/:groupe/progres" element={<Protege><PageProgres /></Protege>} />
      <Route path="/classe/:groupe/direct" element={<Protege><PageSeanceEleve /></Protege>} />
      <Route path="/classe/:groupe/questions" element={<Protege><PageMesQuestions /></Protege>} />
      <Route path="/classe/:groupe/questions/:question" element={<Protege><PageQuestionEleve /></Protege>} />
      <Route path="/classe/:groupe/carnet" element={<Protege><PageCarnet /></Protege>} />
      <Route path="/classe/:groupe/:slug" element={<Protege><PageChapitre /></Protege>} />
      <Route path="/classe/:groupe/:slug/:cle" element={<Protege><LecteurEtape /></Protege>} />
      <Route path="/prof" element={<Protege><MesClasses /></Protege>} />
      <Route path="/prof/questions" element={<Protege><PageQuestionsProf /></Protege>} />
      <Route path="/prof/questions/:question" element={<Protege><PageQuestionProf /></Protege>} />
      <Route path="/prof/suivi" element={<Protege><PageSuiviEleves /></Protege>} />
      <Route path="/prof/suivi/:eleve" element={<Protege><PageJournalEleve /></Protege>} />
      <Route path="/admin/suivi" element={<Protege role="admin"><PageSuiviEleves /></Protege>} />
      <Route path="/admin/suivi/:eleve" element={<Protege role="admin"><PageJournalEleve /></Protege>} />
      <Route path="/prof/banque" element={<Protege><PageBanque /></Protege>} />
      <Route path="/prof/bibliotheque" element={<Protege><PageBibliotheque /></Protege>} />
      <Route path="/prof/:groupe" element={<Protege><ClasseProf /></Protege>} />
      <Route path="/prof/:groupe/direct" element={<Protege><PageSeanceProf /></Protege>} />
      <Route path="/prof/:groupe/devoirs/:devoir" element={<Protege><SuiviDevoir /></Protege>} />
      <Route path="/prof/:groupe/eleves/:eleve" element={<Protege><PageFicheEleve /></Protege>} />
      <Route path="/prof/:groupe/devoirs/:devoir/:eleve" element={<Protege><CorrigerCopie /></Protege>} />
      <Route path="/prof/:groupe/:slug" element={<Protege><ProgressionProf /></Protege>} />
      <Route path="/admin" element={<Protege role="admin"><AccueilAdmin /></Protege>} />
      <Route path="/admin/classes" element={<Protege role="admin"><Classes /></Protege>} />
      <Route path="/admin/contenus" element={<Protege role="admin"><Contenus /></Protege>} />
      <Route path="/admin/profs" element={<Protege role="admin"><PageProfs /></Protege>} />
      <Route path="/admin/eleves" element={<Protege role="admin"><PageEleves /></Protege>} />
      <Route path="/mot-de-passe-oublie" element={<PageMotDePasseOublie />} />
      <Route path="/admin/videos" element={<Protege role="admin"><Videos /></Protege>} />
      <Route path="/admin/contenus/versions/:version" element={<Protege role="admin"><ApercuVersion /></Protege>} />
      <Route path="*" element={<Introuvable />} />
    </Routes>
    </Suspense>
  )
}

export default function App() {
  return (
    <FournisseurSession>
      <BrowserRouter>
        <Itineraires />
      </BrowserRouter>
    </FournisseurSession>
  )
}
