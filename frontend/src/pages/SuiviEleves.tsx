/**
 * Lot 47 : le suivi de tous les élèves, et le journal de chacun.
 *
 * Les mêmes pages servent sous /prof/suivi et /admin/suivi : l'adresse dit dans quel espace on est, pour que le menu
 * reste le bon. Les filtres vivent dans l'adresse (?groupe=…&jours=30) : ils survivent au retour en arrière.
 * La liste est relue chaque minute tant qu'elle est ouverte et visible (useSondage, lot 15).
 */
import { useEffect, useRef } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import type { EtatActivite, Evenement, JournalEleveDonnees, LigneSuiviEleve, SuiviElevesDonnees } from '../api/types'
import { Cadre, Chargement, MessageErreur, useDonnees, Vide } from '../composants/communs'
import { depuis } from '../utilitaires'
import { useSondage } from './Direct'
import { CourbeSur20 } from './SuiviParcours'

const MINUTE = 60_000
const PERIODES: [string, string][] = [['1', '24 heures'], ['7', '7 jours'], ['30', '30 jours'], ['90', '3 mois']]
const ETATS: Record<EtatActivite, { mot: string; classe: string }> = {
  aujourdhui: { mot: 'Actif aujourd’hui', classe: 'succes-badge' },
  semaine: { mot: 'Actif cette semaine', classe: '' },
  inactif: { mot: 'Inactif', classe: 'alerte-badge' },
  jamais: { mot: 'Jamais venu', classe: 'alerte-badge' },
}
const TENDANCES = { hausse: '↗ en hausse', baisse: '↘ en baisse', stable: '→ stable' }
const SIGNES: Record<string, string> = {
  ouverture: '○', relecture: '↻', lecon: '✓', test: '✎', test_en_cours: '…', exercices: '✎', devoir: '↥', note: '★', question: '?',
}
const sur20 = (n: number) => `${String(Math.round(n * 10) / 10).replace('.', ',')}/20`

/** Guillemets et deux-points ne passent pas seuls à la ligne (téléphone). */
const insecable = (t: string) => t.replace(/« /g, '«\u00a0').replace(/ (»|:|\?)/g, '\u00a0$1')

/** « 2 leçons, 1 test » : ce qui a été fait dans la période, sans les zéros. */
export function resumeFait(f: LigneSuiviEleve['fait']): string {
  const mots: [number, string][] = [[f.lecons, 'leçon'], [f.tests, 'test'], [f.exercices, 'exercice']]
  const textes = mots.filter(([n]) => n > 0).map(([n, mot]) => `${n} ${mot}${n > 1 ? 's' : ''}`)
  if (f.devoirs) textes.push(`${f.devoirs} devoir${f.devoirs > 1 ? 's' : ''} rendu${f.devoirs > 1 ? 's' : ''}`)
  return textes.join(', ') || 'rien'
}

/** Le journal rangé par jour, dans l'ordre reçu (du plus récent au plus ancien). */
export function parJour(evenements: Evenement[]): [string, Evenement[]][] {
  const jours: [string, Evenement[]][] = []
  for (const e of evenements) {
    const jour = new Date(e.quand).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
    const dernier = jours[jours.length - 1]
    if (dernier?.[0] === jour) dernier[1].push(e)
    else jours.push([jour, [e]])
  }
  return jours
}

function Choix({ nom, champ, valeurs, tous }: { nom: string; champ: string; valeurs: [string, string][]; tous?: string }) {
  const [params, setParams] = useSearchParams()
  const defaut = tous === undefined ? valeurs[0]?.[0] ?? '' : ''
  return (
    <label className="champ">{nom}
      <select value={params.get(champ) ?? defaut} onChange={(e) => {
        const suivants = new URLSearchParams(params)
        if (e.target.value) suivants.set(champ, e.target.value)
        else suivants.delete(champ)
        // Un parcours choisi peut ne pas exister dans l'autre classe : on l'oublie.
        if (champ === 'groupe') suivants.delete('parcours')
        setParams(suivants, { replace: true })
      }}>
        {tous !== undefined && <option value="">{tous}</option>}
        {valeurs.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  )
}

/** La période par défaut en premier : c'est elle que `Choix` montre quand l'adresse ne dit rien. */
const periodes = (defaut: string) => [...PERIODES].sort((a, b) => Number(b[0] === defaut) - Number(a[0] === defaut))

function Avancement({ parcours }: { parcours: LigneSuiviEleve['parcours'] }) {
  if (!parcours.length) return <p className="discret">Aucun parcours publié.</p>
  return (
    <ul className="suivi-avancement">
      {parcours.map((p) => (
        <li key={p.slug}>
          <span>{p.titre}</span>
          <progress max={p.total} value={p.validees} aria-label={`${p.titre} : ${p.validees} leçons terminées sur ${p.total}`} />
          <span className="discret">{p.validees}/{p.total}</span>
        </li>
      ))}
    </ul>
  )
}

function Notes({ e }: { e: LigneSuiviEleve }) {
  if (e.moyenne === null) return <span className="discret">Pas encore de note</span>
  return <span>Moyenne <strong>{sur20(e.moyenne)}</strong>{e.tendance && <span className={`tendance ${e.tendance}`}> {TENDANCES[e.tendance]}</span>}</span>
}

function CarteEleve({ e, vers }: { e: LigneSuiviEleve; vers: string }) {
  const commences = e.parcours.filter((p) => p.validees > 0)
  const autres = e.parcours.length - commences.length
  return (
    <li className="carte suivi-eleve">
      <div className="suivi-eleve-tete">
        <Link to={vers}><strong>{e.prenom} {e.nom}</strong></Link>
        <span className={`badge ${ETATS[e.etat].classe}`}>{ETATS[e.etat].mot}</span>
      </div>
      <p className="discret">{e.classes.join(' · ')} · dernière activité : {depuis(e.derniere_activite)}</p>
      <p>Sur la période : <strong>{resumeFait(e.fait)}</strong></p>
      <p><Notes e={e} /></p>
      {commences.length > 0 && <Avancement parcours={commences} />}
      {autres > 0 && <p className="discret">{autres} parcours sans leçon terminée</p>}
    </li>
  )
}

export function VueSuiviEleves({ d, base, recherche }: { d: SuiviElevesDonnees; base: string; recherche: string }) {
  const c = d.chiffres
  return (
    <>
      <div className="chiffres">
        <div><strong>{c.aujourdhui}</strong><span>actifs aujourd’hui</span></div>
        <div><strong>{c.semaine}/{c.eleves}</strong><span>actifs cette semaine</span></div>
        <div className={c.a_relancer ? 'alerte' : ''}><strong>{c.a_relancer}</strong><span>à relancer</span></div>
      </div>
      {d.eleves.length === 0
        ? <Vide titre="Aucun élève ici" texte="Change de classe ou de parcours dans les filtres." />
        : <ul className="suivi-eleves">{d.eleves.map((e) => <CarteEleve key={e.id} e={e} vers={`${base}/${e.id}${recherche}`} />)}</ul>}
    </>
  )
}

const baseDe = (chemin: string) => (chemin.startsWith('/admin') ? '/admin/suivi' : '/prof/suivi')

export function PageSuiviEleves() {
  const { pathname, search } = useLocation()
  const s = useSondage(() => api.get<SuiviElevesDonnees>(`suivi-eleves/${search}`), MINUTE, true)
  // useSondage relit chaque minute ; un filtre changé doit se voir tout de suite.
  const vue = useRef(search)
  const { rafraichir } = s
  useEffect(() => {
    if (vue.current === search) return
    vue.current = search
    void rafraichir()
  }, [search, rafraichir])
  return (
    <Cadre titre="Suivi des élèves">
      {s.donnees && (
        <div className="suivi-filtres">
          <Choix nom="Classe" champ="groupe" tous="Toutes" valeurs={s.donnees.choix.classes.map((x) => [x.id, x.nom])} />
          <Choix nom="Parcours" champ="parcours" tous="Tous" valeurs={s.donnees.choix.parcours.map((x) => [x.slug, x.titre])} />
          <Choix nom="Période" champ="jours" valeurs={periodes('7')} />
        </div>
      )}
      <MessageErreur erreur={s.erreur} onReessayer={() => void rafraichir()} />
      {!s.donnees && !s.erreur && <Chargement />}
      {s.donnees && <VueSuiviEleves d={s.donnees} base={baseDe(pathname)} recherche={search} />}
    </Cadre>
  )
}

export function VueJournal({ e }: { e: JournalEleveDonnees }) {
  return (
    <>
      <div className="chiffres">
        <div className={e.etat === 'inactif' || e.etat === 'jamais' ? 'alerte' : ''}><strong>{depuis(e.derniere_activite)}</strong><span>dernière activité</span></div>
        <div><strong>{e.fait.lecons}</strong><span>leçons terminées</span></div>
        <div><strong>{e.fait.tests}</strong><span>tests finis</span></div>
        <div><strong>{e.fait.exercices}</strong><span>exercices faits</span></div>
        <div><strong>{e.fait.devoirs}</strong><span>devoirs rendus</span></div>
      </div>
      <div className="suivi-haut">
        <section className="carte"><h3>Ses notes</h3><p><Notes e={e} /></p>{e.courbe.length > 0 && <CourbeSur20 points={e.courbe} nom={`${e.prenom} ${e.nom}`} grande />}</section>
        <section className="carte"><h3>Son avancement</h3><Avancement parcours={e.parcours} /></section>
      </div>
      <section className="carte" aria-labelledby="titre-journal">
        <h2 id="titre-journal">Ce qu’il ou elle a fait</h2>
        {e.evenements.length === 0 && <p className="discret">Rien sur cette période.</p>}
        {parJour(e.evenements).map(([jour, liste]) => (
          <div key={jour} className="journal-jour">
            <h3>{jour}</h3>
            <ul>
              {liste.map((x, i) => (
                <li key={i} className={`journal-${x.genre}`}>
                  <span className="journal-signe" aria-hidden="true">{SIGNES[x.genre] ?? '•'}</span>
                  <span>{insecable(x.texte)}{x.parcours && <span className="discret"> · {x.parcours}</span>}</span>
                  <time className="discret" dateTime={x.quand}>{new Date(x.quand).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</time>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </>
  )
}

export function PageJournalEleve() {
  const { eleve = '' } = useParams()
  const { pathname, search } = useLocation()
  const [params] = useSearchParams()
  // La liste s'ouvre sur 7 jours, le journal sur 30 : la période choisie dans la liste est gardée si elle est écrite.
  const { donnees: e, erreur, chargement, recharger } = useDonnees(() => api.get<JournalEleveDonnees>(`suivi-eleves/${eleve}/${search}`), [eleve, search])
  const base = baseDe(pathname)
  return (
    <Cadre titre={e ? `${e.prenom} ${e.nom}` : undefined}>
      <p className="fil"><Link to={`${base}${search}`}>Suivi des élèves</Link></p>
      {chargement && !e && <Chargement />}
      <MessageErreur erreur={erreur} onReessayer={recharger} />
      {e && (
        <>
          <div className="suivi-filtres">
            <Choix nom="Parcours" champ="parcours" tous="Tous" valeurs={e.choix.parcours.map((x) => [x.slug, x.titre])} />
            <Choix nom="Période" champ="jours" valeurs={periodes('30')} />
            <Link className="btn ghost petit" to={`/prof/${params.get('groupe') ?? e.groupe}/eleves/${e.id}`}>Fiche complète et bilan parent</Link>
          </div>
          <VueJournal e={e} />
        </>
      )}
    </Cadre>
  )
}

/** Sur les accueils (admin et « Mes classes ») : trois chiffres, et les premiers élèves à relancer. */
export function ResumeSuivi({ base }: { base: string }) {
  const s = useDonnees(() => api.get<SuiviElevesDonnees>('suivi-eleves/'), [])
  const d = s.donnees
  if (!d || d.chiffres.eleves === 0) return null   // l'accueil ne doit pas tomber pour un résumé
  const actifs = d.eleves.filter((e) => e.etat === 'aujourdhui')
  const relancer = d.eleves.filter((e) => e.etat === 'inactif' || e.etat === 'jamais')
  const noms = (liste: LigneSuiviEleve[]) => (
    <>{liste.slice(0, 5).map((e, i) => <span key={e.id}>{i > 0 && ', '}<Link to={`${base}/${e.id}`}>{e.prenom} {e.nom}</Link></span>)}{liste.length > 5 && ` et ${liste.length - 5} autres`}</>
  )
  return (
    <section className="carte resume-suivi" aria-labelledby="titre-resume-suivi">
      <div className="suivi-entete"><h2 id="titre-resume-suivi">Suivi des élèves</h2><Link className="btn petit" to={base}>Voir tout</Link></div>
      <p><strong>{d.chiffres.semaine} élève{d.chiffres.semaine > 1 ? 's' : ''} sur {d.chiffres.eleves}</strong> actif{d.chiffres.semaine > 1 ? 's' : ''} cette semaine.</p>
      <p>Aujourd’hui : {actifs.length ? noms(actifs) : 'personne pour l’instant'}.</p>
      {relancer.length > 0 && <p>À relancer : {noms(relancer)}.</p>}
    </section>
  )
}
