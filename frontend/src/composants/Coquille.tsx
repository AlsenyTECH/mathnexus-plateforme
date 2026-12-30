/**
 * La coquille de l'application (lot 18) : barre latérale fixe sur ordinateur (elle reste en place quand la page
 * défile), onglets en bas de l'écran sur téléphone, en-tête léger. Les liens viennent de navigation.ts.
 * Sans session (connexion, inscription, guide) : une page d'accueil avec un grand dessin, sans menu.
 */
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useSession } from '../session'
import { classeCourante, classeDeLAdresse, espaceDe, espacesPour, liensPour, lienActif, NOMS_ESPACES, type Espace, type Icone } from '../navigation'
import { Decor } from './Decor'
import { SymboleMathNexus } from './Logo'
import { ReglagesAffichage } from './communs'

// Chargé à la demande (lot 15) : le bandeau « En direct » interroge le serveur toutes les 15 s dans une classe.
const BandeauDirectDiffere = lazy(() => import('../pages/Direct').then((m) => ({ default: m.BandeauDirect })))

const TRACES: Record<Icone | 'devoir' | 'progres' | 'photo' | 'micro' | 'suivant' | 'precedent' | 'affichage' | 'cle' | 'menu' | 'guide' | 'sortie' | 'fermer' | 'echanger', string> = {
  accueil: 'M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5.5h4V20',
  cours: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20M8 7.5h8M8 11h6',
  carnet: 'M20 12a8 8 0 1 1-2.5-5.8M20 3v5h-5',
  moi: 'M20 21v-1a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v1M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  classes: 'M3 21V8l9-5 9 5v13M8 21v-7h8v7M3 21h18',
  banque: 'M4 4h16v4H4zM4 10h16v4H4zM4 16h16v4H4z',
  comptes: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M21 19v-1a4 4 0 0 0-3-3.9M16 3.1a3.5 3.5 0 0 1 0 6.8',
  parcours: 'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6M18 9a9 9 0 0 1-9 9',
  videos: 'M3 6h13v12H3zM16 10l5-3v10l-5-3',
  securite: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
  profil: 'M20 21v-1a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v1M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  aujourdhui: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4',
  bibliotheque: 'M4 4h4v16H4zM10 4h4v16h-4zM16 5l3.5-1 3 15.5-3.5 1z',
  suivi: 'M3 12h4l3-8 4 16 3-8h4',
  devoir: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7',
  progres: 'M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6',
  suivant: 'm9 5 7 7-7 7',
  precedent: 'm15 5-7 7 7 7',
  affichage: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  cle: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  question: 'M4 5h16v11H9l-5 4zM9.8 8.6a2.3 2.3 0 1 1 3.2 2.1c-.6.3-1 .7-1 1.3M12 13.9h.01',
  photo: 'M4 7h4l2-3h4l2 3h4v13H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  micro: 'M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 0 0-7 0v5A3.5 3.5 0 0 0 12 15M5 11.5a7 7 0 0 0 14 0M12 18.5V22',
  menu: 'M4 7h16M4 12h16M4 17h16',
  guide: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01',
  sortie: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  fermer: 'M6 6l12 12M18 6 6 18',
  echanger: 'M7 7h13l-3-3M17 17H4l3 3',
}

export function Pictogramme({ nom, taille = 20 }: { nom: keyof typeof TRACES; taille?: number }) {
  return (
    <svg width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={TRACES[nom]} />
    </svg>
  )
}

const initiales = (prenom?: string, nom?: string) => `${(prenom ?? '')[0] ?? ''}${(nom ?? '')[0] ?? ''}`.toUpperCase()

export function Marque({ clair = false }: { clair?: boolean }) {
  return (
    <Link to="/" className={`marque${clair ? ' claire' : ''}`} aria-label="MathNexus, accueil">
      <span className="marque-logo" aria-hidden="true"><SymboleMathNexus taille={26} /></span>
      <span className="marque-nom">MathNexus</span>
    </Link>
  )
}

/** Pages sans session : connexion, inscription, guide. */
function CadreAccueil({ children, titre }: { children: ReactNode; titre?: string }) {
  return (
    <div className="accueil-public">
      <div className="accueil-public-decor" aria-hidden="true"><Decor /></div>
      <header className="accueil-public-haut">
        <Marque clair />
        <ReglagesAffichage />
      </header>
      <main id="contenu" className="accueil-public-contenu">
        {titre && <h1 className="cadre-titre">{titre}</h1>}
        {children}
      </main>
    </div>
  )
}

export function Coquille({ children, titre }: { children: ReactNode; titre?: string }) {
  const { session, deconnecter } = useSession()
  const lieu = useLocation()
  const [params] = useSearchParams()
  // Le menu du téléphone est ouvert « sur » une adresse : changer de page le referme, sans effet à synchroniser.
  const [ouvertSur, setOuvertSur] = useState<string | null>(null)
  const ouvert = ouvertSur === lieu.pathname
  const setOuvert = (o: boolean) => setOuvertSur(o ? lieu.pathname : null)
  useEffect(() => {
    if (!ouvert) return
    const touche = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && setOuvertSur(null)
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [ouvert])

  const u = session?.utilisateur
  if (!u) return <CadreAccueil titre={titre}>{children}</CadreAccueil>

  const chemin = lieu.pathname
  let espace: Espace = espaceDe(chemin, u, params.get('vue') === 'eleve')
  // Pages du compte (sécurité…) : on garde le menu de l'espace habituel.
  const espaceMenu: Espace = espace === 'compte' ? (u.est_admin ? 'admin' : u.enseigne ? 'prof' : 'eleve') : espace
  if (espace === 'compte') espace = espaceMenu
  // Lot 40 : un compte seulement élève a le menu le plus simple possible : quatre liens, pas de « Plus », pas de
  // bouton « Affichage » (tout est dans « Moi »). Les comptes à plusieurs espaces gardent le menu complet.
  const simple = !u.est_admin && !u.enseigne
  const liens = liensPour(espaceMenu, chemin, classeCourante(session))
  const actif = lienActif(liens, chemin)
  const choix = espacesPour(u)
  const classe = classeDeLAdresse(chemin)
  const plusieursClasses = espace === 'eleve' && u.classes_eleve.length > 1 && !(u.est_admin || u.enseigne)

  return (
    <div className={`coquille espace-${espace}${simple ? ' coquille-simple' : ''}`}>
      <a className="saut" href="#contenu">Aller au contenu</a>
      <aside className={`lateral${ouvert ? ' ouvert' : ''}`} id="lateral" aria-label="Menu">
        <div className="lateral-decor" aria-hidden="true" />
        <div className="lateral-tete">
          <Marque clair />
          <button type="button" className="lateral-fermer" aria-label="Fermer le menu" onClick={() => setOuvert(false)}><Pictogramme nom="fermer" /></button>
        </div>
        {choix.length > 1 && (
          <nav className="lateral-espaces" aria-label="Changer d'espace">
            {choix.map((c) => {
              const courant = c.espace === espace && (c.espace !== 'etudes' || c.vers.includes(`/classe/${classe}/`))
              return (
                <Link key={c.vers} to={c.vers} aria-current={courant ? 'true' : undefined}>
                  <Pictogramme nom={c.espace === 'admin' ? 'comptes' : c.espace === 'prof' ? 'classes' : 'cours'} taille={16} />
                  {c.libelle}
                </Link>
              )
            })}
          </nav>
        )}
        <p className="lateral-rubrique">{NOMS_ESPACES[espace]}</p>
        <nav className="lateral-nav" aria-label="Navigation principale">
          {liens.map((l) => (
            <Link key={l.vers} to={l.vers} aria-current={actif === l.vers ? 'page' : undefined}>
              <Pictogramme nom={l.icone} />
              <span>{l.libelle}</span>
            </Link>
          ))}
          {plusieursClasses && (
            <Link to="/choisir"><Pictogramme nom="echanger" /><span>Changer de classe</span></Link>
          )}
        </nav>
        <div className="lateral-pied">
          {/* Lot 24 : pour tous (« Déconnecter mes autres appareils ») ; la double authentification reste réservée à l'admin et aux profs. */}
          {/* Lot 39 : « Mon profil » (mot de passe, thème) ; la carte du compte, plus bas, y mène aussi. */}
          {!simple && <>
            <Link to="/compte/profil" aria-current={chemin === '/compte/profil' ? 'page' : undefined}><Pictogramme nom="profil" /><span>Mon profil</span></Link>
            <Link to="/compte/securite" aria-current={chemin === '/compte/securite' ? 'page' : undefined}><Pictogramme nom="securite" /><span>Sécurité du compte</span></Link>
          </>}
          <Link to="/guide"><Pictogramme nom="guide" /><span>Aide</span></Link>
          <div className="profil">
            <Link to="/compte/profil" className="profil-lien" aria-label={`Mon profil : ${u.prenom} ${u.nom}`}>
              <span className="avatar" aria-hidden="true">{initiales(u.prenom, u.nom)}</span>
              <span className="profil-nom">{u.prenom} {u.nom}<small>{u.est_admin ? 'Administrateur' : u.enseigne ? 'Prof' : 'Élève'}</small></span>
            </Link>
            <button type="button" className="profil-sortie" aria-label="Se déconnecter" title="Se déconnecter" onClick={() => void deconnecter()}>
              <Pictogramme nom="sortie" />
            </button>
          </div>
        </div>
      </aside>
      {ouvert && <div className="lateral-voile" onClick={() => setOuvert(false)} aria-hidden="true" />}

      <div className="coquille-corps">
        {simple ? (
          <header className="coquille-haut haut-simple">
            <Marque />
            <Link to="/compte/profil" className="avatar avatar-lien" aria-label={`Moi : ${u.prenom} ${u.nom}`}>{initiales(u.prenom)}</Link>
          </header>
        ) : <header className="coquille-haut">
          <button type="button" className="menu-bouton" aria-controls="lateral" aria-expanded={ouvert} onClick={() => setOuvert(true)}>
            <Pictogramme nom="menu" /><span className="sr-only">Ouvrir le menu</span>
          </button>
          <span className="coquille-espace">{NOMS_ESPACES[espace]}</span>
          <div className="coquille-actions"><ReglagesAffichage /></div>
        </header>}
        <main className="coquille-contenu" id="contenu">
          {classe && !chemin.endsWith('/direct') && <Suspense fallback={null}><BandeauDirectDiffere groupe={classe} /></Suspense>}
          {titre && <h1 className="cadre-titre">{titre}</h1>}
          {children}
        </main>
      </div>

      {liens.length > 0 && (
        <nav className="onglets-bas" aria-label="Navigation rapide">
          {liens.slice(0, 4).map((l) => (
            <Link key={l.vers} to={l.vers} aria-current={actif === l.vers ? 'page' : undefined}>
              <Pictogramme nom={l.icone} />
              <span>{l.libelle.replace(" d'exercices", '')}</span>
            </Link>
          ))}
          {!simple && <button type="button" aria-controls="lateral" aria-expanded={ouvert} onClick={() => setOuvert(true)}>
            <Pictogramme nom="menu" /><span>Plus</span>
          </button>}
        </nav>
      )}
    </div>
  )
}
