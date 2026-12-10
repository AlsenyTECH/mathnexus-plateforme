/** Logique du catalogue « Mes cours » (lot 13), sans affichage : testée à part. */
import type { ResumeParcours } from './api/types'

export function etatCarte(p: ResumeParcours) {
  const { validees, total } = p.avancement
  const pct = total ? Math.round((100 * validees) / total) : 0
  const ferme = !p.reprendre && validees === 0
  if (ferme) return { pct, ferme, etat: 'Pas encore ouvert', action: 'Découvrir' }
  if (total && validees >= total) return { pct: 100, ferme, etat: 'Terminé', action: 'Revoir' }
  if (validees > 0) return { pct, ferme, etat: `${pct} % fait`, action: 'Continuer' }
  return { pct, ferme, etat: 'À commencer', action: 'Découvrir' }
}

export function rangerParTheme(liste: ResumeParcours[], matiere: string) {
  const themes = new Map<string, ResumeParcours[]>()
  for (const p of liste.filter((x) => x.matiere === matiere)) {
    const nom = p.theme || 'Autres chapitres'
    themes.set(nom, [...(themes.get(nom) ?? []), p])
  }
  return [...themes].map(([nom, parcours]) => ({ nom, parcours }))
}

/** Le chapitre ouvert le plus récemment, s'il reste quelque chose à y faire. */
export function aReprendre(liste: ResumeParcours[]): ResumeParcours | null {
  const candidats = liste.filter((p) => p.derniere_activite && p.reprendre)
  candidats.sort((a, b) => (b.derniere_activite ?? '').localeCompare(a.derniere_activite ?? ''))
  return candidats[0] ?? null
}

export function duree(minutes: number): string {
  if (!minutes) return ''
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h ? `${h} h${m ? ` ${String(m).padStart(2, '0')}` : ''}` : `${m} min`
}
