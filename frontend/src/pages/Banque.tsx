/**
 * Lot 16 : la banque d'exercices par notion, partagée entre les profs d'une même organisation.
 *
 * Comment ça marche en React : `PageBanque` charge les données (useDonnees) et garde l'état de l'écran (filtre,
 * exercice en cours de modification, exercice à donner) ; `VueBanque` ne fait qu'afficher ce qu'on lui passe
 * (c'est elle qu'on teste). « Donner en devoir » crée un devoir libre par la route habituelle des devoirs.
 */
import { useState, type FormEvent } from 'react'
import { api, ErreurApi } from '../api/client'
import type { Exercice, Groupe } from '../api/types'
import { Cadre, Chargement, MessageErreur, useDonnees, Vide } from '../composants/communs'
import { ceSoir, TexteLibre } from './Devoirs'

const NIVEAUX = ['', 'Facile', 'Moyen', 'Difficile']

export function VueBanque({ exercices, donner, modifier, supprimer }: {
  exercices: Exercice[]
  donner: (e: Exercice) => void
  modifier: (e: Exercice) => void
  supprimer: (e: Exercice) => void
}) {
  const notions = [...new Set(exercices.map((e) => e.notion))]
  return (
    <>
      {notions.map((n) => (
        <section key={n} className="carte">
          <h2>{n}</h2>
          <ul className="liste-simple">
            {exercices.filter((e) => e.notion === n).map((e) => (
              <li key={e.id} className="exercice-banque">
                <p><strong>{e.titre}</strong> <span className="etiquette-section">{NIVEAUX[e.difficulte]}</span> <span className="discret">· {e.auteur}</span></p>
                <TexteLibre texte={e.enonce} />
                {e.corrige && <details><summary>Corrigé</summary><TexteLibre texte={e.corrige} /></details>}
                <p className="actions">
                  <button type="button" className="btn petit" onClick={() => donner(e)}>Donner en devoir<span className="sr-only"> : {e.titre}</span></button>
                  {e.modifiable && <>
                    <button type="button" className="btn ghost petit" onClick={() => modifier(e)}>Modifier<span className="sr-only"> {e.titre}</span></button>
                    <button type="button" className="btn ghost petit" onClick={() => supprimer(e)}>Supprimer<span className="sr-only"> {e.titre}</span></button>
                  </>}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}

function messageErreur(err: unknown): Error {
  return err instanceof ErreurApi ? new Error(Object.values(err.champs()).join(' ') || err.message) : (err as Error)
}

function FormulaireExercice({ exercice, fini }: { exercice: Exercice | null; fini: () => void }) {
  const [erreur, setErreur] = useState<Error | null>(null)
  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const donnees = {
      notion: f.get('notion'), titre: f.get('titre'), difficulte: Number(f.get('difficulte')),
      enonce: f.get('enonce'), corrige: f.get('corrige') ?? '',
    }
    try {
      if (exercice) await api.patch(`banque/${exercice.id}/`, donnees)
      else await api.post('banque/', donnees)
      fini()
    } catch (err) { setErreur(messageErreur(err)) }
  }
  return (
    <form className="carte formulaire" onSubmit={(e) => void envoyer(e)}>
      <h2>{exercice ? 'Modifier l’exercice' : 'Ajouter un exercice'}</h2>
      <div className="grille-2">
        <label className="champ">Notion<input name="notion" required maxLength={120} defaultValue={exercice?.notion} placeholder="Nombres complexes — forme exponentielle" /></label>
        <label className="champ">Titre<input name="titre" required maxLength={200} defaultValue={exercice?.titre} /></label>
      </div>
      <label className="champ">Difficulté
        <select name="difficulte" defaultValue={exercice?.difficulte ?? 1}>
          {[1, 2, 3].map((n) => <option key={n} value={n}>{NIVEAUX[n]}</option>)}
        </select>
      </label>
      <label className="champ">Énoncé <span className="champ-aide">(texte, formules entre $…$)</span>
        <textarea name="enonce" required rows={5} maxLength={20000} defaultValue={exercice?.enonce} />
      </label>
      <label className="champ">Corrigé <span className="champ-aide">(facultatif, jamais montré aux élèves)</span>
        <textarea name="corrige" rows={4} maxLength={20000} defaultValue={exercice?.corrige} />
      </label>
      <MessageErreur erreur={erreur} />
      <p className="actions"><button className="btn" type="submit">Enregistrer</button> <button className="btn ghost" type="button" onClick={fini}>Annuler</button></p>
    </form>
  )
}

function DonnerExercice({ exercice, fini }: { exercice: Exercice; fini: (message: string) => void }) {
  const classes = useDonnees(() => api.get<Groupe[]>('groupes/'), [])
  const [erreur, setErreur] = useState<Error | null>(null)
  const enseignees = classes.donnees?.filter((g) => g.mon_role === 'prof' || g.mon_role === 'admin') ?? []
  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const date = String(f.get('date_limite') || '')
    try {
      await api.post(`groupes/${f.get('groupe')}/devoirs/`, {
        type: 'libre', titre: exercice.titre, consigne: exercice.enonce,
        date_limite: date ? new Date(date).toISOString() : undefined,
      })
      fini(`« ${exercice.titre} » donné en devoir.`)
    } catch (err) { setErreur(messageErreur(err)) }
  }
  return (
    <form className="carte formulaire" onSubmit={(e) => void envoyer(e)}>
      <h2>Donner « {exercice.titre} » en devoir</h2>
      <div className="grille-2">
        <label className="champ">Classe
          <select name="groupe" required>{enseignees.map((g) => <option key={g.id} value={g.id}>{g.nom} · {g.annee_libelle}</option>)}</select>
        </label>
        <label className="champ">À rendre pour<input type="datetime-local" name="date_limite" defaultValue={ceSoir()} /></label>
      </div>
      <MessageErreur erreur={erreur ?? classes.erreur} />
      <p className="actions"><button className="btn" type="submit">Donner</button> <button className="btn ghost" type="button" onClick={() => fini('')}>Annuler</button></p>
    </form>
  )
}

export function PageBanque() {
  const [notion, setNotion] = useState('')
  const [q, setQ] = useState('')
  const [edition, setEdition] = useState<Exercice | null | 'nouveau'>(null)
  const [aDonner, setADonner] = useState<Exercice | null>(null)
  const [message, setMessage] = useState('')
  const params = new URLSearchParams({ ...(notion ? { notion } : {}), ...(q ? { q } : {}) }).toString()
  const liste = useDonnees(() => api.get<Exercice[]>(`banque/${params ? `?${params}` : ''}`), [params])
  const notions = useDonnees(() => api.get<{ notion: string; nombre: number }[]>('banque/notions/'), [liste.donnees])
  const recharger = () => { setEdition(null); liste.recharger() }
  return (
    <Cadre titre="Banque d’exercices">
      <p className="discret">Tes exercices et ceux des autres profs de ton établissement, rangés par notion.</p>
      <div className="barre-outils">
        <label className="champ">Notion
          <select value={notion} onChange={(e) => setNotion(e.target.value)}>
            <option value="">Toutes</option>
            {notions.donnees?.map((n) => <option key={n.notion} value={n.notion}>{n.notion} ({n.nombre})</option>)}
          </select>
        </label>
        <label className="champ">Chercher<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="mot de l’énoncé ou du titre" /></label>
        <button type="button" className="btn" onClick={() => setEdition('nouveau')}>Ajouter un exercice</button>
      </div>
      {message && <p className="succes" role="status">{message}</p>}
      {edition && <FormulaireExercice exercice={edition === 'nouveau' ? null : edition} fini={recharger} />}
      {aDonner && <DonnerExercice exercice={aDonner} fini={(m) => { setADonner(null); setMessage(m) }} />}
      {liste.chargement && <Chargement />}
      <MessageErreur erreur={liste.erreur} onReessayer={liste.recharger} />
      {liste.donnees?.length === 0 && <Vide titre="Aucun exercice" texte="Ajoute ton premier exercice : il servira à toutes tes classes." />}
      {liste.donnees && <VueBanque exercices={liste.donnees} donner={setADonner} modifier={setEdition}
        supprimer={(e) => { if (window.confirm(`Supprimer « ${e.titre} » de la banque ?`)) void api.delete(`banque/${e.id}/`).then(liste.recharger) }} />}
    </Cadre>
  )
}
