/**
 * Les thèmes en plus de « Jour » et « Nuit du Sahel » (qui restent dans style/theme.css, lot 31).
 * Lot 39 : une galerie de 12 thèmes. Lot 46 (26/12/2026, choix d'Alseny) : trop de choix ; il ne reste que « Noir ».
 *
 * Comment ça marche :
 * - un thème est une petite fiche (`Fiche`) : une dizaine de couleurs ;
 * - `jetonsDe` en tire toutes les variables CSS de l'application (--paper, --ink, --pen, --lateral-…), et
 *   preferences.ts les pose sur la page. Aucun fichier CSS par thème, aucune dépendance.
 * Chaque couleur de texte est vérifiée contre son fond par src/tests/lot39.test.tsx (WCAG AA, 4,5:1 au moins).
 */
export type Base = 'clair' | 'sombre'

/** Les couleurs d'un thème : la palette d'origine, en quelques rôles. */
interface Fiche {
  fond: string        // le fond de la page
  carte: string       // les cartes
  barre: string       // la barre latérale
  trait: string       // les bordures
  traitFort: string
  texte: string
  discret: string     // texte secondaire
  accent: string      // boutons, liens, élément actif
  surAccent: string   // texte posé sur l'accent
  vert: string
  rouge: string
  second: string      // une deuxième couleur vive
  violet: string
  orange: string
  ciel1: string       // le ciel des bandeaux (texte blanc dessus)
  ciel2: string
}

export interface Palette {
  id: string
  nom: string
  /** Une phrase qui décrit le thème (bulle de la vignette). */
  texte: string
  base: Base
  fiche: Fiche
}

export const PALETTES: Palette[] = [
  {
    id: 'noir', nom: 'Noir', texte: 'Noir profond, doux pour les écrans OLED', base: 'sombre',
    fiche: {
      fond: '#000000', carte: '#121215', barre: '#000000', trait: '#26262c', traitFort: '#3a3a42',
      texte: '#ececec', discret: '#a8a8b0', accent: '#f2b54a', surAccent: '#1b1404',
      vert: '#7fd8a4', rouge: '#ff8a80', second: '#8fbcff', violet: '#c9b3ff', orange: '#ffb07a',
      ciel1: '#050608', ciel2: '#1b2240',
    },
  },
]

/* ---------- couleurs : mélange et contraste (WCAG) ---------- */
function rvb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
}
/** `a` mélangé à `b`, avec la part `t` de `b` (0 → a, 1 → b). */
export function melanger(a: string, b: string, t: number): string {
  const [x, y] = [rvb(a), rvb(b)]
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')
}
function transparent(hex: string, alpha: number): string {
  const [r, g, b] = rvb(hex)
  return `rgba(${r},${g},${b},${alpha})`
}
export function luminance(hex: string): number {
  const [r, g, b] = rvb(hex).map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contraste(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (l1 + 0.05) / (l2 + 0.05)
}

/** Toutes les variables CSS d'un thème, sans les deux tirets (« paper » pour --paper). */
export function jetonsDe(p: Palette): Record<string, string> {
  const f = p.fiche
  const sombre = p.base === 'sombre'
  const versClair = (c: string, t: number) => melanger(c, sombre ? '#ffffff' : '#000000', t)
  const teinte = (c: string, t: number) => melanger(f.carte, c, t)   // un fond léger de la couleur c
  return {
    paper: f.fond, surface: f.carte, ink: f.texte, muted: f.discret, 'muted-2': f.discret,
    line: f.trait, 'line-fort': f.traitFort, grid: f.trait,
    pen: f.accent, 'pen-fonce': versClair(f.accent, 0.3), 'pen-bg': teinte(f.accent, sombre ? 0.16 : 0.12), 'btn-fg': f.surAccent,
    prof: f.vert, 'prof-bg': teinte(f.vert, 0.11), rouge: f.rouge, 'rouge-bg': teinte(f.rouge, 0.11),
    accent: f.second, 'accent-bg': teinte(f.second, 0.11),
    'ciel-1': f.ciel1, 'ciel-2': f.ciel2,
    'lateral-fond': f.barre, 'lateral-fond-2': f.barre, 'lateral-texte': f.texte, 'lateral-discret': f.discret,
    'lateral-fort': versClair(f.texte, 0.4), 'lateral-bord': f.trait, 'lateral-doux': f.carte,
    'lateral-actif': f.accent, 'lateral-actif-texte': f.surAccent, 'lateral-survol': f.carte, 'lateral-repere': f.orange,
    'fond-halo': transparent(f.accent, sombre ? 0.09 : 0.07), 'fond-halo-2': transparent(f.orange, 0.05),
    'etape-texte-0': f.discret, 'etape-texte-1': f.orange, 'etape-texte-2': f.violet, 'etape-texte-3': f.vert,
  }
}

/** Les noms de toutes les variables qu'un thème peut poser (pour les retirer en revenant à Jour ou Nuit). */
export const NOMS_JETONS = Object.keys(jetonsDe(PALETTES[0]))

/** Lot 46 : les thèmes retirés. Un appareil qui en avait choisi un reçoit le thème gardé le plus proche. */
export const THEMES_RETIRES: Record<string, string> = {
  aube: 'clair',
  moka: 'sombre', tokyo: 'sombre', rose: 'sombre', dracula: 'sombre', nord: 'sombre', foret: 'sombre',
  braise: 'sombre', vague: 'sombre', ocean: 'sombre', atome: 'sombre',
}

export function palette(id: string): Palette | undefined {
  return PALETTES.find((p) => p.id === id)
}
