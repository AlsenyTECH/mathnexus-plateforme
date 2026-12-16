/**
 * Atelier de géométrie (format 4, lot 29) : l'élève construit une figure avec des outils, puis la fait vérifier.
 *
 * Deux parties séparées :
 * - `Atelier` est le modèle : la liste des objets tracés et ce que fait chaque « toucher » selon l'outil choisi.
 *   Il ne connaît pas l'écran, donc il se teste sans navigateur ;
 * - `monterConstruction` est la vue : un SVG redessiné après chaque geste, une barre d'outils, un bouton « Vérifier ».
 *
 * Tout est écrit ici, sans bibliothèque : l'atelier pèse quelques kilo-octets et marche au doigt sur un téléphone
 * (on touche des points, on ne fait pas glisser). La vérification compare la figure aux `attendus` du paquet ;
 * elle se fait dans le navigateur parce que c'est de l'entraînement : il n'y a rien à cacher.
 */
import { nettoyer } from './nettoyage'

type P = [number, number]
export interface DonneesConstruction {
  titre?: string
  consigne: string
  fenetre: [number, number, number, number]
  grille: boolean
  tolerance: number
  outils: string[]
  donnes: ({ type: 'point'; nom: string; x: number; y: number } | { type: 'segment' | 'droite'; de: string; a: string } | { type: 'cercle'; centre: string; rayon: number })[]
  attendus: Attendu[]
}
export type Attendu =
  | { type: 'segment'; de: string; longueur: number }
  | { type: 'milieu' | 'mediatrice'; de: string; a: string }
  | { type: 'perpendiculaire' | 'parallele'; a: [string, string]; par: string }
  | { type: 'cercle'; centre: string; rayon: number }
  | { type: 'angle'; sommet: string; cote: string; mesure: number }
  | { type: 'triangle'; cotes: number[] }

export type Objet =
  | { type: 'point'; p: P; nom?: string; donne?: boolean }
  | { type: 'segment' | 'droite'; a: P; b: P; donne?: boolean }
  | { type: 'cercle'; c: P; r: number; donne?: boolean }
type Ligne = Extract<Objet, { type: 'segment' | 'droite' }>

export const OUTILS: Record<string, { nom: string; aide: string[] }> = {
  point: { nom: 'Point', aide: ['Touche l’endroit où placer le point.'] },
  segment: { nom: 'Segment', aide: ['Touche le premier point.', 'Touche le second point (ou une direction, si tu as écrit une longueur).'] },
  droite: { nom: 'Droite', aide: ['Touche un premier point de la droite.', 'Touche un second point.'] },
  cercle: { nom: 'Compas', aide: ['Touche le centre.', 'Touche un point du cercle (inutile si tu as écrit un rayon).'] },
  milieu: { nom: 'Milieu', aide: ['Touche le premier point.', 'Touche le second point.'] },
  perpendiculaire: { nom: 'Équerre', aide: ['Touche la droite ou le segment.', 'Touche le point par où passe la perpendiculaire.'] },
  parallele: { nom: 'Parallèle', aide: ['Touche la droite ou le segment.', 'Touche le point par où passe la parallèle.'] },
  angle: { nom: 'Rapporteur', aide: ['Écris l’angle, puis touche le sommet.', 'Touche un point du premier côté.'] },
}

const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1])
const milieu = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
/** Distance d'un point à la droite (ab). */
function ecartDroite(p: P, a: P, b: P): number {
  const l = dist(a, b)
  return l === 0 ? dist(p, a) : Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / l
}
/** Angle entre deux directions, en degrés, de 0 à 90 (une droite n'a pas de sens). */
function angleDroites(u: P, v: P): number {
  const cos = Math.abs(u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1)
  return (Math.acos(Math.min(1, cos)) * 180) / Math.PI
}
const direction = (l: { a: P; b: P }): P => [l.b[0] - l.a[0], l.b[1] - l.a[1]]
const ANGLE_TOLERE = 3

/** Les points nommés donnés par le paquet. */
function pointsNommes(d: DonneesConstruction): Record<string, P> {
  const points: Record<string, P> = {}
  for (const o of d.donnes) if (o.type === 'point') points[o.nom] = [o.x, o.y]
  return points
}

/** Les objets de départ (ce que le paquet donne), sous la forme interne. */
export function objetsDonnes(d: DonneesConstruction): Objet[] {
  const pts = pointsNommes(d)
  const objets: Objet[] = []
  for (const o of d.donnes) {
    if (o.type === 'point') objets.push({ type: 'point', p: [o.x, o.y], nom: o.nom, donne: true })
    else if (o.type === 'cercle') { if (pts[o.centre]) objets.push({ type: 'cercle', c: pts[o.centre], r: o.rayon, donne: true }) } else if (pts[o.de] && pts[o.a]) objets.push({ type: o.type, a: pts[o.de], b: pts[o.a], donne: true })
  }
  return objets
}

/** Vérifie la figure : pour chaque attendu, trouvé ou non, avec une phrase pour l'élève. */
export function verifier(d: DonneesConstruction, objets: Objet[]): { ok: boolean; texte: string }[] {
  const pts = pointsNommes(d)
  const tol = d.tolerance
  const traces = objets.filter((o) => !o.donne)
  const lignes = traces.filter((o): o is Ligne => o.type === 'segment' || o.type === 'droite')
  const passePar = (l: Ligne, p: P) => (l.type === 'droite' ? ecartDroite(p, l.a, l.b) <= tol : dist(l.a, p) <= tol || dist(l.b, p) <= tol || (ecartDroite(p, l.a, l.b) <= tol && dist(l.a, p) + dist(l.b, p) <= dist(l.a, l.b) + tol))
  return d.attendus.map((att) => {
    switch (att.type) {
      case 'segment': {
        const a = pts[att.de]
        const ok = lignes.some((l) => l.type === 'segment' && (dist(l.a, a) <= tol || dist(l.b, a) <= tol) && Math.abs(dist(l.a, l.b) - att.longueur) <= tol)
        return { ok, texte: `Un segment d’origine ${att.de} et de longueur ${String(att.longueur).replace('.', ',')}` }
      }
      case 'milieu': {
        const m = milieu(pts[att.de], pts[att.a])
        return { ok: traces.some((o) => o.type === 'point' && dist(o.p, m) <= tol), texte: `Le milieu de [${att.de}${att.a}]` }
      }
      case 'mediatrice': {
        const m = milieu(pts[att.de], pts[att.a]), ab: P = [pts[att.a][0] - pts[att.de][0], pts[att.a][1] - pts[att.de][1]]
        const ok = lignes.some((l) => ecartDroite(m, l.a, l.b) <= tol && Math.abs(angleDroites(direction(l), ab) - 90) <= ANGLE_TOLERE)
        return { ok, texte: `La médiatrice de [${att.de}${att.a}] : elle passe par le milieu et elle est perpendiculaire` }
      }
      case 'perpendiculaire':
      case 'parallele': {
        const ref: P = [pts[att.a[1]][0] - pts[att.a[0]][0], pts[att.a[1]][1] - pts[att.a[0]][1]]
        const cible = att.type === 'perpendiculaire' ? 90 : 0
        const ok = lignes.some((l) => passePar(l, pts[att.par]) && Math.abs(angleDroites(direction(l), ref) - cible) <= ANGLE_TOLERE)
        return { ok, texte: `La ${att.type === 'perpendiculaire' ? 'perpendiculaire' : 'parallèle'} à (${att.a[0]}${att.a[1]}) passant par ${att.par}` }
      }
      case 'cercle':
        return { ok: traces.some((o) => o.type === 'cercle' && dist(o.c, pts[att.centre]) <= tol && Math.abs(o.r - att.rayon) <= tol), texte: `Le cercle de centre ${att.centre} et de rayon ${String(att.rayon).replace('.', ',')}` }
      case 'angle': {
        const s = pts[att.sommet], cote: P = [pts[att.cote][0] - s[0], pts[att.cote][1] - s[1]]
        const ok = lignes.some((l) => {
          if (!passePar(l, s)) return false
          const a = angleDroites(direction(l), cote)   // 0 à 90
          if (l.type === 'droite') return Math.abs(a - Math.min(att.mesure, 180 - att.mesure)) <= ANGLE_TOLERE
          const autre = dist(l.a, s) <= tol ? l.b : l.a
          const v: P = [autre[0] - s[0], autre[1] - s[1]]
          const cos = (v[0] * cote[0] + v[1] * cote[1]) / (Math.hypot(...v) * Math.hypot(...cote) || 1)
          return Math.abs((Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI - att.mesure) <= ANGLE_TOLERE
        })
        return { ok, texte: `Un angle de ${att.mesure}° de sommet ${att.sommet}, avec [${att.sommet}${att.cote})` }
      }
      case 'triangle': {
        const segments = objets.filter((o): o is Ligne => o.type === 'segment')
        const sommets: P[] = []
        for (const s of segments) for (const p of [s.a, s.b]) if (!sommets.some((q) => dist(p, q) <= tol)) sommets.push(p)
        const relies = (p: P, q: P) => segments.some((s) => (dist(s.a, p) <= tol && dist(s.b, q) <= tol) || (dist(s.a, q) <= tol && dist(s.b, p) <= tol))
        let ok = false
        for (let i = 0; i < sommets.length && !ok; i++) for (let j = i + 1; j < sommets.length && !ok; j++) for (let k = j + 1; k < sommets.length && !ok; k++) {
          const [a, b, c] = [sommets[i], sommets[j], sommets[k]]
          if (!relies(a, b) || !relies(b, c) || !relies(a, c)) continue
          const cotes = [dist(a, b), dist(b, c), dist(a, c)].sort((x, y) => x - y)
          ok = cotes.every((v, n) => Math.abs(v - att.cotes[n]) <= tol) && traces.some((o) => o.type === 'segment')
        }
        return { ok, texte: `Un triangle de côtés ${att.cotes.map((v) => String(v).replace('.', ',')).join(', ')}` }
      }
    }
  })
}

/** Le modèle de l'atelier : les objets, l'outil choisi, et ce que fait chaque toucher. */
export class Atelier {
  objets: Objet[]
  outil: string
  etape = 0
  longueur: number | null = null   // longueur ou rayon écrit par l'élève (facultatif)
  angle: number | null = null
  private premier: P | null = null
  private ligne: Ligne | null = null
  private historique: number[] = []

  readonly d: DonneesConstruction

  constructor(d: DonneesConstruction) {
    this.d = d
    this.objets = objetsDonnes(d)
    this.outil = d.outils[0] ?? 'point'
  }

  choisir(outil: string): void { this.outil = outil; this.etape = 0; this.premier = null; this.ligne = null }
  aide(): string { return OUTILS[this.outil]?.aide[this.etape] ?? '' }
  peutAnnuler(): boolean { return this.historique.length > 0 }
  annuler(): void { const n = this.historique.pop(); if (n !== undefined) this.objets.length = n; this.choisir(this.outil) }
  recommencer(): void { this.objets = objetsDonnes(this.d); this.historique = []; this.choisir(this.outil) }

  /** Le point existant le plus proche (à `rayon` près), sinon l'endroit touché ramené sur le quadrillage au demi. */
  accrocher(p: P, rayon: number): P {
    let meilleur: P | null = null
    for (const o of this.objets) if (o.type === 'point' && dist(o.p, p) <= rayon && (!meilleur || dist(o.p, p) < dist(meilleur, p))) meilleur = o.p
    return meilleur ?? [Math.round(p[0] * 2) / 2, Math.round(p[1] * 2) / 2]
  }
  private ligneProche(p: P, rayon: number): Ligne | null {
    let meilleure: Ligne | null = null, ecart = rayon
    for (const o of this.objets) if ((o.type === 'segment' || o.type === 'droite') && ecartDroite(p, o.a, o.b) <= ecart) { meilleure = o; ecart = ecartDroite(p, o.a, o.b) }
    return meilleure
  }
  private ajouter(...objets: Objet[]): void {
    this.historique.push(this.objets.length)
    for (const o of objets) {
      if (o.type === 'point' && this.objets.some((x) => x.type === 'point' && dist(x.p, o.p) < 1e-6)) continue
      this.objets.push(o)
    }
    this.etape = 0; this.premier = null; this.ligne = null
  }

  /** Un toucher à l'endroit `brut` (en unités du dessin) ; `rayon` = la distance d'accroche, liée à la taille de l'écran. */
  toucher(brut: P, rayon = 0.4): void {
    const p = this.accrocher(brut, rayon)
    const o = this.outil
    if (o === 'point') return this.ajouter({ type: 'point', p })
    if (o === 'perpendiculaire' || o === 'parallele') {
      if (this.etape === 0) { const l = this.ligneProche(brut, rayon); if (l) { this.ligne = l; this.etape = 1 } return }
      const [dx, dy] = direction(this.ligne!)
      const v: P = o === 'parallele' ? [dx, dy] : [-dy, dx]
      return this.ajouter({ type: 'point', p }, { type: 'droite', a: p, b: [p[0] + v[0], p[1] + v[1]] })
    }
    if (o === 'cercle' && this.etape === 0 && this.longueur) return this.ajouter({ type: 'point', p }, { type: 'cercle', c: p, r: this.longueur })
    if (this.etape === 0) { this.premier = p; this.etape = 1; return }
    const a = this.premier!
    if (dist(a, p) < 1e-6) return
    if (o === 'milieu') return this.ajouter({ type: 'point', p: milieu(a, p) })
    if (o === 'cercle') return this.ajouter({ type: 'point', p: a }, { type: 'cercle', c: a, r: dist(a, p) })
    if (o === 'droite') return this.ajouter({ type: 'point', p: a }, { type: 'point', p }, { type: 'droite', a, b: p })
    if (o === 'segment') {
      const k = this.longueur ? this.longueur / dist(a, p) : 1
      const b: P = [a[0] + (p[0] - a[0]) * k, a[1] + (p[1] - a[1]) * k]
      return this.ajouter({ type: 'point', p: a }, { type: 'point', p: b }, { type: 'segment', a, b })
    }
    if (o === 'angle') {
      const t = ((this.angle ?? 90) * Math.PI) / 180, l = dist(a, p)
      const [ux, uy] = [(p[0] - a[0]) / l, (p[1] - a[1]) / l]
      const b: P = [a[0] + l * (ux * Math.cos(t) - uy * Math.sin(t)), a[1] + l * (ux * Math.sin(t) + uy * Math.cos(t))]
      return this.ajouter({ type: 'point', p: a }, { type: 'segment', a, b })
    }
  }
  /** Le point déjà touché pendant un geste en deux temps (pour le montrer). */
  enCours(): P | null { return this.premier }
}

const LARGEUR = 640

/** Le SVG de la figure (fonction pure). */
export function dessinerConstruction(d: DonneesConstruction, objets: Objet[], enCours: P | null = null): { svg: string; hauteur: number } {
  const [xmin, xmax, ymin, ymax] = d.fenetre
  const k = LARGEUR / (xmax - xmin)   // même échelle sur les deux axes : un cercle reste un cercle
  const hauteur = Math.round((ymax - ymin) * k)
  const X = (x: number) => Number(((x - xmin) * k).toFixed(1)), Y = (y: number) => Number((hauteur - (y - ymin) * k).toFixed(1))
  const p: string[] = []
  if (d.grille) {
    for (let x = Math.ceil(xmin); x <= xmax; x++) p.push(`<line class="c-grille" x1="${X(x)}" y1="0" x2="${X(x)}" y2="${hauteur}"/>`)
    for (let y = Math.ceil(ymin); y <= ymax; y++) p.push(`<line class="c-grille" x1="0" y1="${Y(y)}" x2="${LARGEUR}" y2="${Y(y)}"/>`)
  }
  const etendue = (xmax - xmin + ymax - ymin) * 2
  for (const o of objets) {
    const classe = o.donne ? 'c-donne' : 'c-trace'
    if (o.type === 'cercle') p.push(`<circle class="${classe}" cx="${X(o.c[0])}" cy="${Y(o.c[1])}" r="${Number((o.r * k).toFixed(1))}"/>`)
    else if (o.type === 'segment') p.push(`<line class="${classe}" x1="${X(o.a[0])}" y1="${Y(o.a[1])}" x2="${X(o.b[0])}" y2="${Y(o.b[1])}"/>`)
    else if (o.type === 'droite') {
      const l = dist(o.a, o.b) || 1, u: P = [(o.b[0] - o.a[0]) / l, (o.b[1] - o.a[1]) / l]
      p.push(`<line class="${classe}" x1="${X(o.a[0] - u[0] * etendue)}" y1="${Y(o.a[1] - u[1] * etendue)}" x2="${X(o.a[0] + u[0] * etendue)}" y2="${Y(o.a[1] + u[1] * etendue)}"/>`)
    }
  }
  for (const o of objets) {
    if (o.type !== 'point') continue
    p.push(`<circle class="c-point ${o.donne ? 'c-donne' : 'c-trace'}" cx="${X(o.p[0])}" cy="${Y(o.p[1])}" r="5"/>`)
    if (o.nom) p.push(`<text class="c-nom" x="${X(o.p[0]) + 9}" y="${Y(o.p[1]) - 9}">${o.nom.replace(/[<>&]/g, '')}</text>`)
  }
  if (enCours) p.push(`<circle class="c-en-cours" cx="${X(enCours[0])}" cy="${Y(enCours[1])}" r="11"/>`)
  return { svg: p.join(''), hauteur }
}

/**
 * Monte l'atelier. `surVerdict` (exercice) reçoit true quand tout est juste, false si l'élève abandonne ;
 * sans lui, l'atelier sert d'illustration : on peut vérifier autant qu'on veut.
 */
export function monterConstruction(hote: HTMLElement, d: DonneesConstruction, surVerdict?: (reussie: boolean) => void): () => void {
  const atelier = new Atelier(d)
  hote.className = 'construction'
  hote.replaceChildren()
  const creer = <K extends keyof HTMLElementTagNameMap>(balise: K, classe = '', texte = '') => {
    const e = document.createElement(balise); if (classe) e.className = classe; if (texte) e.textContent = texte; return e
  }
  if (d.titre) hote.append(creer('p', 'graphique-titre', d.titre))
  const consigne = creer('div', 'construction-consigne')
  consigne.innerHTML = nettoyer(d.consigne)
  const barre = creer('div', 'construction-outils')
  barre.setAttribute('role', 'toolbar')
  barre.setAttribute('aria-label', 'Outils de géométrie')
  const mesures = creer('div', 'construction-mesures')
  const champ = (libelle: string, regler: (v: number | null) => void) => {
    const l = creer('label'); l.append(creer('span', '', libelle))
    const i = creer('input'); i.type = 'text'; i.inputMode = 'decimal'; i.maxLength = 6
    i.addEventListener('input', () => { const v = Number(i.value.replace(',', '.')); regler(i.value.trim() && Number.isFinite(v) && v > 0 ? v : null) })
    l.append(i); return l
  }
  const champLongueur = champ('Longueur ou rayon', (v) => { atelier.longueur = v })
  const champAngle = champ('Angle (°)', (v) => { atelier.angle = v })
  mesures.append(champLongueur, champAngle)
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', `${d.titre || 'Figure'} : zone de construction`)
  const aide = creer('p', 'construction-aide'); aide.setAttribute('aria-live', 'polite')
  const actions = creer('div', 'construction-actions')
  const annuler = creer('button', 'btn btn-secondaire', 'Annuler le dernier tracé'); annuler.type = 'button'
  const effacer = creer('button', 'btn btn-secondaire', 'Tout recommencer'); effacer.type = 'button'
  const valider = creer('button', 'btn', 'Vérifier ma figure'); valider.type = 'button'
  actions.append(annuler, effacer, valider)
  const bilan = creer('div', 'construction-bilan'); bilan.setAttribute('role', 'status')
  const boutons: Record<string, HTMLButtonElement> = {}
  let fini = false

  const redessiner = () => {
    const { svg: contenu, hauteur } = dessinerConstruction(d, atelier.objets, atelier.enCours())
    svg.setAttribute('viewBox', `0 0 ${LARGEUR} ${hauteur}`)
    svg.innerHTML = contenu   // écrit par dessinerConstruction à partir de nombres : aucun HTML du paquet
    for (const [nom, b] of Object.entries(boutons)) b.setAttribute('aria-pressed', String(nom === atelier.outil))
    champLongueur.hidden = !['segment', 'cercle'].includes(atelier.outil)
    champAngle.hidden = atelier.outil !== 'angle'
    aide.textContent = fini ? '' : atelier.aide()
    annuler.disabled = fini || !atelier.peutAnnuler()
    effacer.disabled = fini || !atelier.peutAnnuler()
  }
  for (const nom of d.outils) {
    if (!OUTILS[nom]) continue
    const b = creer('button', 'construction-outil', OUTILS[nom].nom); b.type = 'button'
    b.addEventListener('click', () => { atelier.choisir(nom); redessiner() })
    boutons[nom] = b
    barre.append(b)
  }
  svg.addEventListener('pointerdown', (e) => {
    if (fini) return
    const cadre = svg.getBoundingClientRect()
    if (!cadre.width) return
    const [xmin, xmax, , ymax] = d.fenetre
    const unite = (xmax - xmin) / cadre.width   // unités du dessin par pixel d'écran
    atelier.toucher([xmin + (e.clientX - cadre.left) * unite, ymax - (e.clientY - cadre.top) * unite], 22 * unite)   // 22 px : un doigt
    bilan.replaceChildren()
    redessiner()
  })
  annuler.addEventListener('click', () => { atelier.annuler(); bilan.replaceChildren(); redessiner() })
  effacer.addEventListener('click', () => { atelier.recommencer(); bilan.replaceChildren(); redessiner() })
  valider.addEventListener('click', () => {
    const resultats = verifier(d, atelier.objets)
    const tout = resultats.every((r) => r.ok)
    bilan.replaceChildren()
    const liste = creer('ul', 'construction-attendus')
    for (const r of resultats) liste.append(creer('li', r.ok ? 'ok' : 'manque', `${r.ok ? 'Trouvé' : 'Manque'} : ${r.texte}`))
    bilan.append(creer('p', tout ? 'exercice-verdict juste' : 'exercice-verdict faux', tout ? 'La figure est juste.' : 'Pas encore : regarde ce qui manque, puis corrige ta figure.'), liste)
    if (tout && surVerdict) { fini = true; valider.disabled = true; redessiner(); surVerdict(true) } else if (!tout && surVerdict) {
      const abandon = creer('button', 'btn-lien', 'Je n’y arrive pas : voir la correction'); abandon.type = 'button'
      abandon.addEventListener('click', () => { fini = true; surVerdict(false) })
      bilan.append(abandon)
    }
  })
  hote.append(consigne, barre, mesures, svg, aide, actions, bilan)
  redessiner()
  return () => {}
}
