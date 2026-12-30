/**
 * Aide à la correction par IA — éteinte par défaut : tant que le serveur n'est pas réglé (IA_ACTIVE), le bloc du
 * prof ne s'affiche pas du tout. L'IA propose, le prof décide : rien n'est recopié dans la correction à sa place.
 */
import { useState } from 'react'
import { api, ErreurApi } from '../api/client'
import { useDonnees } from '../composants/communs'

export interface Proposition { points: number[]; commentaire: string; erreurs: string[]; illisible: boolean }
interface Etat { active: boolean; possible: boolean; raison: string | null; reste_aujourd_hui: number; derniere: Proposition | null }

export function VueProposition({ p, bareme }: { p: Proposition; bareme: { intitule: string; points: number }[] }) {
  const n = (v: number) => String(v).replace('.', ',')
  return (
    <div className="proposition-ia">
      {p.illisible && <p className="encart">Une partie de la copie est illisible pour l’IA : vérifie ces lignes toi-même.</p>}
      <ul className="exercice-bareme">
        {bareme.map((l, i) => <li key={i}><span>{l.intitule}</span><span className="points">{n(p.points[i] ?? 0)} / {n(l.points)}</span></li>)}
      </ul>
      {p.commentaire && <p><strong>Commentaire proposé :</strong> {p.commentaire}</p>}
      {p.erreurs.length > 0 && <ul>{p.erreurs.map((e, i) => <li key={i}>{e}</li>)}</ul>}
      <p className="discret">C’est une proposition : rien n’est enregistré. Reporte ci-dessous ce que tu gardes, après avoir lu la copie.</p>
    </div>
  )
}

export function PropositionCorrection({ devoir, eleve, bareme }: { devoir: string; eleve: string; bareme: { intitule: string; points: number }[] }) {
  const url = `devoirs/${devoir}/eleves/${eleve}/ia/`
  const etat = useDonnees(() => api.get<Etat>(url), [url])
  const [proposition, setProposition] = useState<Proposition | null>(null)
  const [erreur, setErreur] = useState('')
  const [attente, setAttente] = useState(false)
  const e = etat.donnees
  if (!e || !e.active) return null
  const p = proposition ?? e.derniere
  async function demander() {
    setAttente(true); setErreur('')
    try {
      setProposition((await api.post<{ proposition: Proposition }>(`${url}proposer/`)).proposition)
    } catch (x) {
      setErreur(x instanceof ErreurApi ? x.message : 'La demande n’est pas partie : vérifie ta connexion.')
    } finally { setAttente(false) }
  }
  return (
    <section className="carte" aria-labelledby="titre-ia">
      <h2 id="titre-ia">Proposition de correction (IA)</h2>
      {!e.possible && <p className="discret">{e.raison}</p>}
      {e.possible && (
        <button type="button" className="btn ghost" disabled={attente} onClick={() => void demander()}>
          {attente ? 'Lecture de la copie…' : p ? 'Demander une nouvelle proposition' : 'Demander une proposition'}
        </button>
      )}
      {erreur && <p role="alert" className="erreur">{erreur}</p>}
      {p && <VueProposition p={p} bareme={bareme} />}
    </section>
  )
}

/** Fiche d'un élève (admin) : noter ou retirer l'accord pour que ses copies soient lues par l'IA. */
export function AccordIA({ eleve, mineur }: { eleve: string; mineur: boolean }) {
  const url = `admin/eleves/${eleve}/accord-ia/`
  const a = useDonnees(() => api.get<{ accord: boolean; active: boolean }>(url), [url])
  const [occupe, setOccupe] = useState(false)
  if (!a.donnees) return null
  const { accord, active } = a.donnees
  async function basculer() {
    setOccupe(true)
    try { if (accord) await api.delete(url); else await api.post(url); a.recharger() } finally { setOccupe(false) }
  }
  return (
    <section className="fiche-bloc" aria-label="Aide à la correction par IA">
      <h3>Aide à la correction par IA</h3>
      <p className="discret">
        {accord ? 'Accord noté : ses copies peuvent être lues par l’IA quand un professeur le demande.' : `Pas d’accord : ses copies ne sont jamais envoyées à l’IA.${mineur ? ' Pour un mineur, c’est l’accord écrit des parents.' : ''}`}
        {!active && ' L’aide n’est pas activée sur ce serveur pour l’instant.'}
      </p>
      <div className="actions-ligne">
        <button type="button" className="btn ghost" disabled={occupe} onClick={() => void basculer()}>{accord ? 'Retirer l’accord' : 'Noter l’accord'}</button>
      </div>
    </section>
  )
}

/** Lot 51 : l'accord pour poser ses questions au hibou. À part du précédent : ce n'est pas la même chose de laisser le
 *  prof se faire aider et de laisser son enfant parler à une IA. */
export function AccordHibou({ eleve, mineur }: { eleve: string; mineur: boolean }) {
  const url = `admin/eleves/${eleve}/accord-hibou/`
  const a = useDonnees(() => api.get<{ accord: boolean; active: boolean }>(url), [url])
  const [occupe, setOccupe] = useState(false)
  if (!a.donnees) return null
  const { accord, active } = a.donnees
  async function basculer() {
    setOccupe(true)
    try { if (accord) await api.delete(url); else await api.post(url); a.recharger() } finally { setOccupe(false) }
  }
  return (
    <section className="fiche-bloc" aria-label="Questions au hibou (IA)">
      <h3>Questions au hibou (IA)</h3>
      <p className="discret">
        {accord ? 'Accord noté : il peut poser ses questions de cours au hibou, une intelligence artificielle.' : `Pas d’accord : il ne peut écrire qu’à son prof.${mineur ? ' Pour un mineur, c’est l’accord écrit des parents.' : ''}`}
        {!active && ' Le hibou n’est pas activé sur ce serveur pour l’instant.'}
      </p>
      <div className="actions-ligne">
        <button type="button" className="btn ghost" disabled={occupe} onClick={() => void basculer()}>{accord ? 'Retirer l’accord pour le hibou' : 'Noter l’accord pour le hibou'}</button>
      </div>
    </section>
  )
}
