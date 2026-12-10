/**
 * Lot 24 : retrouver un parcours quand il y en a beaucoup (Administration › Parcours, « Rattacher un parcours »).
 * Des fonctions pures, testées à part (tests/recherche-parcours.test.ts) ; les écrans ne font que les appeler.
 */
import type { ParcoursCatalogue } from './api/types'
import { etatPublication } from './publication'

/** Minuscules, sans accents : « Équations » se trouve en tapant « equa ». */
export function normaliser(texte: string): string {
  return texte.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

export interface Filtres {
  texte: string
  matiere: string      // '' = toutes
  cycle: string        // '' = tous
  aRelire: boolean     // seulement ceux qui attendent une relecture
}

export const FILTRES_VIDES: Filtres = { texte: '', matiere: '', cycle: '', aRelire: false }

export function filtrer(liste: ParcoursCatalogue[], f: Filtres): ParcoursCatalogue[] {
  const mots = normaliser(f.texte).split(/\s+/).filter(Boolean)
  return liste.filter((p) => {
    if (f.matiere && p.matiere !== f.matiere) return false
    if (f.cycle && p.cycle !== f.cycle) return false
    if (f.aRelire && !etatPublication(p.versions).aRelire) return false
    const botte = normaliser([p.titre, p.slug, p.matiere, p.theme ?? '', p.niveau ?? ''].join(' '))
    return mots.every((m) => botte.includes(m))     // chaque mot tapé doit se trouver quelque part
  })
}

/** Les parcours regroupés par matière (matières et titres dans l'ordre alphabétique français). */
export function grouperParMatiere(liste: ParcoursCatalogue[]): [string, ParcoursCatalogue[]][] {
  const groupes = new Map<string, ParcoursCatalogue[]>()
  for (const p of liste) groupes.set(p.matiere, [...(groupes.get(p.matiere) ?? []), p])
  const ordre = (a: string, b: string) => a.localeCompare(b, 'fr', { sensitivity: 'base' })
  return [...groupes.entries()]
    .sort(([a], [b]) => ordre(a, b))
    .map(([m, ps]) => [m, [...ps].sort((a, b) => ordre(a.titre, b.titre))])
}

/** Les valeurs distinctes d'un champ, triées, pour remplir un filtre. */
export function valeurs(liste: ParcoursCatalogue[], champ: 'matiere' | 'cycle'): string[] {
  return [...new Set(liste.map((p) => p[champ]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'))
}
