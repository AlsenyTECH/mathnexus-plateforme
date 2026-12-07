import { lazy, Suspense, useEffect, useRef, useState, type DependencyList, type KeyboardEvent, type ReactNode } from 'react'
import { Link, matchPath, Navigate, NavLink, useLocation } from 'react-router-dom'
import { enregistrerPreferences, lirePreferences, TAILLES, THEMES, type Preferences } from '../preferences'
import { ErreurApi } from '../api/client'
import { routePour, useSession } from '../session'

/** Charge une donnée de l'API et suit son état. */
export function useDonnees<T>(charger: () => Promise<T>, deps: DependencyList) {
  const [etat, setEtat] = useState<{ donnees?: T; erreur?: ErreurApi | Error; chargement: boolean }>({ chargement: true })
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let actif = true
    setEtat((e) => ({ ...e, chargement: true }))
    charger()
      .then((donnees) => actif && setEtat({ donnees, chargement: false }))
      .catch((erreur) => actif && setEtat({ erreur, chargement: false }))
    return () => {
      actif = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version])
  return { ...etat, recharger: () => setVersion((v) => v + 1) }
}

/** Squelette de chargement : la forme de la page arrive tout de suite, le texte est lu par les lecteurs d'écran. */
export function Chargement({ texte = 'Chargement…', lignes = 3 }: { texte?: string; lignes?: number }) {
  return (
    <div className="squelettes" role="status" aria-live="polite">
      <span className="sr-only">{texte}</span>
      <div className="squelette titre" aria-hidden="true" />
      {Array.from({ length: lignes }, (_, i) => <div key={i} className="squelette bloc" aria-hidden="true" />)}
    </div>
  )
}

/** Une erreur dite clairement, avec « Réessayer » quand on peut recharger. */
export function MessageErreur({ erreur, onReessayer }: { erreur?: Error | null; onReessayer?: () => void }) {
  if (!erreur) return null
  return (
    <div className="erreur" role="alert">
      <div>
        <strong>Quelque chose n'a pas marché.</strong>
        <span>{erreur.message}</span>
      </div>
      {onReessayer && <button type="button" className="btn ghost petit" onClick={onReessayer}>Réessayer</button>}
    </div>
  )
}

/** Écran vide : dire pourquoi il n'y a rien, et quoi faire. */
export function Vide({ titre, texte, action }: { titre: string; texte?: string; action?: { libelle: string; agir: () => void } }) {
  return (
    <div className="vide">
      <span className="vide-icone" aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h16M4 12h10M4 18h7" /></svg>
      </span>
      <h2>{titre}</h2>
      {texte && <p>{texte}</p>}
      {action && <button type="button" className="btn ghost" onClick={action.agir}>{action.libelle}</button>}
    </div>
  )
}

/** Barre de progression accessible (rôle progressbar, valeur en pourcentage). */
export function BarreProgression({ valeur, total, libelle, texte }: { valeur: number; total: number; libelle: string; texte?: string }) {
  const pct = total ? Math.round((100 * valeur) / total) : 0
  return (
    <div className="barre">
      <div className="barre-piste" role="progressbar" aria-label={libelle} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="barre-remplie" style={{ width: `${pct}%` }} />
      </div>
      <span className="barre-texte">{texte ?? `${valeur} sur ${total}`}</span>
    </div>
  )
}

/** Onglets (motif ARIA « tabs ») : un seul arrêt de tabulation, flèches gauche/droite, Début/Fin. */
export function Onglets<T extends string>({ onglets, actif, changer, libelle }: {
  onglets: { id: T; nom: string }[]; actif: T; changer: (id: T) => void; libelle: string
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  function clavier(e: KeyboardEvent<HTMLButtonElement>) {
    const i = onglets.findIndex((o) => o.id === actif)
    const n = onglets.length
    const cible = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key]
    if (cible === undefined) return
    e.preventDefault()
    changer(onglets[cible].id)
    refs.current[cible]?.focus()
  }
  return (
    <div className="onglets" role="tablist" aria-label={libelle}>
      {onglets.map((o, i) => (
        <button key={o.id} ref={(el) => { refs.current[i] = el }} type="button" role="tab" id={`onglet-${o.id}`}
          aria-selected={o.id === actif} aria-controls={`panneau-${o.id}`} tabIndex={o.id === actif ? 0 : -1}
          onClick={() => changer(o.id)} onKeyDown={clavier}>
          {o.nom}
        </button>
      ))}
    </div>
  )
}

/** Réglages d'affichage : thème et taille du texte (lot 12). */
export function ReglagesAffichage() {
  const [ouvert, setOuvert] = useState(false)
  const [prefs, setPrefs] = useState<Preferences>(lirePreferences)
  function choisir(p: Preferences) {
    setPrefs(p)
    enregistrerPreferences(p)
  }
  return (
    <div className="reglages" onKeyDown={(e) => e.key === 'Escape' && setOuvert(false)}>
      <button type="button" className="btn ghost petit" aria-expanded={ouvert} aria-controls="reglages-affichage" onClick={() => setOuvert(!ouvert)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
        Affichage
      </button>
      {ouvert && (
        <div className="reglages-panneau" id="reglages-affichage">
          <fieldset>
            <legend>Thème</legend>
            <div className="segments">
              {THEMES.map((t) => <button key={t.id} type="button" aria-pressed={prefs.theme === t.id} onClick={() => choisir({ ...prefs, theme: t.id })}>{t.nom}</button>)}
            </div>
          </fieldset>
          <fieldset>
            <legend>Taille du texte</legend>
            <div className="segments">
              {TAILLES.map((t) => <button key={t.id} type="button" aria-pressed={prefs.taille === t.id} aria-label={`Taille ${t.nom}`} onClick={() => choisir({ ...prefs, taille: t.id })}>{t.nom}</button>)}
            </div>
          </fieldset>
        </div>
      )}
    </div>
  )
}

// Chargé à la demande (lot 15) : le bandeau « En direct » interroge le serveur toutes les 15 s dans une classe.
const BandeauDirectDiffere = lazy(() => import('../pages/Direct').then((m) => ({ default: m.BandeauDirect })))

const initiales = (prenom?: string, nom?: string) => `${(prenom ?? '')[0] ?? ''}${(nom ?? '')[0] ?? ''}`.toUpperCase()

/** Protège une page : il faut une session, et le cas échéant le bon rôle. */
export function Protege({ children, role }: { children: ReactNode; role?: 'admin' }) {
  const { chargement, session } = useSession()
  const lieu = useLocation()
  if (chargement) return <Chargement />
  if (!session) return <Navigate to="/connexion" replace state={{ depuis: lieu.pathname }} />
  if (role === 'admin' && !session.utilisateur.est_admin) return <Navigate to={routePour(session.destination)} replace />
  // Lot 5 : double authentification obligatoire et pas encore activée → seule la page Sécurité reste ouverte.
  if (session.utilisateur.totp_requis && lieu.pathname !== '/compte/securite') return <Navigate to="/compte/securite" replace />
  return <>{children}</>
}

/** La barre du haut des pages hors lecteur (identité de la maquette, lot 12). */
export function Cadre({ children, titre }: { children: ReactNode; titre?: string }) {
  const { session, deconnecter } = useSession()
  const u = session?.utilisateur
  const estProf = session?.destination.type === 'prof'
  // Dans une classe d'élève (/classe/<id>/…) : la navigation de la maquette (Mes cours, Tableau de bord, Carnet).
  const lieu = useLocation()
  const classe = matchPath('/classe/:groupe/*', lieu.pathname)?.params.groupe ?? matchPath('/classe/:groupe', lieu.pathname)?.params.groupe
  return (
    <div className="cadre">
      <header className="cadre-haut">
        <div className="cadre-haut-int">
          <Link to="/" className="cadre-marque" aria-label="MathNexus, accueil">
            <span className="logo-mn" aria-hidden="true">Mn</span>
            <span>MathNexus</span>
          </Link>
          {u && classe && (
            <nav className="cadre-nav" aria-label="Navigation de la classe">
              <NavLink to={`/classe/${classe}`} end>Mes cours</NavLink>
              <NavLink to={`/classe/${classe}/tableau`}>Tableau de bord</NavLink>
              <NavLink to={`/classe/${classe}/carnet`}>Carnet d'erreurs</NavLink>
            </nav>
          )}
          {u && !classe && (
            <nav className="cadre-nav" aria-label="Navigation principale">
              {u.est_admin && <NavLink to="/admin" end>Comptes</NavLink>}
              {u.est_admin && <NavLink to="/admin/classes">Classes</NavLink>}
              {u.est_admin && <NavLink to="/admin/contenus">Contenus</NavLink>}
              {u.est_admin && <NavLink to="/admin/videos">Vidéos</NavLink>}
              {(estProf || u.est_admin || u.enseigne) && <NavLink to="/prof">Espace prof</NavLink>}
              {(u.est_admin || u.enseigne) && u.classes_eleve?.length > 0 && (
                <NavLink to={`/classe/${u.classes_eleve[0].id}`}>Espace élève</NavLink>
              )}
            </nav>
          )}
          <div className="cadre-compte">
            <ReglagesAffichage />
            {u && (
              <>
                <span className="avatar" aria-hidden="true">{initiales(u.prenom, u.nom)}</span>
                <span className="cadre-nom">{u.prenom}</span>
                {(u.est_admin || u.enseigne) && <Link className="btn ghost petit" to="/compte/securite">Sécurité</Link>}
                <button type="button" className="btn ghost petit" onClick={() => void deconnecter()}>
                  Se déconnecter
                </button>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="cadre-contenu" id="contenu">
        {u && classe && !lieu.pathname.endsWith('/direct') && <Suspense fallback={null}><BandeauDirectDiffere groupe={classe} /></Suspense>}
        {titre && <h1 className="cadre-titre">{titre}</h1>}
        {children}
      </main>
    </div>
  )
}

export function BarreAvancement({ validees, total }: { validees: number; total: number }) {
  const pourcent = total ? Math.round((100 * validees) / total) : 0
  return (
    <div className="prog" aria-label={`${validees} étapes validées sur ${total}`}>
      <div className="prog-bar">
        <div className="prog-fill" style={{ width: `${pourcent}%` }} />
      </div>
      <p className="prog-txt">
        {validees} étape{validees > 1 ? 's' : ''} validée{validees > 1 ? 's' : ''} sur {total}
      </p>
    </div>
  )
}
