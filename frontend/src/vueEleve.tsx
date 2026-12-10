/**
 * Lot 11 : « Voir comme un élève » (?vue=eleve) et mode présentation (?projeter=1).
 * Les deux réglages passent dans l'adresse pour survivre d'une étape à l'autre ; rien d'autre de l'adresse
 * n'est recopié. La vue élève ne donne aucun droit : le serveur décide (seul un prof peut la demander, et elle
 * ne peut que restreindre ce qu'il voit).
 */
import { Link, useSearchParams } from 'react-router-dom'

export function suffixeVue(params: URLSearchParams): string {
  const garde = new URLSearchParams()
  if (params.get('vue') === 'eleve') garde.set('vue', 'eleve')
  if (params.get('projeter') === '1') garde.set('projeter', '1')
  const s = garde.toString()
  return s ? `?${s}` : ''
}

export function useVue() {
  const [params] = useSearchParams()
  return { eleve: params.get('vue') === 'eleve', projeter: params.get('projeter') === '1', suffixe: suffixeVue(params) }
}

/** La touche pressée en mode présentation : clé de l'étape où aller, « quitter », ou rien. */
export function cibleClavier(touche: string, e: { precedente: string | null; suivante: string | null }): string | null {
  if (touche === 'ArrowRight' || touche === 'PageDown') return e.suivante
  if (touche === 'ArrowLeft' || touche === 'PageUp') return e.precedente
  if (touche === 'Escape') return 'quitter'
  return null
}

export function BandeauVueEleve({ retour }: { retour: string }) {
  return (
    <div className="bandeau-vue-eleve" role="status">
      <span><strong>Vue élève</strong> : tu vois ce que voient tes élèves (étapes ouvertes, évaluations). Rien n’est enregistré.</span>
      <Link className="btn ghost petit" to={retour}>Quitter la vue élève</Link>
    </div>
  )
}
