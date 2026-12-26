/**
 * Lot 12 : préférences d'affichage (thème, taille du texte), gardées sur l'appareil.
 * Le thème « auto » suit le système (prefers-color-scheme) : rien n'est posé sur la page. Le stockage du
 * navigateur peut être refusé (navigation privée, réglages) : on retombe alors sur les valeurs par défaut,
 * sans jamais faire planter l'application.
 * Lot 39 : en plus de Jour et Nuit du Sahel, les thèmes de themes.ts (« Noir » seul depuis le lot 46). Un tel thème pose sa base
 * (data-theme, pour tout ce qui distingue déjà le clair du sombre) et ses couleurs (variables CSS sur la page).
 */
import { jetonsDe, NOMS_JETONS, palette, PALETTES, THEMES_RETIRES } from './themes'

export type Theme = string
export type Taille = 'petit' | 'normal' | 'grand' | 'tres-grand'
/** Lot 40 : `hibou` : le hibou bouge et réagit aux réponses (sinon, son image fixe). */
export interface Preferences { theme: Theme; taille: Taille; hibou: boolean }

const CLE = 'mathnexus:affichage'
export const THEMES: { id: Theme; nom: string }[] = [
  { id: 'auto', nom: 'Auto' }, { id: 'clair', nom: 'Jour' }, { id: 'sombre', nom: 'Nuit du Sahel' },
  ...PALETTES.map((p) => ({ id: p.id, nom: p.nom })),
]
export const TAILLES: { id: Taille; nom: string }[] = [
  { id: 'petit', nom: 'A−' }, { id: 'normal', nom: 'A' }, { id: 'grand', nom: 'A+' }, { id: 'tres-grand', nom: 'A++' },
]
const DEFAUT: Preferences = { theme: 'auto', taille: 'normal', hibou: true }

export function lirePreferences(): Preferences {
  try {
    const brut = JSON.parse(localStorage.getItem(CLE) ?? '{}') as Partial<Preferences>
    const theme = THEMES_RETIRES[brut.theme ?? ''] ?? brut.theme
    return {
      theme: THEMES.some((t) => t.id === theme) ? (theme as Theme) : DEFAUT.theme,
      taille: TAILLES.some((t) => t.id === brut.taille) ? (brut.taille as Taille) : DEFAUT.taille,
      hibou: brut.hibou !== false,
    }
  } catch {
    return { ...DEFAUT }
  }
}

export function appliquerPreferences(p: Preferences, racine: HTMLElement = document.documentElement): void {
  const pal = palette(p.theme)
  if (p.theme === 'auto') racine.removeAttribute('data-theme')
  else racine.dataset.theme = p.theme === 'sombre' || pal?.base === 'sombre' ? 'dark' : 'light'
  // Les couleurs d'un thème de themes.ts passent devant celles des feuilles de style (style posé sur la page).
  for (const n of NOMS_JETONS) racine.style.removeProperty(`--${n}`)
  if (pal) {
    racine.dataset.palette = pal.id
    for (const [n, v] of Object.entries(jetonsDe(pal))) racine.style.setProperty(`--${n}`, v)
  } else {
    racine.removeAttribute('data-palette')
  }
  if (p.taille === 'normal') racine.removeAttribute('data-taille')
  else racine.dataset.taille = p.taille
}

export function enregistrerPreferences(p: Preferences): void {
  appliquerPreferences(p)
  try {
    localStorage.setItem(CLE, JSON.stringify(p))
  } catch {
    // stockage refusé : le choix vaut pour cette visite seulement
  }
}
