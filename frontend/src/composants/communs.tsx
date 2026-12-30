import { useEffect, useRef, useState, type DependencyList, type KeyboardEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { Coquille } from './Coquille'
import { enregistrerPreferences, lirePreferences, TAILLES, type Preferences } from '../preferences'
import { ChoixTheme } from './Themes'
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

/**
 * Écran vide : dire pourquoi il n'y a rien, et quoi faire.
 * Lot 35 : `hibou` montre la photo du hibou à la place de l'icône (côté élève). C'est l'image fixe, pas le clip :
 * une page peut avoir plusieurs écrans vides, et un seul clip joue par écran.
 */
export function Vide({ titre, texte, action, hibou = false }: { titre: string; texte?: string; action?: { libelle: string; agir: () => void }; hibou?: boolean }) {
  return (
    <div className={hibou ? 'vide vide-hibou' : 'vide'}>
      {hibou ? (
        <img className="vide-photo" src="/hibou/hibou.jpg" alt="" width={640} height={480} decoding="async" loading="lazy" />
      ) : (
        <span className="vide-icone" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h16M4 12h10M4 18h7" /></svg>
        </span>
      )}
      <h2>{titre}</h2>
      {texte && <p>{texte}</p>}
      {action && <button type="button" className="btn ghost" onClick={action.agir}>{action.libelle}</button>}
    </div>
  )
}

/**
 * Lot 35 : le retour en arrière, en vrai bouton. Avant, c'était une ligne de texte « ← Ma classe » : peu visible,
 * petite au doigt, et dans le lecteur elle sautait le chapitre pour revenir à la classe.
 * `compact` : seulement la flèche (barre du haut du lecteur, sur téléphone) ; le libellé reste lu par les lecteurs d'écran.
 */
export function Retour({ vers, libelle, compact = false }: { vers: string; libelle: string; compact?: boolean }) {
  return (
    <Link className={compact ? 'retour retour-compact' : 'retour'} to={vers} aria-label={compact ? libelle : undefined}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      {!compact && <span>{libelle}</span>}
    </Link>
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
  const zone = useRef<HTMLDivElement>(null)
  // Lot 25 : le panneau se ferme aussi par un clic (ou un toucher) ailleurs, par Échap où que soit le focus, et en
  // changeant de page ; avant, il fallait recliquer sur « Affichage ».
  useEffect(() => {
    if (!ouvert) return
    const dehors = (e: PointerEvent) => { if (zone.current && !zone.current.contains(e.target as Node)) setOuvert(false) }
    const echap = (e: { key: string }) => { if (e.key === 'Escape') setOuvert(false) }
    document.addEventListener('pointerdown', dehors)
    document.addEventListener('keydown', echap)
    return () => { document.removeEventListener('pointerdown', dehors); document.removeEventListener('keydown', echap) }
  }, [ouvert])
  const chemin = useLocation().pathname
  useEffect(() => { setOuvert(false) }, [chemin])
  function choisir(p: Preferences) {
    setPrefs(p)
    enregistrerPreferences(p)
  }
  return (
    <div className="reglages" ref={zone}>
      <button type="button" className="btn ghost petit" aria-expanded={ouvert} aria-controls="reglages-affichage" onClick={() => setOuvert(!ouvert)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
        Affichage
      </button>
      {ouvert && (
        <div className="reglages-panneau" id="reglages-affichage">
          <fieldset>
            <legend>Thème</legend>
            {/* Lot 39 : quinze thèmes en vignettes ; le détail de chacun est dans « Mon profil ». */}
            <ChoixTheme compact valeur={prefs.theme} choisir={(theme) => choisir({ ...prefs, theme })} />
            <Link className="reglages-plus" to="/compte/affichage">Tous les réglages</Link>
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

/** Protège une page : il faut une session, et le cas échéant le bon rôle. */
export function Protege({ children, role }: { children: ReactNode; role?: 'admin' }) {
  const { chargement, session } = useSession()
  const lieu = useLocation()
  if (chargement) return <Chargement />
  if (!session) return <Navigate to="/connexion" replace state={{ depuis: lieu.pathname }} />
  // Lot 41a : mot de passe provisoire → rien d'autre que le changer (le serveur refuse tout le reste). Avant la double
  // authentification : le serveur attend les deux dans cet ordre.
  if (session.utilisateur.doit_changer_mot_de_passe) {
    return lieu.pathname === '/mot-de-passe' ? <>{children}</> : <Navigate to="/mot-de-passe" replace />
  }
  if (role === 'admin' && !session.utilisateur.est_admin) return <Navigate to={routePour(session.destination)} replace />
  // Lot 5 : double authentification obligatoire et pas encore activée → seule la page Sécurité reste ouverte.
  if (session.utilisateur.totp_requis && lieu.pathname !== '/compte/securite') return <Navigate to="/compte/securite" replace />
  return <>{children}</>
}

/** La coquille de l'application (lot 18) : barre latérale, onglets du téléphone, en-tête. */
export function Cadre({ children, titre }: { children: ReactNode; titre?: string }) {
  return <Coquille titre={titre}>{children}</Coquille>
}

export function BarreAvancement({ validees, total }: { validees: number; total: number }) {
  const pourcent = total ? Math.round((100 * validees) / total) : 0
  return (
    <div className="prog" aria-label={`${validees} leçons terminées sur ${total}`}>
      <div className="prog-bar">
        <div className="prog-fill" style={{ width: `${pourcent}%` }} />
      </div>
      <p className="prog-txt">
        {validees} leçon{validees > 1 ? 's' : ''} terminée{validees > 1 ? 's' : ''} sur {total}
      </p>
    </div>
  )
}
