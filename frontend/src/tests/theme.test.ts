/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Lot 12 : les couleurs du système de design passent les contrastes WCAG AA, en clair comme en sombre. */
// Lu sur le disque : Vitest ne charge pas les CSS (css: false). Les polices : public/fonts, servies par Caddy.
const css = readFileSync(resolve(process.cwd(), 'src/style/theme.css'), 'utf8')

function bloc(selecteur: string): Record<string, string> {
  const debut = css.indexOf(selecteur)
  expect(debut, `bloc ${selecteur} absent`).toBeGreaterThanOrEqual(0)
  const corps = css.slice(css.indexOf('{', debut) + 1, css.indexOf('}', debut))
  return Object.fromEntries([...corps.matchAll(/--([\w-]+)\s*:\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]))
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contraste(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (l1 + 0.05) / (l2 + 0.05)
}

const PAIRES: [string, string][] = [
  ['ink', 'paper'], ['ink', 'surface'], ['muted', 'paper'], ['muted', 'surface'], ['muted-2', 'surface'],
  ['pen', 'surface'], ['pen', 'paper'], ['pen', 'pen-bg'], ['btn-fg', 'pen'], ['prof', 'surface'], ['prof', 'prof-bg'],
  ['rouge', 'surface'], ['rouge', 'rouge-bg'], ['accent', 'accent-bg'],
  ['accent', 'surface'], ['muted-2', 'paper'], ['ciel-texte', 'ciel-1'], ['ciel-texte', 'ciel-2'], ['ciel-or', 'ciel-2'], // lot 31
]

describe('lot 12 : système de design', () => {
  for (const [nom, selecteur] of [['clair', ':root{'], ['sombre', ':root[data-theme="dark"]']]) {
    it(`contrastes AA en mode ${nom}`, () => {
      const t = { ...bloc(':root{'), ...bloc(selecteur) }
      for (const [texte, fond] of PAIRES) {
        expect(t[texte], `--${texte}`).toBeTruthy()
        expect(t[fond], `--${fond}`).toBeTruthy()
        expect(contraste(t[texte], t[fond]), `${texte} sur ${fond}`).toBeGreaterThanOrEqual(4.5)
      }
    })
  }

  it('lot 31 : sarcelle le jour, ambre le soir, jamais de noir ni de blanc purs pour le fond et le texte', () => {
    const jour = bloc(':root{')
    const soir = { ...jour, ...bloc(':root[data-theme="dark"]') }
    expect(jour.pen.toLowerCase()).toBe('#0f5e63')
    expect(soir.pen.toLowerCase()).toBe('#f2b54a')
    for (const t of [jour, soir]) for (const nom of ['paper', 'ink']) expect(['#000000', '#ffffff']).not.toContain(t[nom].toLowerCase())
  })

  it('lot 31 : les deux blocs du soir (système et choix) portent les mêmes couleurs', () => {
    expect(bloc(':root:not([data-theme="light"])')).toEqual(bloc(':root[data-theme="dark"]'))
  })

  it('le mode sombre suit le système, sauf choix contraire', () => {
    expect(css).toMatch(/@media \(prefers-color-scheme: dark\)\{\s*:root:not\(\[data-theme="light"\]\)\{/)
  })

  it('les polices sont servies par le serveur (CSP inchangée : aucune adresse externe)', () => {
    for (const police of ['Atkinson Hyperlegible Next', 'Fraunces']) expect(css).toContain(`font-family:'${police}'`)
    expect(css).not.toMatch(/https?:\/\//)
    for (const m of css.matchAll(/url\((\/fonts\/[\w.-]+\.woff2)\)/g)) {
      expect(existsSync(resolve(process.cwd(), 'public' + m[1])), m[1]).toBe(true)
    }
  })

  it('la taille du texte est réglable', () => {
    for (const t of ['petit', 'grand', 'tres-grand']) expect(css).toContain(`:root[data-taille="${t}"]`)
  })

  it('les animations s’arrêtent si le système le demande', () => {
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
  })
})
