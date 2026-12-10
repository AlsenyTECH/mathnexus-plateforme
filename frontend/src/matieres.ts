/** Les matières d'une classe (lot 18), calculées à partir de ses parcours : couleur, dessin, progression. */
import type { ResumeParcours } from './api/types'
import { normaliser, type NomIllustration } from './illustrations'

export interface Matiere {
  nom: string
  couleur: string
  illustration: NomIllustration
  chapitres: number
  etapes: number
  validees: number
  pct: number
}

export function apparenceMatiere(nom: string): { couleur: string; illustration: NomIllustration } {
  const n = normaliser(nom)
  if (/physique|chimie/.test(n)) return { couleur: '#a8470a', illustration: 'onde' }
  if (/reseau|securite/.test(n)) return { couleur: '#14606a', illustration: 'reseau' }
  if (/informatique/.test(n)) return { couleur: '#5a35a0', illustration: 'arbre' }
  if (/svt|biologie|vie/.test(n)) return { couleur: '#1b7a43', illustration: 'arbre' }
  return { couleur: '#1c3bb0', illustration: 'geometrie' }
}

export function matieresDe(parcours: ResumeParcours[]): Matiere[] {
  const groupes = new Map<string, ResumeParcours[]>()
  for (const p of parcours) groupes.set(p.matiere, [...(groupes.get(p.matiere) ?? []), p])
  return [...groupes].map(([nom, liste]) => {
    const etapes = liste.reduce((s, p) => s + p.avancement.total, 0)
    const validees = liste.reduce((s, p) => s + p.avancement.validees, 0)
    return { nom, ...apparenceMatiere(nom), chapitres: liste.length, etapes, validees, pct: etapes ? Math.round((100 * validees) / etapes) : 0 }
  })
}
