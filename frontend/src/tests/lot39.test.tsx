import { afterEach, describe, expect, it } from 'vitest'
import { appliquerPreferences, lirePreferences, THEMES } from '../preferences'
import { contraste, jetonsDe, NOMS_JETONS, PALETTES } from '../themes'

/** Lots 39 et 46 : les quatre thèmes (la page « Moi » est testée dans lot40.test.tsx). */
afterEach(() => { localStorage.clear(); document.documentElement.removeAttribute('style') })

// Chaque texte contre le fond où il est posé (WCAG AA : 4,5:1 ; le texte courant vise 7:1).
const PAIRES: [string, string, number][] = [
  ['ink', 'paper', 7], ['ink', 'surface', 7], ['muted', 'paper', 4.5], ['muted', 'surface', 4.5],
  ['pen', 'surface', 4.5], ['pen', 'paper', 4.5], ['pen-fonce', 'pen-bg', 4.5], ['btn-fg', 'pen', 4.5],
  ['prof', 'surface', 4.5], ['prof', 'prof-bg', 4.5], ['rouge', 'surface', 4.5], ['rouge', 'rouge-bg', 4.5],
  ['accent', 'surface', 4.5], ['accent', 'accent-bg', 4.5],
  ['lateral-texte', 'lateral-fond', 4.5], ['lateral-discret', 'lateral-fond', 4.5], ['lateral-actif-texte', 'lateral-actif', 4.5],
  ['etape-texte-0', 'surface', 4.5], ['etape-texte-1', 'surface', 4.5], ['etape-texte-2', 'surface', 4.5], ['etape-texte-3', 'surface', 4.5],
]

describe('lots 39 et 46 : les quatre thèmes', () => {
  it('quatre thèmes, pas un de plus : Auto, Jour, Nuit du Sahel et un vrai noir', () => {
    expect(THEMES.map((t) => t.nom)).toEqual(['Auto', 'Jour', 'Nuit du Sahel', 'Noir'])
    expect(THEMES.map((t) => t.id)).toEqual(['auto', 'clair', 'sombre', ...PALETTES.map((p) => p.id)])
    expect(PALETTES.find((p) => p.id === 'noir')!.fiche.fond).toBe('#000000')
  })

  for (const p of PALETTES) {
    it(`« ${p.nom} » : chaque texte est lisible sur son fond`, () => {
      const t = jetonsDe(p)
      for (const [texte, fond, seuil] of PAIRES) {
        expect(contraste(t[texte], t[fond]), `${p.id} : --${texte} sur --${fond}`).toBeGreaterThanOrEqual(seuil)
      }
      for (const ciel of [t['ciel-1'], t['ciel-2']]) {
        expect(contraste('#f1f4fa', ciel), `${p.id} : texte des bandeaux sur ${ciel}`).toBeGreaterThanOrEqual(4.5)
        expect(contraste('#ffd27a', ciel), `${p.id} : formule dorée des bandeaux sur ${ciel}`).toBeGreaterThanOrEqual(4.5)
      }
    })
  }

  it('choisir un thème pose sa base et ses couleurs ; revenir à « Jour » les retire toutes', () => {
    const racine = document.documentElement
    appliquerPreferences({ theme: 'noir', taille: 'normal', hibou: true })
    expect(racine.dataset.theme).toBe('dark')
    expect(racine.dataset.palette).toBe('noir')
    expect(racine.style.getPropertyValue('--paper')).toBe('#000000')
    appliquerPreferences({ theme: 'clair', taille: 'normal', hibou: true })
    expect(racine.dataset.theme).toBe('light')
    expect(racine.dataset.palette).toBeUndefined()
    for (const n of NOMS_JETONS) expect(racine.style.getPropertyValue(`--${n}`), n).toBe('')
  })

  it('un thème enregistré revient à la visite suivante ; un nom inconnu retombe sur « Auto »', () => {
    localStorage.setItem('mathnexus:affichage', JSON.stringify({ theme: 'noir', taille: 'grand' }))
    expect(lirePreferences()).toEqual({ theme: 'noir', taille: 'grand', hibou: true })
    localStorage.setItem('mathnexus:affichage', JSON.stringify({ theme: 'inconnu', taille: 'normal' }))
    expect(lirePreferences().theme).toBe('auto')
  })
  it('un thème retiré garde son esprit : sombre → Nuit du Sahel, clair → Jour, sans toucher au reste', () => {
    for (const ancien of ['moka', 'tokyo', 'rose', 'dracula', 'nord', 'foret', 'braise', 'vague', 'ocean', 'atome']) {
      localStorage.setItem('mathnexus:affichage', JSON.stringify({ theme: ancien, taille: 'grand', hibou: false }))
      expect(lirePreferences(), ancien).toEqual({ theme: 'sombre', taille: 'grand', hibou: false })
    }
    localStorage.setItem('mathnexus:affichage', JSON.stringify({ theme: 'aube', taille: 'petit' }))
    expect(lirePreferences()).toEqual({ theme: 'clair', taille: 'petit', hibou: true })
  })
})
