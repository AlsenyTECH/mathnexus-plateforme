/**
 * Lot 40 : l'accueil de l'élève ne montre qu'UNE chose à faire maintenant, puis la suite. Cette fonction choisit,
 * sans affichage, donc testée seule (tests/lot40.test.tsx).
 *
 * L'ordre : un devoir en retard ou à rendre dans les 48 heures ; sinon la leçon (un rattrapage passe déjà en tête,
 * le serveur s'en charge) ; sinon un devoir plus lointain ; sinon les erreurs à refaire.
 */
import type { SeanceDuJour } from './api/types'

export interface Action {
  genre: 'devoir' | 'lecon' | 'reviser'
  cle: string
  /** Le petit texte au-dessus du titre sur la grande carte : pourquoi c'est à faire. */
  quand: string
  titre: string
  detail: string
  bouton: string
  /** Le nom de l'action dans la liste « Ensuite ». */
  verbe: string
  lien: string
  retard: boolean
  presse: boolean
}

const HEURE = 3_600_000
const minutes = (n: number | null | undefined) => (n ? `${n} minutes` : '')

/** « aujourd'hui avant 18 h », « demain avant 18 h », « vendredi 8 janvier ». */
export function echeanceEnMots(iso: string, maintenant: Date): string {
  const d = new Date(iso)
  const jour = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const ecart = Math.round((jour(d) - jour(maintenant)) / (24 * HEURE))
  const m = d.getMinutes()
  const heure = d.getHours() === 23 && m >= 55 ? '' : ` avant ${d.getHours()} h${m ? ` ${String(m).padStart(2, '0')}` : ''}`
  if (ecart === 0) return `aujourd'hui${heure}`
  if (ecart === 1) return `demain${heure}`
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
}

export function choisirActions(s: SeanceDuJour, groupe: string, maintenant = new Date()): { principale: Action | null; ensuite: Action[] } {
  const devoirs: Action[] = s.devoirs.map((d) => {
    const retard = d.statut === 'en_retard'
    const presse = retard || (d.date_limite !== null && new Date(d.date_limite).getTime() - maintenant.getTime() <= 48 * HEURE)
    const evaluation = d.duree_min !== null || d.type === 'evaluation'
    const pour = d.date_limite ? echeanceEnMots(d.date_limite, maintenant) : ''
    const nom = evaluation ? 'mon évaluation' : 'mon devoir'
    return {
      genre: 'devoir', cle: d.id, retard, presse, titre: d.titre,
      quand: retard ? 'En retard' : pour ? `À rendre ${pour}` : 'À rendre',
      detail: d.duree_min ? `${d.duree_min} minutes, le temps démarre quand tu commences` : '',
      bouton: d.commence_le ? `Continuer ${nom}` : `Faire ${nom}`,
      verbe: `${evaluation ? 'Évaluation' : 'Devoir'}${retard ? ' en retard' : pour ? `, ${pour}` : ''}`,
      lien: `/classe/${groupe}/devoirs/${d.id}`,
    }
  })
  const lecons: Action[] = s.etapes.slice(0, 1).map((e) => ({
    genre: 'lecon', cle: `${e.parcours}/${e.cle}`, retard: false, presse: false, titre: e.titre,
    quand: e.rattrapage ? 'À revoir avant la suite' : ['Ta leçon', minutes(e.duree_min)].filter(Boolean).join(', '),
    detail: e.parcours_titre,
    bouton: e.commencee ? 'Continuer ma leçon' : 'Commencer ma leçon',
    verbe: e.commencee ? 'Continuer ma leçon' : 'Ma leçon',
    lien: `/classe/${groupe}/${e.parcours}/${e.cle}`,
  }))
  const n = s.revisions + (s.exercices_a_revoir ?? 0)
  const revisions: Action[] = n === 0 ? [] : [{
    genre: 'reviser', cle: 'reviser', retard: false, presse: false, titre: 'Refaire mes erreurs',
    quand: 'Pour bien retenir', detail: `${n} question${n > 1 ? 's' : ''}, ${Math.max(2, Math.round(n * 1.5))} minutes`,
    bouton: 'Refaire mes erreurs', verbe: 'Refaire mes erreurs', lien: `/classe/${groupe}/carnet`,
  }]
  const ordre = [...devoirs.filter((d) => d.presse), ...lecons, ...devoirs.filter((d) => !d.presse), ...revisions]
  return { principale: ordre[0] ?? null, ensuite: ordre.slice(1) }
}
