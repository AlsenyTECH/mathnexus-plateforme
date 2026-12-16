/**
 * Le graphique général du format 4 : il dessine ce que l'étape décrit en données (courbes, droites, points,
 * zones, curseurs, tangente, lectures), au lieu d'une figure écrite à la main par chapitre.
 *
 * Le dessin est un SVG : net à toute taille, lisible en thème sombre (les couleurs sont des variables CSS), et
 * rien ne tourne entre deux gestes — on redessine seulement quand un curseur bouge.
 */
import { compilerOuRien, type Calcul, type Valeurs } from './expression'

interface Trait { couleur?: string; pointille?: boolean; etiquette?: string }
export interface DonneesGraphique {
  titre?: string
  fenetre: [number, number, number, number]
  curseurs?: { nom: string; min: number; max: number; pas: number; init: number; etiquette?: string }[]
  courbes?: (Trait & { expr: string; de?: string; a?: string })[]
  droites?: (Trait & { x?: string; y?: string; a?: string; b?: string })[]
  points?: (Trait & { x: string; y: string })[]
  zones?: { de: number; a: number; sorte: 'permis' | 'interdit' }[]
  lectures?: { etiquette: string; expr: string }[]
  tangente?: { courbe: number; en: string }
}

const L = 640, H = 420, MARGE = 28
const COULEURS: Record<string, string> = {
  encre: 'var(--ink)', bleu: 'var(--pen)', rouge: 'var(--rouge)', vert: 'var(--prof)', orange: 'var(--accent)', violet: 'var(--violet,#7a4bc2)',
}
const echapper = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)

/** Un nombre à la française, court : 2,5 ; −3 ; +∞. */
export function ecrire(v: number, decimales = 2): string {
  if (Number.isNaN(v)) return 'n’existe pas'
  if (!Number.isFinite(v)) return v > 0 ? '+∞' : '−∞'
  const s = Number(v.toFixed(decimales)).toString().replace('.', ',')
  return s.replace('-', '−')
}

/** Les graduations « rondes » d'un axe : pas de 1, 2 ou 5 fois une puissance de dix, environ `cible` traits. */
export function graduations(min: number, max: number, cible = 8): number[] {
  const brut = (max - min) / cible
  const puissance = Math.pow(10, Math.floor(Math.log10(brut)))
  const pas = [1, 2, 5, 10].map((k) => k * puissance).find((p) => p >= brut) ?? brut
  const traits: number[] = []
  for (let k = Math.ceil(min / pas); k * pas <= max + 1e-9; k++) traits.push(Number((k * pas).toPrecision(12)))
  return traits
}

/**
 * Découpe une courbe en morceaux continus : on lève le crayon quand la fonction n'existe pas (racine d'un
 * négatif, division par zéro) ou quand elle saute d'un bord à l'autre (asymptote verticale).
 */
export function morceaux(f: (x: number) => number, fenetre: number[], de?: number, a?: number, n = 480): [number, number][][] {
  const [xmin, xmax, ymin, ymax] = fenetre
  const debut = Math.max(xmin, de ?? xmin), fin = Math.min(xmax, a ?? xmax)
  const hauteur = ymax - ymin
  const resultat: [number, number][][] = []
  let courant: [number, number][] = []
  let precedent = NaN
  for (let i = 0; i <= n; i++) {
    const x = debut + ((fin - debut) * i) / n
    const y = f(x)
    const saut = Number.isFinite(precedent) && Math.abs(y - precedent) > hauteur * 1.5
    if (!Number.isFinite(y) || saut) {
      if (courant.length > 1) resultat.push(courant)
      courant = []
      precedent = Number.isFinite(y) ? y : NaN
      if (Number.isFinite(y)) courant.push([x, Math.max(ymin - hauteur, Math.min(ymax + hauteur, y))])
      continue
    }
    courant.push([x, Math.max(ymin - hauteur, Math.min(ymax + hauteur, y))])
    precedent = y
  }
  if (courant.length > 1) resultat.push(courant)
  return resultat
}

interface Prepare {
  donnees: DonneesGraphique
  courbes: { f: Calcul; de: Calcul | null; a: Calcul | null }[]
  droites: Record<string, Calcul>[]
  points: { x: Calcul; y: Calcul }[]
  lectures: Calcul[]
  tangente: Calcul | null
}

function preparer(d: DonneesGraphique): Prepare {
  const noms = (d.curseurs ?? []).map((c) => c.nom)
  return {
    donnees: d,
    courbes: (d.courbes ?? []).map((c) => ({
      f: compilerOuRien(c.expr, ['x', ...noms]),
      de: c.de !== undefined ? compilerOuRien(c.de, noms) : null, a: c.a !== undefined ? compilerOuRien(c.a, noms) : null,
    })),
    droites: (d.droites ?? []).map((dr) => Object.fromEntries(
      (['x', 'y', 'a', 'b'] as const).filter((k) => dr[k] !== undefined).map((k) => [k, compilerOuRien(dr[k], noms)]),
    )),
    points: (d.points ?? []).map((p) => ({ x: compilerOuRien(p.x, noms), y: compilerOuRien(p.y, noms) })),
    lectures: (d.lectures ?? []).map((l) => compilerOuRien(l.expr, noms)),
    tangente: d.tangente ? compilerOuRien(d.tangente.en, noms) : null,
  }
}

/** Le SVG du graphique pour les valeurs données des curseurs (fonction pure : c'est elle que les tests vérifient). */
export function dessiner(d: DonneesGraphique, valeurs: Valeurs = {}, prepare: Prepare = preparer(d)): string {
  const [xmin, xmax, ymin, ymax] = d.fenetre
  const X = (x: number) => MARGE + ((x - xmin) / (xmax - xmin)) * (L - 2 * MARGE)
  const Y = (y: number) => H - MARGE - ((y - ymin) / (ymax - ymin)) * (H - 2 * MARGE)
  const n = (v: number) => Number(v.toFixed(1))
  const trait = (t: Trait) => `stroke="${COULEURS[t.couleur ?? 'encre'] ?? COULEURS.encre}"${t.pointille ? ' stroke-dasharray="6 5"' : ''}`
  const p: string[] = []
  p.push(`<defs><clipPath id="zone-trace"><rect x="${MARGE}" y="${MARGE}" width="${L - 2 * MARGE}" height="${H - 2 * MARGE}"/></clipPath></defs>`)
  for (const z of d.zones ?? []) {
    p.push(`<rect class="g-zone g-${z.sorte}" x="${n(X(Math.max(xmin, z.de)))}" y="${MARGE}" width="${n(X(Math.min(xmax, z.a)) - X(Math.max(xmin, z.de)))}" height="${H - 2 * MARGE}"/>`)
  }
  for (const gx of graduations(xmin, xmax)) {
    p.push(`<line class="g-grille" x1="${n(X(gx))}" y1="${MARGE}" x2="${n(X(gx))}" y2="${H - MARGE}"/>`)
    if (Math.abs(gx) > 1e-9) p.push(`<text class="g-nombre" x="${n(X(gx))}" y="${n(Math.min(H - 8, Math.max(MARGE + 12, Y(0) + 14)))}" text-anchor="middle">${ecrire(gx)}</text>`)
  }
  for (const gy of graduations(ymin, ymax, 6)) {
    p.push(`<line class="g-grille" x1="${MARGE}" y1="${n(Y(gy))}" x2="${L - MARGE}" y2="${n(Y(gy))}"/>`)
    if (Math.abs(gy) > 1e-9) p.push(`<text class="g-nombre" x="${n(Math.max(MARGE + 4, Math.min(L - MARGE - 4, X(0) - 6)))}" y="${n(Y(gy) + 4)}" text-anchor="end">${ecrire(gy)}</text>`)
  }
  if (ymin <= 0 && ymax >= 0) p.push(`<line class="g-axe" x1="${MARGE}" y1="${n(Y(0))}" x2="${L - MARGE}" y2="${n(Y(0))}"/>`)
  if (xmin <= 0 && xmax >= 0) p.push(`<line class="g-axe" x1="${n(X(0))}" y1="${MARGE}" x2="${n(X(0))}" y2="${H - MARGE}"/>`)
  p.push('<g clip-path="url(#zone-trace)">')
  ;(d.droites ?? []).forEach((dr, i) => {
    const c = prepare.droites[i]
    let x1 = xmin, y1 = 0, x2 = xmax, y2 = 0, ex = xmax, ey = 0
    if (c.x) { x1 = x2 = ex = c.x(valeurs); y1 = ymin; y2 = ymax; ey = ymax } else if (c.y) { y1 = y2 = ey = c.y(valeurs) } else {
      const a = c.a(valeurs), b = c.b(valeurs); y1 = a * xmin + b; y2 = a * xmax + b; ey = y2
    }
    if (![x1, y1, x2, y2].every(Number.isFinite)) return
    p.push(`<line class="g-droite" ${trait(dr)} x1="${n(X(x1))}" y1="${n(Y(y1))}" x2="${n(X(x2))}" y2="${n(Y(y2))}"/>`)
    if (dr.etiquette) p.push(`<text class="g-etiquette" x="${n(Math.min(L - MARGE - 6, X(ex) + (c.x ? 6 : -6)))}" y="${n(Math.max(MARGE + 14, Math.min(H - MARGE - 6, Y(ey) + (c.x ? 16 : -6))))}" text-anchor="${c.x ? 'start' : 'end'}" fill="${COULEURS[dr.couleur ?? 'encre']}">${echapper(dr.etiquette)}</text>`)
  })
  ;(d.courbes ?? []).forEach((courbe, i) => {
    const c = prepare.courbes[i]
    const f = (x: number) => c.f({ ...valeurs, x })
    for (const m of morceaux(f, d.fenetre, c.de?.(valeurs), c.a?.(valeurs))) {
      p.push(`<polyline class="g-courbe" ${trait(courbe)} points="${m.map(([x, y]) => `${n(X(x))},${n(Y(y))}`).join(' ')}"/>`)
    }
  })
  if (d.tangente && prepare.tangente && prepare.courbes[d.tangente.courbe - 1]) {
    const f = (x: number) => prepare.courbes[d.tangente!.courbe - 1].f({ ...valeurs, x })
    const a = prepare.tangente(valeurs), h = (xmax - xmin) / 2000
    const pente = (f(a + h) - f(a - h)) / (2 * h), ya = f(a)
    if (Number.isFinite(pente) && Number.isFinite(ya)) {
      p.push(`<line class="g-tangente" x1="${n(X(xmin))}" y1="${n(Y(ya + pente * (xmin - a)))}" x2="${n(X(xmax))}" y2="${n(Y(ya + pente * (xmax - a)))}"/>`)
      p.push(`<circle class="g-point" fill="var(--accent)" cx="${n(X(a))}" cy="${n(Y(ya))}" r="5"/>`)
    }
  }
  p.push('</g>')
  ;(d.points ?? []).forEach((pt, i) => {
    const x = prepare.points[i].x(valeurs), y = prepare.points[i].y(valeurs)
    const couleur = COULEURS[pt.couleur ?? 'encre'] ?? COULEURS.encre
    if (!Number.isFinite(x)) return
    if (!Number.isFinite(y)) {   // le point n'existe pas : un rond vide sur l'axe, pour le montrer
      p.push(`<circle class="g-point g-absent" stroke="${couleur}" cx="${n(X(x))}" cy="${n(Y(Math.max(ymin, Math.min(ymax, 0))))}" r="5"/>`)
      return
    }
    if (y < ymin || y > ymax || x < xmin || x > xmax) return
    p.push(`<circle class="g-point" fill="${couleur}" cx="${n(X(x))}" cy="${n(Y(y))}" r="5"/>`)
    if (pt.etiquette) p.push(`<text class="g-etiquette" x="${n(X(x) + 8)}" y="${n(Y(y) - 8)}" fill="${couleur}">${echapper(pt.etiquette)}</text>`)
  })
  return p.join('')
}

/** La phrase lue sous le graphique (et par les lecteurs d'écran) : « x = 4,5 · f(x) = 2,69 ». */
export function lectures(d: DonneesGraphique, valeurs: Valeurs, prepare: Prepare = preparer(d)): string {
  const parts = (d.curseurs ?? []).map((c) => `${c.etiquette ?? c.nom} = ${ecrire(valeurs[c.nom])}`)
  ;(d.lectures ?? []).forEach((l, i) => parts.push(`${l.etiquette} = ${ecrire(prepare.lectures[i](valeurs), 3)}`))
  return parts.join(' · ')
}

let compteur = 0

/** Monte un graphique dans un élément. Renvoie la fonction de démontage (rien à arrêter : pas de minuteur). */
export function monterGraphique(el: HTMLElement, d: DonneesGraphique): () => void {
  const prepare = preparer(d)
  const valeurs: Valeurs = Object.fromEntries((d.curseurs ?? []).map((c) => [c.nom, c.init]))
  const numero = ++compteur
  el.className = 'graphique'
  el.replaceChildren()
  if (d.titre) { const t = document.createElement('p'); t.className = 'graphique-titre'; t.textContent = d.titre; el.append(t) }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', `0 0 ${L} ${H}`)
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', d.titre || 'Graphique')
  el.append(svg)
  const lecture = document.createElement('p')
  lecture.className = 'graphique-lecture'
  lecture.setAttribute('aria-live', 'polite')
  const redessiner = () => {
    // Le SVG est écrit par dessiner() à partir de nombres et d'étiquettes échappées : aucun HTML du paquet n'y entre.
    svg.innerHTML = dessiner(d, valeurs, prepare).replaceAll('zone-trace', `zone-trace-${numero}`)
    lecture.textContent = lectures(d, valeurs, prepare)
  }
  for (const c of d.curseurs ?? []) {
    const ligne = document.createElement('label')
    ligne.className = 'graphique-curseur'
    const nom = document.createElement('span')
    nom.textContent = c.etiquette ?? c.nom
    const champ = document.createElement('input')
    champ.type = 'range'
    champ.min = String(c.min); champ.max = String(c.max); champ.step = String(c.pas); champ.value = String(c.init)
    champ.addEventListener('input', () => { valeurs[c.nom] = Number(champ.value); redessiner() })
    ligne.append(nom, champ)
    el.append(ligne)
  }
  el.append(lecture)
  redessiner()
  return () => {}
}
