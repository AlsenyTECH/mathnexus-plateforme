/** Géométrie de la constellation MathNexus (lot 23) : les sciences, leurs places, les tracés. Voir Nexus.tsx. */
export const SCIENCES = [
  { nom: 'Physique', formule: 'F = m·a' },
  { nom: 'Chimie', formule: 'PV = nRT' },
  { nom: 'Biologie', formule: 'dN/dt = rN' },
  { nom: 'Médecine', formule: 'C(t) = C₀·e⁻ᵏᵗ' },
  { nom: 'Économie', formule: 'Cₙ = C₀(1 + t)ⁿ' },
  { nom: 'Informatique', formule: 'O(n log n)' },
  { nom: 'Cryptographie', formule: 'c ≡ mᵉ (mod n)' },
  { nom: 'Astronomie', formule: 'T² ∝ a³' },
] as const

/** Liens entre sciences voisines, plus deux « ponts » (bio-informatique, physique médicale). */
export const VOISINS: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0], [2, 5], [0, 3]]

export const C = 400            // centre du dessin (viewBox de 800 de large, y de 40 à 750)
export const R_CENTRE = 96      // rayon du disque des mathématiques
const ARRONDI = (n: number) => Math.round(n * 10) / 10

/** Position de chaque science : sur une ellipse, en partant du haut, dans le sens des aiguilles d'une montre. */
export const POSITIONS = SCIENCES.map((_, i) => {
  const a = (-90 + i * 45) * (Math.PI / 180)
  return { x: ARRONDI(C + 280 * Math.cos(a)), y: ARRONDI(C + 255 * Math.sin(a)), cos: Math.cos(a), sin: Math.sin(a) }
})

/** Le trajet d'une impulsion : du bord du disque central à la science, légèrement courbé. */
export function trajet(i: number) {
  const { x, y, cos, sin } = POSITIONS[i]
  const x0 = C + R_CENTRE * cos, y0 = C + R_CENTRE * sin
  const mx = (x0 + x) / 2 - 34 * sin, my = (y0 + y) / 2 + 34 * cos
  return `M${ARRONDI(x0)} ${ARRONDI(y0)}Q${ARRONDI(mx)} ${ARRONDI(my)} ${x} ${y}`
}

/** Un arc entre deux sciences, bombé vers l'extérieur. */
export function arc([a, b]: [number, number]) {
  const p = POSITIONS[a], q = POSITIONS[b]
  const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2
  const k = Math.abs(a - b) === 1 || Math.abs(a - b) === 7 ? 0.18 : -0.12
  return `M${p.x} ${p.y}Q${ARRONDI(mx + (mx - C) * k)} ${ARRONDI(my + (my - C) * k)} ${q.x} ${q.y}`
}

/** Où écrire le nom et la formule : au-dessus des sciences du haut, en dessous des autres (centrés à gauche et à
 *  droite, pour que les noms longs restent dans le dessin). */
export function etiquette(i: number) {
  const { x, y, cos, sin } = POSITIONS[i]
  const cote = Math.abs(cos) > 0.9
  const ancre: 'start' | 'end' | 'middle' = cote ? 'middle' : cos > 0.3 ? 'start' : cos < -0.3 ? 'end' : 'middle'
  const dx = cote ? 0 : 14 * Math.sign(Math.round(cos * 10))
  const haut = sin < -0.5
  return { x: ARRONDI(x + dx), nom: ARRONDI(haut ? y - 68 : y + 40), formule: ARRONDI(haut ? y - 28 : y + 80), ancre }
}

