/**
 * Lots 50 et 51 : les questions des élèves.
 *
 * - `PanneauQuestion` : s'ouvre PAR-DESSUS la leçon, déjà réglé sur la partie que l'élève lit. Il n'explique jamais où il est.
 * - `Conversation` : le fil, le même pour l'élève et pour le prof (`role` change les boutons, pas les droits : le serveur décide).
 * - Pages : « Mes questions » (historique de l'élève, sans formulaire : on pose une question depuis la leçon) et « Questions » du prof.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api, ErreurApi } from '../api/client'
import type { LeconQuestions, MessageFil, QuestionComplete, QuestionRecue } from '../api/types'
import { Cadre, Chargement, MessageErreur, Onglets, Retour, useDonnees, Vide } from '../composants/communs'
import { HibouHumeur } from '../composants/Hibou'
import { Pictogramme } from '../composants/Coquille'
import { rendreFormules } from '../lecteur/maths'
import { nettoyer } from '../lecteur/nettoyage'
import { TexteMath } from '../lecteur/TexteMath'
import { TexteMessage } from '../lecteur/TexteMessage'
import { compresserImage, depuis } from '../utilitaires'
import { DUREE_MAX_S, enregistrer, raisonMicro, vocalPossible, type Vocal } from '../vocal'
import '../style/blocs.css'
import '../style/questions.css'

type Role = 'eleve' | 'prof'
const PHOTOS_MAX = 3
export const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`

export const ETATS: Record<QuestionRecue['etat'], string> = {
  attente: 'En attente du prof', hibou: 'Le hibou réfléchit', repondu: 'Répondu', compris: 'Compris', close: 'Terminée',
}

function Etat({ q, role = 'eleve' }: { q: Pick<QuestionRecue, 'etat' | 'non_lus'>; role?: Role }) {
  const texte = role === 'prof' ? (q.etat === 'attente' ? 'À répondre' : ETATS[q.etat]) : q.non_lus > 0 ? 'Nouvelle réponse' : ETATS[q.etat]
  return <span className={`etat-question etat-${q.etat}`}>{texte}</span>
}

/** Où porte la question : « Dérivabilité en un point », ou toute la leçon. */
function Lieu({ q }: { q: Pick<QuestionRecue, 'cible_titre' | 'etape_titre'> }) {
  return q.cible_titre ? <><TexteMath texte={q.cible_titre} /> <span className="discret">({q.etape_titre})</span></> : <>{q.etape_titre}</>
}

/** Le passage du cours, tel que l'élève le lisait. HTML du paquet : nettoyé avant d'entrer dans la page, comme la leçon. */
export function Passage({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const propre = useMemo(() => nettoyer(html), [html])
  useEffect(() => { if (ref.current) rendreFormules(ref.current) }, [propre])
  return <div ref={ref} className="lbody passage" dangerouslySetInnerHTML={{ __html: propre }} />
}

// --- Écrire un message : texte, photos, vocal ------------------------------------------------------------------------

interface Brouillon { texte: string; photos: { blob: Blob; apercu: string }[]; vocal: Vocal | null }
const VIDE: Brouillon = { texte: '', photos: [], vocal: null }
const estVide = (b: Brouillon) => !b.texte.trim() && b.photos.length === 0 && !b.vocal

export function enFormulaire(b: Brouillon, plus: Record<string, string>): FormData {
  const f = new FormData()
  f.append('texte', b.texte.trim())
  b.photos.forEach((p) => f.append('photos', p.blob, 'photo.jpg'))
  if (b.vocal) { f.append('vocal', b.vocal.fichier, 'vocal'); f.append('duree', String(b.vocal.duree)) }
  for (const [k, v] of Object.entries(plus)) f.append(k, v)
  return f
}

const enAdresse = (b: Blob) => new Promise<string>((ok, non) => {
  const l = new FileReader()
  l.onload = () => ok(String(l.result))
  l.onerror = () => non(l.error)
  l.readAsDataURL(b)
})

function LecteurVocal({ src, duree }: { src: string; duree: number }) {
  return (
    <div className="vocal">
      <audio controls preload="none" src={src} aria-label={`Message vocal de ${minutes(duree)}`} />
      <span className="discret">{minutes(duree)}</span>
    </div>
  )
}

function ApercuVocal({ vocal }: { vocal: Vocal }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    const u = URL.createObjectURL(vocal.fichier)
    setSrc(u)
    return () => URL.revokeObjectURL(u)
  }, [vocal])
  return src ? <LecteurVocal src={src} duree={vocal.duree} /> : null
}

/** Le bouton du micro, puis le compteur. Quitter l'écran pendant l'enregistrement coupe le micro. */
function BoutonVocal({ surVocal, surErreur, surActif }: { surVocal: (v: Vocal) => void; surErreur: (t: string) => void; surActif: (a: boolean) => void }) {
  const [secondes, setSecondes] = useState<number | null>(null)
  const machine = useRef<Awaited<ReturnType<typeof enregistrer>> | null>(null)
  const monte = useRef(true)
  const demarrage = useRef(false)
  useEffect(() => { monte.current = true; return () => { monte.current = false; machine.current?.annuler() } }, [])
  useEffect(() => {
    if (secondes === null) return
    const debut = Date.now()
    const id = window.setInterval(() => setSecondes((Date.now() - debut) / 1000), 500)
    return () => window.clearInterval(id)
  }, [secondes === null])   // eslint-disable-line react-hooks/exhaustive-deps

  async function finir() {
    const m = machine.current
    if (!m) return
    machine.current = null
    const v = await m.arreter()
    if (!monte.current) return
    setSecondes(null)
    surActif(false)
    if (v.duree < 1 || !v.fichier.size) surErreur('Trop court : garde le micro ouvert pendant que tu parles.')
    else surVocal(v)
  }
  async function demarrer() {
    if (demarrage.current) return
    demarrage.current = true
    surErreur('')
    try {
      const m = await enregistrer(() => void finir())
      if (!monte.current) { m.annuler(); return }
      machine.current = m
      setSecondes(0)
      surActif(true)
    } catch (e) {
      if (monte.current) surErreur(raisonMicro(e))
    } finally { demarrage.current = false }
  }
  if (secondes !== null) {
    return (
      <span className="vocal-en-cours">
        <span role="status"><span className="pastille-micro" aria-hidden="true" /> {minutes(secondes)} <span className="discret">sur {minutes(DUREE_MAX_S)}</span></span>
        <button type="button" className="btn petit" onClick={() => void finir()}>Arrêter</button>
      </span>
    )
  }
  return <button type="button" className="btn ghost petit" onClick={() => void demarrer()}><Pictogramme nom="micro" taille={18} /> Vocal</button>
}

function Redaction({ b, changer, libelle, placeholder, occupe, surActif }: {
  b: Brouillon; changer: (b: Brouillon) => void; libelle: string; placeholder?: string; occupe: boolean; surActif: (a: boolean) => void
}) {
  const [erreur, setErreur] = useState('')
  // Une photo met du temps à s'alléger : on ajoute au brouillon du moment, pas à celui d'avant.
  const actuel = useRef(b)
  actuel.current = b
  async function ajouter(fichiers: FileList | null) {
    if (!fichiers?.length) return
    setErreur('')
    try {
      for (const f of Array.from(fichiers)) {
        if (actuel.current.photos.length >= PHOTOS_MAX) { setErreur(`Au plus ${PHOTOS_MAX} photos par message.`); return }
        const blob = await compresserImage(f)
        const suivant = { ...actuel.current, photos: [...actuel.current.photos, { blob, apercu: await enAdresse(blob) }] }
        actuel.current = suivant
        changer(suivant)
      }
    } catch { setErreur('Cette photo ne peut pas être lue. Reprends-la.') }
  }
  return (
    <>
      <label className="champ">{libelle}
        <textarea rows={3} maxLength={2000} value={b.texte} placeholder={placeholder} disabled={occupe} onChange={(e) => changer({ ...b, texte: e.target.value })} />
      </label>
      {b.photos.length > 0 && (
        <ul className="photos-brouillon">
          {b.photos.map((p, i) => (
            <li key={p.apercu}><img src={p.apercu} alt={`Photo ${i + 1} à envoyer`} />
              <button type="button" className="btn ghost petit" onClick={() => changer({ ...b, photos: b.photos.filter((x) => x !== p) })}>Retirer<span className="sr-only"> la photo {i + 1}</span></button></li>
          ))}
        </ul>
      )}
      {b.vocal && <div className="vocal-brouillon"><ApercuVocal vocal={b.vocal} /><button type="button" className="btn ghost petit" onClick={() => changer({ ...b, vocal: null })}>Retirer le vocal</button></div>}
      <div className="joindre">
        <label className="btn ghost petit"><Pictogramme nom="photo" taille={18} /> Photo
          <input type="file" accept="image/*" multiple className="sr-only" disabled={occupe} onChange={(e) => { void ajouter(e.target.files); e.target.value = '' }} />
        </label>
        {!b.vocal && vocalPossible() && <BoutonVocal surVocal={(vocal) => changer({ ...actuel.current, vocal })} surErreur={setErreur} surActif={surActif} />}
      </div>
      {erreur && <p className="alerte-champ" role="alert">{erreur}</p>}
    </>
  )
}

// --- Le fil -----------------------------------------------------------------------------------------------------------

function Bulle({ m, role, signaler }: { m: MessageFil; role: Role; signaler?: (fausse: boolean) => void }) {
  const mien = m.auteur === role
  const nom = mien ? 'Toi' : m.auteur === 'hibou' ? 'Le hibou (IA)' : m.auteur === 'prof' ? 'Ton prof' : 'L’élève'
  return (
    <li className={`bulle-message de-${m.auteur}${mien ? ' mien' : ''}`}>
      <p className="bulle-auteur">{nom} <span className="discret">{new Date(m.cree_le).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></p>
      {m.fausse && <p className="reponse-fausse"><strong>Attention :</strong> {role === 'prof' ? 'tu as signalé cette réponse comme fausse.' : 'ton prof a vérifié, cette réponse est fausse.'}</p>}
      {m.texte ? <div className="bulle-texte"><TexteMessage texte={m.texte} /></div> : m.pieces.length === 0 && <p className="discret">Sans message : bloqué à cet endroit.</p>}
      {m.pieces.map((p) => (p.type === 'photo'
        ? <a key={p.id} href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt="Photo jointe, ouvrir en grand" loading="lazy" /></a>
        : <LecteurVocal key={p.id} src={p.url} duree={p.duree_s ?? 0} />))}
      {signaler && m.auteur === 'hibou' && <button type="button" className="lien-bouton" onClick={() => signaler(!m.fausse)}>{m.fausse ? 'Retirer le signalement' : 'Signaler comme fausse'}</button>}
    </li>
  )
}

/** Charge une question et la garde à jour : toutes les 2 s quand le hibou réfléchit, toutes les 20 s sinon (onglet visible). */
function useQuestion(id: string, role: Role, depart?: QuestionComplete) {
  const url = `questions/${id}/${role === 'prof' ? '?comme=prof' : ''}`
  const [q, setQ] = useState<QuestionComplete | undefined>(depart)
  const [erreur, setErreur] = useState<Error | null>(null)
  const version = useRef(0)   // une lecture partie avant un envoi ne doit pas effacer la réponse de cet envoi
  const poser = useCallback((x: QuestionComplete) => { version.current++; setQ(x) }, [])
  const lire = useCallback(async () => {
    const v = version.current
    try {
      const x = await api.get<QuestionComplete>(url)
      if (v === version.current) { setQ(x); setErreur(null) }
    } catch (e) { setErreur(e as Error) }
  }, [url])
  const vite = q?.hibou.reflechit === true
  useEffect(() => { void lire() }, [lire])
  useEffect(() => {
    const id = window.setInterval(() => { if (document.visibilityState !== 'hidden') void lire() }, vite ? 2000 : 20_000)
    return () => window.clearInterval(id)
  }, [lire, vite])
  return { q, erreur, poser, lire }
}

export function Conversation({ id, role, depart, hibouOuvert = false, change }: {
  id: string; role: Role; depart?: QuestionComplete; hibouOuvert?: boolean; change?: () => void
}) {
  const { q, erreur, poser, lire } = useQuestion(id, role, depart)
  const [b, setB] = useState<Brouillon>(VIDE)
  const [occupe, setOccupe] = useState(false)
  const [micro, setMicro] = useState(false)
  const [refus, setRefus] = useState<Error | null>(null)
  const comme = role === 'prof' ? '?comme=prof' : ''
  if (!q) return erreur ? <MessageErreur erreur={erreur} onReessayer={() => void lire()} /> : <Chargement lignes={2} />

  async function agir(action: () => Promise<QuestionComplete>, apres?: () => void) {
    if (occupe) return
    setOccupe(true)
    setRefus(null)
    try { poser(await action()); apres?.(); change?.() } catch (e) { setRefus(e as Error) } finally { setOccupe(false) }
  }
  const modifier = (corps: Record<string, unknown>) => void agir(() => api.patch<QuestionComplete>(`questions/${id}/${comme}`, corps))
  const envoyer = (vers: 'prof' | 'hibou') => void agir(() => api.post<QuestionComplete>(`questions/${id}/messages/${comme}`, enFormulaire(b, { vers })), () => setB(VIDE))
  const avecHibou = q.messages.some((m) => m.auteur === 'hibou') || q.hibou.reflechit || q.hibou.erreur
  // Dès que le prof est dans la conversation, on lui répond à lui : le hibou ne coupe pas la parole.
  const parleAuHibou = role === 'eleve' && hibouOuvert && avecHibou && !q.pour_prof
  const attendProf = q.etat === 'attente'
  const reponse = q.reponse_exercice
  return (
    <div className="conversation">
      {q.extrait && (
        <details className="passage-bloc" open={role === 'prof' ? true : undefined}>
          <summary>Le passage du cours</summary>
          <Passage html={q.extrait} />
        </details>
      )}
      {role === 'prof' && q.cible === 'exercice' && reponse && (
        <p className="encart">Sa dernière réponse{reponse.juste === null ? '' : reponse.juste ? ' (juste)' : ' (fausse)'} : <strong><TexteMath texte={reponse.texte || 'sans texte'} /></strong></p>
      )}
      <ul className="fil-messages" aria-live="polite">
        {q.messages.map((m) => <Bulle key={m.id} m={m} role={role} signaler={role === 'prof' ? (fausse) => modifier({ message: m.id, fausse }) : undefined} />)}
      </ul>
      {q.hibou.reflechit && <p className="hibou-reflechit" role="status"><HibouHumeur humeur="attentif" taille="petit" /> Le hibou lit ta question…</p>}
      {role === 'eleve' && q.hibou.erreur && !attendProf && (
        <div className="encart" role="alert"><p>Le hibou n’a pas réussi à répondre. Ta question est gardée.</p>
          <button type="button" className="btn petit" disabled={occupe} onClick={() => void agir(() => api.post<QuestionComplete>(`questions/${id}/relancer/`))}>Réessayer</button></div>
      )}
      {role === 'eleve' && avecHibou && !q.pour_prof && q.etat !== 'compris' && !q.hibou.reflechit && (
        <button type="button" className={`btn${q.hibou.conseille_prof || q.hibou.erreur ? '' : ' ghost'}`} disabled={occupe} onClick={() => modifier({ transmettre: true })}>Envoyer tout l’échange à mon prof</button>
      )}
      {role === 'eleve' && attendProf && <p className="discret" role="status">C’est chez ton prof. Sa réponse arrivera ici et dans « Mes questions ».</p>}
      {role === 'eleve' && q.etat === 'repondu' && !q.hibou.erreur && <button type="button" className="btn" disabled={occupe} onClick={() => modifier({ comprise: true })}>J’ai compris</button>}
      {role === 'eleve' && q.etat === 'compris' && <p className="succes" role="status">Bravo, c’est compris !</p>}
      <form className="reponse" onSubmit={(e: FormEvent) => { e.preventDefault(); envoyer(parleAuHibou ? 'hibou' : 'prof') }}>
        <Redaction b={b} changer={setB} occupe={occupe} surActif={setMicro} libelle={role === 'prof' ? 'Ta réponse' : 'Ajouter un message'}
          placeholder={role === 'prof' ? 'Les formules s’écrivent entre $ et $' : undefined} />
        <div className="actions">
          <button className="btn" type="submit" disabled={occupe || micro || estVide(b) || q.hibou.reflechit}>{role === 'prof' ? 'Répondre' : parleAuHibou ? 'Envoyer au hibou' : 'Envoyer au prof'}</button>
          {role === 'prof' && <button type="button" className="btn ghost" disabled={occupe} onClick={() => modifier({ classee: !(q.etat === 'close' || q.etat === 'compris') })}>{q.etat === 'close' || q.etat === 'compris' ? 'Rouvrir' : 'Classer'}</button>}
        </div>
      </form>
      <MessageErreur erreur={refus} />
    </div>
  )
}

// --- Dans la leçon ----------------------------------------------------------------------------------------------------

function Cible({ lecon, repere, choisir }: { lecon: LeconQuestions; repere: number; choisir: (n: number) => void }) {
  const [ouvert, setOuvert] = useState(false)
  const actuel = lecon.reperes.find((r) => r.n === repere)
  const options = [{ n: 0, type: 'lecon', titre: 'Toute la leçon' }, ...lecon.reperes]
  return (
    <div className="cible">
      <p><span className="discret">Ta question porte sur :</span> <strong><TexteMath texte={actuel?.titre ?? 'Toute la leçon'} /></strong>{' '}
        <button type="button" className="lien-bouton" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>{ouvert ? 'Fermer la liste' : 'Changer'}</button></p>
      {ouvert && (
        <ul className="cible-choix">
          {options.map((r) => (
            <li key={r.n}><button type="button" aria-pressed={r.n === (actuel?.n ?? 0)} className={r.type === 'exercice' ? 'exercice' : ''}
              onClick={() => { choisir(r.n); setOuvert(false) }}><TexteMath texte={r.titre} /></button></li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function PanneauQuestion({ groupe, slug, cle, titre, repere, fermer }: {
  groupe: string; slug: string; cle: string; titre: string; repere: number; fermer: () => void
}) {
  const url = `groupes/${groupe}/parcours/${slug}/etapes/${cle}/questions/`
  const lecon = useDonnees(() => api.get<LeconQuestions>(url), [url])
  const [cible, setCible] = useState(repere)
  const [b, setB] = useState<Brouillon>(VIDE)
  const [occupe, setOccupe] = useState(false)
  const [micro, setMicro] = useState(false)
  const [erreur, setErreur] = useState<Error | null>(null)
  const [ouverte, setOuverte] = useState<{ id: string; depart?: QuestionComplete } | null>(null)
  const boite = useRef<HTMLElement>(null)
  const id = useId()
  useEffect(() => { setCible(repere); setOuverte(null) }, [repere])
  useEffect(() => {
    const avant = document.activeElement as HTMLElement | null
    boite.current?.focus()
    const touche = (e: KeyboardEvent) => { if (e.key === 'Escape') fermer() }
    window.addEventListener('keydown', touche)
    return () => { window.removeEventListener('keydown', touche); avant?.focus?.() }
  // Une seule fois : le focus ne doit pas sauter à chaque lettre tapée.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const d = lecon.donnees
  async function poser(vers: 'prof' | 'hibou') {
    if (occupe) return
    setOccupe(true)
    setErreur(null)
    try {
      const q = await api.post<QuestionComplete>(url, enFormulaire(b, { vers, repere: String(cible) }))
      setB(VIDE)
      setOuverte({ id: q.id, depart: q })
      lecon.recharger()
    } catch (e) {
      setErreur(e as Error)
      if (e instanceof ErreurApi && e.donnees.code === 'hibou_indisponible') lecon.recharger()
    } finally { setOccupe(false) }
  }
  const hibou = d?.hibou
  return (
    <aside className="panneau-question" role="dialog" aria-labelledby={id} tabIndex={-1} ref={boite}>
      <header>
        {ouverte && <button type="button" className="btn ghost petit" onClick={() => { setOuverte(null); lecon.recharger() }}>Retour</button>}
        <h2 id={id}>{ouverte ? 'Ta question' : 'Une question ?'}</h2>
        <button type="button" className="panneau-fermer" aria-label="Fermer" onClick={fermer}><Pictogramme nom="fermer" /></button>
      </header>
      <div className="panneau-corps">
        {ouverte ? <Conversation key={ouverte.id} id={ouverte.id} role="eleve" depart={ouverte.depart} hibouOuvert={hibou?.visible === true && !hibou.raison} /> : (
          <>
            {!d && !lecon.erreur && <Chargement lignes={1} />}
            <MessageErreur erreur={lecon.erreur} onReessayer={lecon.recharger} />
            {d && (
              <>
                <p className="discret panneau-lecon">{titre}</p>
                <Cible lecon={d} repere={cible} choisir={setCible} />
                <Redaction b={b} changer={setB} occupe={occupe} surActif={setMicro} libelle="Qu’est-ce qui bloque ? (facultatif)" placeholder="Par exemple : je ne comprends pas le passage de la ligne 3 à la ligne 4" />
                {hibou?.visible && (
                  <>
                    <button type="button" className="btn btn-grand" disabled={occupe || micro || Boolean(hibou.raison) || Boolean(b.vocal)} onClick={() => void poser('hibou')}>Demander au hibou (IA)</button>
                    <p className="discret">{hibou.raison ?? (b.vocal ? 'Le hibou ne sait pas écouter un vocal : envoie-le à ton prof.' : 'Le hibou est une intelligence artificielle. Il peut se tromper, et ton prof peut relire vos échanges. N’écris pas ton nom ni ton numéro.')} <a href="/guide-hibou" target="_blank" rel="noopener">Bien l’utiliser</a></p>
                  </>
                )}
                <button type="button" className={`btn btn-grand${hibou?.visible ? ' ghost' : ''}`} disabled={occupe || micro} onClick={() => void poser('prof')}>{occupe ? 'Envoi…' : 'Demander à mon prof'}</button>
                <MessageErreur erreur={erreur} />
                {d.questions.length > 0 && (
                  <section className="questions-lecon"><h3>Tes questions sur cette leçon</h3>
                    <ul>{d.questions.map((q) => <li key={q.id}><button type="button" onClick={() => setOuverte({ id: q.id })}><strong><TexteMath texte={q.cible_titre || 'Toute la leçon'} /></strong>{q.texte && <span className="extrait-texte">{q.texte}</span>}<Etat q={q} /></button></li>)}</ul>
                  </section>
                )}
              </>
            )}
          </>
        )}
      </div>
    </aside>
  )
}

// --- Les pages --------------------------------------------------------------------------------------------------------

function ListeQuestions({ questions, vers, role }: { questions: QuestionRecue[]; vers: (q: QuestionRecue) => string; role: Role }) {
  return (
    <ul className="liste-questions">
      {questions.map((q) => (
        <li key={q.id}>
          <Link to={vers(q)}>
            <span className="question-ligne">{role === 'prof' ? <strong>{q.eleve} <span className="discret">· {q.classe}</span></strong> : <strong>{q.parcours_titre}</strong>}<Etat q={q} role={role} /></span>
            <span><Lieu q={q} /></span>
            {q.texte && <span className="extrait-texte">{q.texte}</span>}
            <span className="discret">{depuis(q.active_le)}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** « Mes questions » : tout ce que l'élève a demandé, rien ne disparaît. Pas de formulaire : une question naît dans une leçon. */
export function PageMesQuestions() {
  const { groupe = '' } = useParams()
  const l = useDonnees(() => api.get<QuestionRecue[]>(`groupes/${groupe}/mes-questions/`), [groupe])
  return (
    <Cadre titre="Mes questions">
      <Retour vers={`/classe/${groupe}/tableau`} libelle="Retour à l'accueil" />
      {l.chargement && !l.donnees && <Chargement />}
      <MessageErreur erreur={l.erreur} onReessayer={l.recharger} />
      {l.donnees?.length === 0 && <Vide hibou titre="Aucune question pour l’instant" texte="Dans une leçon, touche « Une question ? » : ton prof saura exactement où tu bloques." />}
      {l.donnees && <ListeQuestions role="eleve" questions={l.donnees} vers={(q) => `/classe/${groupe}/questions/${q.id}`} />}
    </Cadre>
  )
}

function EnteteQuestion({ q, classe }: { q: QuestionComplete; classe: string }) {
  return (
    <p className="question-entete">{q.parcours_titre} › <Lieu q={q} />{' '}
      {q.lecon_disponible && <Link className="btn ghost petit" to={`/classe/${classe}/${q.parcours}/${q.cle_etape}${q.repere ? `?repere=${q.repere}` : ''}`}>Voir dans la leçon</Link>}</p>
  )
}

export function PageQuestionEleve() {
  const { groupe = '', question = '' } = useParams()
  const q = useDonnees(() => api.get<QuestionComplete>(`questions/${question}/`), [question])
  return (
    <Cadre titre="Ma question">
      <Retour vers={`/classe/${groupe}/questions`} libelle="Mes questions" />
      {q.chargement && !q.donnees && <Chargement />}
      <MessageErreur erreur={q.erreur} onReessayer={q.recharger} />
      {q.donnees && <div className="page-question"><EnteteQuestion q={q.donnees} classe={groupe} /><Conversation id={question} role="eleve" depart={q.donnees} hibouOuvert /></div>}
    </Cadre>
  )
}

type Filtre = 'attente' | 'toutes' | 'hibou'
export function PageQuestionsProf() {
  const [params, setParams] = useSearchParams()
  const lu = params.get('etat')
  const filtre: Filtre = lu === 'toutes' || lu === 'hibou' ? lu : 'attente'
  const l = useDonnees(() => api.get<{ questions: QuestionRecue[]; en_attente: number }>(`questions/?etat=${filtre}`), [filtre])
  const n = l.donnees?.en_attente ?? 0
  return (
    <Cadre titre="Questions des élèves">
      <Onglets<Filtre> libelle="Quelles questions" actif={filtre} changer={(x) => setParams(x === 'attente' ? {} : { etat: x }, { replace: true })}
        onglets={[{ id: 'attente', nom: n ? `À répondre (${n})` : 'À répondre' }, { id: 'toutes', nom: 'Toutes' }, { id: 'hibou', nom: 'Avec le hibou' }]} />
      <div role="tabpanel" id={`panneau-${filtre}`} aria-labelledby={`onglet-${filtre}`}>
        {l.chargement && <Chargement />}
        <MessageErreur erreur={l.erreur} onReessayer={l.recharger} />
        {!l.chargement && l.donnees?.questions.length === 0 && <Vide titre={filtre === 'attente' ? 'Aucune question en attente' : 'Rien ici pour l’instant'} />}
        {!l.chargement && l.donnees && <ListeQuestions role="prof" questions={l.donnees.questions} vers={(q) => `/prof/questions/${q.id}`} />}
      </div>
    </Cadre>
  )
}

export function PageQuestionProf() {
  const { question = '' } = useParams()
  const q = useDonnees(() => api.get<QuestionComplete>(`questions/${question}/?comme=prof`), [question])
  return (
    <Cadre titre={q.donnees?.eleve ? `Question de ${q.donnees.eleve}` : 'Question'}>
      <Retour vers="/prof/questions" libelle="Toutes les questions" />
      {q.chargement && !q.donnees && <Chargement />}
      <MessageErreur erreur={q.erreur} onReessayer={q.recharger} />
      {q.donnees && <div className="page-question"><p className="discret">{q.donnees.classe}</p><EnteteQuestion q={q.donnees} classe={q.donnees.groupe} /><Conversation id={question} role="prof" depart={q.donnees} /></div>}
    </Cadre>
  )
}
