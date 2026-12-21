/**
 * Lot 39 : la galerie de thèmes. Demande d'Alseny : « beaucoup de thèmes très jolis, des thèmes sombres, pas des
 * thèmes trop clairs qui fatiguent les yeux », dont un vrai noir.
 *
 * Comment ça marche :
 * - les thèmes « Jour » et « Nuit du Sahel » restent ceux de style/theme.css (lot 31) ;
 * - chaque autre thème est une petite fiche (`Fiche`) : une dizaine de couleurs, prises dans des palettes libres
 *   très utilisées (Catppuccin, Tokyo Night, Rosé Pine, Dracula, Nord, Everforest, Gruvbox, Kanagawa, Solarized,
 *   One Dark ; toutes sous licence MIT), parfois éclaircies pour passer les contrastes ;
 * - `jetonsDe` en tire toutes les variables CSS de l'application (--paper, --ink, --pen, --lateral-…), et
 *   preferences.ts les pose sur la page. Aucun fichier CSS par thème, aucune dépendance.
 * Chaque couleur de texte est vérifiée contre son fond par src/tests/lot39.test.ts (WCAG AA, 4,5:1 au moins).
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
  /** D'où viennent les couleurs, pour l'élève curieux (et la licence). */
  inspire: string
  base: Base
  fiche: Fiche
}

export const PALETTES: Palette[] = [
  {
    id: 'noir', nom: 'Noir', inspire: 'Noir profond, doux pour les écrans OLED', base: 'sombre',
    fiche: {
      fond: '#000000', carte: '#121215', barre: '#000000', trait: '#26262c', traitFort: '#3a3a42',
      texte: '#ececec', discret: '#a8a8b0', accent: '#f2b54a', surAccent: '#1b1404',
      vert: '#7fd8a4', rouge: '#ff8a80', second: '#8fbcff', violet: '#c9b3ff', orange: '#ffb07a',
      ciel1: '#050608', ciel2: '#1b2240',
    },
  },
  {
    id: 'moka', nom: 'Moka', inspire: 'Catppuccin Mocha', base: 'sombre',
    fiche: {
      fond: '#181825', carte: '#1e1e2e', barre: '#11111b', trait: '#313244', traitFort: '#45475a',
      texte: '#cdd6f4', discret: '#a6adc8', accent: '#cba6f7', surAccent: '#11111b',
      vert: '#a6e3a1', rouge: '#f38ba8', second: '#89b4fa', violet: '#b4befe', orange: '#fab387',
      ciel1: '#11111b', ciel2: '#3b2f5c',
    },
  },
  {
    id: 'tokyo', nom: 'Tokyo', inspire: 'Tokyo Night', base: 'sombre',
    fiche: {
      fond: '#16161e', carte: '#1a1b26', barre: '#13131a', trait: '#292e42', traitFort: '#3b4261',
      texte: '#c0caf5', discret: '#a9b1d6', accent: '#7aa2f7', surAccent: '#16161e',
      vert: '#9ece6a', rouge: '#f7768e', second: '#7dcfff', violet: '#bb9af7', orange: '#ff9e64',
      ciel1: '#13131a', ciel2: '#2a2f55',
    },
  },
  {
    id: 'rose', nom: 'Rosé', inspire: 'Rosé Pine', base: 'sombre',
    fiche: {
      fond: '#191724', carte: '#1f1d2e', barre: '#16141f', trait: '#26233a', traitFort: '#403d52',
      texte: '#e0def4', discret: '#a9a5c4', accent: '#c4a7e7', surAccent: '#191724',
      vert: '#9ccfd8', rouge: '#eb6f92', second: '#ebbcba', violet: '#c4a7e7', orange: '#f6c177',
      ciel1: '#16141f', ciel2: '#3a2e4f',
    },
  },
  {
    id: 'dracula', nom: 'Dracula', inspire: 'Dracula', base: 'sombre',
    fiche: {
      fond: '#21222c', carte: '#282a36', barre: '#191a21', trait: '#3a3d4e', traitFort: '#5a5f7a',
      texte: '#f8f8f2', discret: '#bdc0d6', accent: '#bd93f9', surAccent: '#191a21',
      vert: '#50fa7b', rouge: '#ff7b7b', second: '#ff79c6', violet: '#bd93f9', orange: '#ffb86c',
      ciel1: '#191a21', ciel2: '#44475a',
    },
  },
  {
    id: 'nord', nom: 'Nord', inspire: 'Nord (aurore boréale)', base: 'sombre',
    fiche: {
      fond: '#242933', carte: '#2e3440', barre: '#20242c', trait: '#3b4252', traitFort: '#4c566a',
      texte: '#eceff4', discret: '#c2cad8', accent: '#88c0d0', surAccent: '#20242c',
      vert: '#a3be8c', rouge: '#eb9aa3', second: '#9fbcd9', violet: '#d0aecb', orange: '#e6a48d',
      ciel1: '#20242c', ciel2: '#3b4a63',
    },
  },
  {
    id: 'foret', nom: 'Forêt', inspire: 'Everforest', base: 'sombre',
    fiche: {
      fond: '#232a2e', carte: '#2d353b', barre: '#1e2326', trait: '#3d484d', traitFort: '#4f585e',
      texte: '#d3c6aa', discret: '#a9b3a7', accent: '#a7c080', surAccent: '#1e2326',
      vert: '#83c092', rouge: '#f09c9d', second: '#8cc4bc', violet: '#d699b6', orange: '#e69875',
      ciel1: '#1e2326', ciel2: '#2f4038',
    },
  },
  {
    id: 'braise', nom: 'Braise', inspire: 'Gruvbox', base: 'sombre',
    fiche: {
      fond: '#1d2021', carte: '#282828', barre: '#171a1b', trait: '#3c3836', traitFort: '#504945',
      texte: '#ebdbb2', discret: '#bdae93', accent: '#fabd2f', surAccent: '#1d2021',
      vert: '#b8bb26', rouge: '#ff7060', second: '#8ec07c', violet: '#d3869b', orange: '#fe8019',
      ciel1: '#171a1b', ciel2: '#45362a',
    },
  },
  {
    id: 'vague', nom: 'Vague', inspire: 'Kanagawa (la Grande Vague)', base: 'sombre',
    fiche: {
      fond: '#16161d', carte: '#1f1f28', barre: '#121218', trait: '#2a2a37', traitFort: '#363646',
      texte: '#dcd7ba', discret: '#c8c093', accent: '#7e9cd8', surAccent: '#16161d',
      vert: '#98bb6c', rouge: '#e8808c', second: '#e6c384', violet: '#a08fc8', orange: '#ffa066',
      ciel1: '#121218', ciel2: '#2d4f67',
    },
  },
  {
    id: 'ocean', nom: 'Océan', inspire: 'Solarized', base: 'sombre',
    fiche: {
      fond: '#00212b', carte: '#002b36', barre: '#001b23', trait: '#073642', traitFort: '#0f4a59',
      texte: '#eee8d5', discret: '#a3b3b3', accent: '#2aa198', surAccent: '#001b23',
      vert: '#a3b81a', rouge: '#f57a73', second: '#5aaae6', violet: '#a3a7ec', orange: '#eb8455',
      ciel1: '#001b23', ciel2: '#0a4152',
    },
  },
  {
    id: 'atome', nom: 'Atome', inspire: 'One Dark', base: 'sombre',
    fiche: {
      fond: '#21252b', carte: '#282c34', barre: '#1b1f23', trait: '#3e4451', traitFort: '#4b5263',
      texte: '#dfe3ea', discret: '#abb2bf', accent: '#61afef', surAccent: '#1b1f23',
      vert: '#98c379', rouge: '#ef8a92', second: '#56b6c2', violet: '#c678dd', orange: '#d19a66',
      ciel1: '#1b1f23', ciel2: '#2c3a4f',
    },
  },
  {
    id: 'aube', nom: 'Aube', inspire: 'Rosé Pine Dawn (clair et doux)', base: 'clair',
    fiche: {
      fond: '#f2e9e1', carte: '#faf4ed', barre: '#faf4ed', trait: '#dfd5cc', traitFort: '#cecacd',
      texte: '#3b3657', discret: '#5f5a7c', accent: '#286983', surAccent: '#ffffff',
      vert: '#2f6b4f', rouge: '#a3405b', second: '#7a4f9e', violet: '#6c4f99', orange: '#9a5a12',
      ciel1: '#26233a', ciel2: '#3d3a63',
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

export function palette(id: string): Palette | undefined {
  return PALETTES.find((p) => p.id === id)
}
