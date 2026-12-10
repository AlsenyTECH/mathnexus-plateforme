/**
 * Lot 12 : préférences d'affichage (thème, taille du texte), gardées sur l'appareil.
 * Le thème « auto » suit le système (prefers-color-scheme) : rien n'est posé sur la page. Le stockage du
 * navigateur peut être refusé (navigation privée, réglages) : on retombe alors sur les valeurs par défaut,
 * sans jamais faire planter l'application.
 */
export type Theme = 'auto' | 'clair' | 'sombre'
export type Taille = 'petit' | 'normal' | 'grand' | 'tres-grand'
export interface Preferences { theme: Theme; taille: Taille }

const CLE = 'mathnexus:affichage'
export const THEMES: { id: Theme; nom: string }[] = [{ id: 'auto', nom: 'Auto' }, { id: 'clair', nom: 'Clair' }, { id: 'sombre', nom: 'Sombre' }]
export const TAILLES: { id: Taille; nom: string }[] = [
  { id: 'petit', nom: 'A−' }, { id: 'normal', nom: 'A' }, { id: 'grand', nom: 'A+' }, { id: 'tres-grand', nom: 'A++' },
]
const DEFAUT: Preferences = { theme: 'auto', taille: 'normal' }

export function lirePreferences(): Preferences {
  try {
    const brut = JSON.parse(localStorage.getItem(CLE) ?? '{}') as Partial<Preferences>
    return {
      theme: THEMES.some((t) => t.id === brut.theme) ? (brut.theme as Theme) : DEFAUT.theme,
      taille: TAILLES.some((t) => t.id === brut.taille) ? (brut.taille as Taille) : DEFAUT.taille,
    }
  } catch {
    return { ...DEFAUT }
  }
}

export function appliquerPreferences(p: Preferences, racine: HTMLElement = document.documentElement): void {
  if (p.theme === 'auto') racine.removeAttribute('data-theme')
  else racine.dataset.theme = p.theme === 'sombre' ? 'dark' : 'light'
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
