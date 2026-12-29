/** Lot 46 : supprimer un parcours (page Parcours) et le détacher d'une classe (page Classes › Gérer). Admin seul. */
import { useState, type FormEvent } from 'react'
import { api, ErreurApi } from '../api/client'
import type { BilanSuppression, GroupeAdmin, ParcoursCatalogue } from '../api/types'
import { Chargement, MessageErreur, useDonnees } from '../composants/communs'

/** Les erreurs de champ du serveur (« confirmation ») en un seul message lisible. */
const lisible = (e: unknown) => (e instanceof ErreurApi ? new Error(Object.values(e.champs()).join(' ') || e.message) : (e as Error))
const normal = (t: string) => t.split(/\s+/).filter(Boolean).join(' ').toLocaleLowerCase('fr')

/** « 3 tests, 1 devoir donné » : seulement ce qui existe. */
export function resumePerte(p: BilanSuppression['perdu']): string {
  const mots: [number, string, string][] = [
    [p.etapes, 'étape commencée ou terminée', 'étapes commencées ou terminées'], [p.tests, 'test', 'tests'],
    [p.exercices, 'réponse aux exercices', 'réponses aux exercices'], [p.devoirs, 'devoir donné', 'devoirs donnés'],
    [p.copies, 'copie rendue', 'copies rendues'], [p.pdf, 'PDF', 'PDF'],
  ]
  return mots.filter(([n]) => n > 0).map(([n, un, plusieurs]) => `${n} ${n > 1 ? plusieurs : un}`).join(', ')
}

/** Le panneau sous la ligne du parcours : le serveur dit ce qui serait perdu, puis on confirme. */
export function SuppressionParcours({ slug, fini, annuler }: { slug: string; fini: () => void; annuler: () => void }) {
  const url = `admin/contenus/parcours/${slug}/`
  const bilan = useDonnees(() => api.get<BilanSuppression>(url), [url])
  const [saisie, setSaisie] = useState('')
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<Error | null>(null)
  const b = bilan.donnees

  async function supprimer(e: FormEvent) {
    e.preventDefault()
    setOccupe(true)
    setErreur(null)
    try {
      await api.delete(url, { confirmation: saisie })
      fini()
    } catch (err) {
      setErreur(lisible(err))
      setOccupe(false)
    }
  }

  return (
    <form className="fiche-bloc danger suppression-parcours" onSubmit={(e) => void supprimer(e)} aria-label="Supprimer le parcours">
      {!b && bilan.chargement && <Chargement lignes={1} />}
      <MessageErreur erreur={bilan.erreur} onReessayer={bilan.recharger} />
      {b && (
        <>
          <p><strong>Supprimer « {b.titre} » ?</strong> Toutes ses versions seront effacées. On ne peut pas revenir en arrière.</p>
          {b.classes.length > 0 && <p>Il disparaîtra de : {b.classes.join(', ')}.</p>}
          {b.perdu.eleves > 0
            ? <p>Tu perdras aussi le travail de {b.perdu.eleves} élève{b.perdu.eleves > 1 ? 's' : ''} : {resumePerte(b.perdu)}. Pour le garder, détache plutôt le parcours de la classe (Classes › Gérer).</p>
            : <p>Aucun élève n’a travaillé dessus.{b.titre_exige && ` Seront aussi effacés : ${resumePerte(b.perdu)}.`}</p>}
          {b.titre_exige && (
            <label className="champ">Pour confirmer, tape « {b.titre} »
              <input value={saisie} onChange={(e) => setSaisie(e.target.value)} autoComplete="off" />
            </label>
          )}
          <MessageErreur erreur={erreur} />
        </>
      )}
      <div className="actions-ligne">
        {b && <button className="btn petit danger" type="submit" disabled={occupe || (b.titre_exige && normal(saisie) !== normal(b.titre))}>Supprimer définitivement</button>}
        <button className="btn petit ghost" type="button" onClick={annuler}>Annuler</button>
      </div>
    </form>
  )
}

/** Les parcours d'une classe, chacun avec « Détacher ». Le travail des élèves est gardé. */
export function ParcoursDeLaClasse({ groupe, catalogue, change }: {
  groupe: Pick<GroupeAdmin, 'id' | 'nom'>; catalogue: ParcoursCatalogue[]; change: () => void
}) {
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<Error | null>(null)
  const siens = catalogue.filter((p) => p.groupes.includes(groupe.id))

  async function detacher(p: ParcoursCatalogue) {
    if (!window.confirm(`Détacher « ${p.titre} » de ${groupe.nom} ? Les élèves ne le verront plus. Leur travail est gardé : il revient si tu rattaches le parcours.`)) return
    setOccupe(true)
    setErreur(null)
    try {
      await api.delete(`admin/groupes/${groupe.id}/parcours/${p.slug}/`)
      change()
    } catch (err) {
      setErreur(lisible(err))
    } finally {
      setOccupe(false)
    }
  }

  return (
    <section>
      <h3>Parcours de cette classe ({siens.length})</h3>
      {siens.length === 0 && <p className="discret">Aucun parcours dans cette classe.</p>}
      <ul className="parcours-classe">
        {siens.map((p) => (
          <li key={p.slug}>
            <span>{p.titre} <span className="discret">· {p.matiere}</span></span>
            <button type="button" className="btn ghost petit" disabled={occupe} onClick={() => void detacher(p)}>
              Détacher<span className="sr-only"> : {p.titre}</span>
            </button>
          </li>
        ))}
      </ul>
      <MessageErreur erreur={erreur} />
    </section>
  )
}
