/**
 * Illustrations des chapitres (lot 18) : un dessin vectoriel par chapitre, à la place d'une formule écrite en texte
 * sur la tuile. Dessins originaux, en SVG dans le code : aucun fichier à télécharger (léger en 3G), net à toutes les
 * tailles, rien à changer dans la CSP. Le choix du dessin se fait par le slug du parcours, puis par mots-clés du titre
 * et du thème, puis par matière (`choisirIllustration`, testée à part).
 */
import { useId, type ReactNode } from 'react'

export type NomIllustration =
  | 'complexes' | 'fonction' | 'suites' | 'suites-fonctions' | 'algebre' | 'cinematique' | 'dynamique'
  | 'complexite' | 'logique' | 'modulaire' | 'polynomes' | 'corps-finis' | 'elliptique' | 'reseau'
  | 'probabilites' | 'espace' | 'exp-ln' | 'integrale' | 'onde' | 'arbre' | 'geometrie'

const B = 'rgba(255,255,255,.95)' // trait principal
const B2 = 'rgba(255,255,255,.55)' // trait secondaire
const B3 = 'rgba(255,255,255,.22)' // repères
const OR = '#ffd166' // ce qu'on regarde
const MENTHE = '#a6f4e2' // second élément

/** Sans accents ni majuscules, pour comparer des mots-clés. */
export function normaliser(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

const REGLES: [RegExp, NomIllustration][] = [
  [/complexite|algorithm/, 'complexite'],
  [/complexe/, 'complexes'],
  [/suites?[- ]et[- ]fonctions|suites-fonctions/, 'suites-fonctions'],
  [/limite|suite/, 'suites'],
  [/logarithm|exponentiel/, 'exp-ln'],
  [/integral|primitive/, 'integrale'],
  [/etude[- ]de[- ]fonction|fonction|derive/, 'fonction'],
  [/algebre[- ]lineaire|matrice|vectoriel|lineaire/, 'algebre'],
  [/cinematique|mouvement|trajectoire/, 'cinematique'],
  [/dynamique|force|newton|inertie/, 'dynamique'],
  [/niveau-0|langage|logique|preuve|ensemble/, 'logique'],
  [/niveau-1|arithmetique|groupe|congruence|modulaire/, 'modulaire'],
  [/niveau-2|anneau|polynome|ideal/, 'polynomes'],
  [/niveau-3|corps fini|corps/, 'corps-finis'],
  [/niveau-4|elliptique|courbe|cryptograph/, 'elliptique'],
  [/reseau|securite|tls/, 'reseau'],
  [/probabilit|statisti|aleatoire/, 'probabilites'],
  [/espace|geometrie/, 'espace'],
]

/** Le dessin d'un parcours : slug, puis titre et thème, puis matière. */
export function choisirIllustration(p: { slug: string; titre?: string; theme?: string; matiere?: string }): NomIllustration {
  for (const texte of [p.slug, `${p.titre ?? ''} ${p.theme ?? ''}`]) {
    const t = normaliser(texte)
    for (const [motif, nom] of REGLES) if (motif.test(t)) return nom
  }
  const m = normaliser(p.matiere ?? '')
  if (/physique|chimie/.test(m)) return 'onde'
  if (/informatique|reseau/.test(m)) return 'arbre'
  return 'geometrie'
}

// ---------- petits outils de dessin ----------

function fleche(x1: number, y1: number, x2: number, y2: number, couleur: string, epaisseur = 2.6, cle?: string) {
  const a = Math.atan2(y2 - y1, x2 - x1)
  const l = 9 + epaisseur
  const p1 = `${x2},${y2}`
  const p2 = `${(x2 - l * Math.cos(a - 0.42)).toFixed(1)},${(y2 - l * Math.sin(a - 0.42)).toFixed(1)}`
  const p3 = `${(x2 - l * Math.cos(a + 0.42)).toFixed(1)},${(y2 - l * Math.sin(a + 0.42)).toFixed(1)}`
  const bx = x2 - (l - 2) * Math.cos(a)
  const by = y2 - (l - 2) * Math.sin(a)
  return (
    <g key={cle}>
      <line x1={x1} y1={y1} x2={bx} y2={by} stroke={couleur} strokeWidth={epaisseur} strokeLinecap="round" />
      <polygon points={`${p1} ${p2} ${p3}`} fill={couleur} />
    </g>
  )
}

function axes(ox: number, oy: number, x2 = 296, y2 = 16) {
  return (
    <g>
      {fleche(ox - 14, oy, x2, oy, B2, 1.6)}
      {fleche(ox, oy + 14, ox, y2, B2, 1.6)}
    </g>
  )
}

function trace(points: [number, number][]) {
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
}

function echantillon(f: (u: number) => number, x0: number, x1: number, y0: number, hauteur: number, n = 48): [number, number][] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n
    return [x0 + u * (x1 - x0), y0 - f(u) * hauteur]
  })
}

function bezier(p: number[][], t: number): [number, number] {
  const u = 1 - t
  const c = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
  return [c.reduce((s, k, i) => s + k * p[i][0], 0), c.reduce((s, k, i) => s + k * p[i][1], 0)]
}

function tangente(p: number[][], t: number): [number, number] {
  const u = 1 - t
  const c = [-3 * u * u, 3 * u * u - 6 * u * t, 6 * u * t - 3 * t * t, 3 * t * t]
  const dx = c.reduce((s, k, i) => s + k * p[i][0], 0)
  const dy = c.reduce((s, k, i) => s + k * p[i][1], 0)
  const n = Math.hypot(dx, dy) || 1
  return [dx / n, dy / n]
}

// ---------- les dessins (cadre 320 × 180) ----------

const DESSINS: Record<NomIllustration, () => ReactNode> = {
  complexes: () => (
    <>
      {axes(90, 140)}
      <circle cx="90" cy="140" r="70" fill="none" stroke={B3} strokeWidth="2" strokeDasharray="4 6" />
      {[0, 60, 120, 180].map((d) => (
        <circle key={d} cx={90 + 70 * Math.cos((d * Math.PI) / 180)} cy={140 - 70 * Math.sin((d * Math.PI) / 180)} r="3.5" fill={B2} />
      ))}
      <path d="M210 60 V140 M210 60 H90" stroke={B2} strokeWidth="1.6" strokeDasharray="5 5" fill="none" />
      {fleche(90, 140, 206, 62.7, B, 3)}
      <path d="M132 140 A42 42 0 0 0 125 116.7" fill="none" stroke={OR} strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="210" cy="60" r="7" fill={OR} />
      <circle cx="252" cy="34" r="3" fill={MENTHE} />
      <circle cx="268" cy="98" r="2.5" fill={B2} />
    </>
  ),
  fonction: () => (
    <>
      {axes(60, 130)}
      <path d="M60 130 V43.3" stroke={B3} strokeWidth="1.6" strokeDasharray="4 5" />
      <path d="M40 150 C90 20, 140 20, 170 90 S240 170, 290 40" fill="none" stroke={B} strokeWidth="3.2" strokeLinecap="round" />
      <line x1="84" y1="43.3" x2="164" y2="43.3" stroke={OR} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M123 43.3 V130 M216.6 140.7 V130" stroke={B2} strokeWidth="1.4" strokeDasharray="4 5" />
      <circle cx="123" cy="43.3" r="6" fill={OR} />
      <circle cx="216.6" cy="140.7" r="5.5" fill={MENTHE} />
    </>
  ),
  suites: () => {
    const pts: [number, number][] = Array.from({ length: 13 }, (_, n) => [62 + 18 * n, 60 + 60 * Math.pow(-0.72, n)])
    return (
      <>
        {axes(40, 150)}
        <line x1="40" y1="60" x2="300" y2="60" stroke={OR} strokeWidth="2.2" strokeDasharray="7 6" />
        <path d={trace(pts)} fill="none" stroke={B3} strokeWidth="1.6" />
        {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i > 9 ? 4 : 5} fill={B} />)}
      </>
    )
  },
  'suites-fonctions': () => (
    <>
      {axes(50, 160, 300, 10)}
      <line x1="50" y1="160" x2="205" y2="5" stroke={B2} strokeWidth="1.8" />
      <path d="M50 120 Q120 30 210 25" fill="none" stroke={B} strokeWidth="3.2" strokeLinecap="round" />
      <path d="M70 160 V96 H114 V58.7 H151.3 V38.4 H171.6 V31 H179" fill="none" stroke={OR} strokeWidth="2.4" strokeLinejoin="round" />
      <circle cx="180" cy="30" r="6" fill={MENTHE} />
      <circle cx="70" cy="160" r="4" fill={OR} />
    </>
  ),
  algebre: () => {
    const o = [110, 138]
    const e1 = [52, -10]
    const e2 = [18, -44]
    const lignes: ReactNode[] = []
    for (let k = -4; k <= 5; k++) {
      lignes.push(<line key={`a${k}`} x1={o[0] + k * e2[0] - 6 * e1[0]} y1={o[1] + k * e2[1] - 6 * e1[1]} x2={o[0] + k * e2[0] + 6 * e1[0]} y2={o[1] + k * e2[1] + 6 * e1[1]} stroke={B3} strokeWidth="1.3" />)
      lignes.push(<line key={`b${k}`} x1={o[0] + k * e1[0] - 6 * e2[0]} y1={o[1] + k * e1[1] - 6 * e2[1]} x2={o[0] + k * e1[0] + 6 * e2[0]} y2={o[1] + k * e1[1] + 6 * e2[1]} stroke={B3} strokeWidth="1.3" />)
    }
    const v = [o[0] + 2 * e1[0] + e2[0], o[1] + 2 * e1[1] + e2[1]]
    return (
      <>
        {lignes}
        <polygon points={`${o[0]},${o[1]} ${o[0] + e1[0]},${o[1] + e1[1]} ${o[0] + e1[0] + e2[0]},${o[1] + e1[1] + e2[1]} ${o[0] + e2[0]},${o[1] + e2[1]}`} fill="rgba(255,255,255,.18)" />
        <path d={`M${o[0]} ${o[1]} L${v[0]} ${v[1]}`} stroke={B} strokeWidth="2" strokeDasharray="5 5" />
        {fleche(o[0], o[1], o[0] + e1[0], o[1] + e1[1], OR, 3.4)}
        {fleche(o[0], o[1], o[0] + e2[0], o[1] + e2[1], MENTHE, 3.4)}
        <circle cx={v[0]} cy={v[1]} r="6" fill={B} />
        <circle cx={o[0]} cy={o[1]} r="4" fill={B} />
      </>
    )
  },
  cinematique: () => {
    const p = [[30, 150], [100, 10], [210, 20], [292, 128]]
    return (
      <>
        <path d="M30 150 C100 10, 210 20, 292 128" fill="none" stroke={B2} strokeWidth="2.6" strokeDasharray="2 7" strokeLinecap="round" />
        {[0.14, 0.34, 0.54, 0.74, 0.92].map((t, i) => {
          const [x, y] = bezier(p, t)
          const [dx, dy] = tangente(p, t)
          return (
            <g key={t}>
              {fleche(x, y, x + dx * 44, y + dy * 44, OR, 2.4)}
              <circle cx={x} cy={y} r={i === 2 ? 7 : 5} fill={B} />
            </g>
          )
        })}
        {(() => {
          const [x, y] = bezier(p, 0.54)
          return fleche(x, y, x - 4, y + 46, MENTHE, 2.4)
        })()}
      </>
    )
  },
  dynamique: () => {
    const c = [181.4, 80.3]
    return (
      <>
        <polygon points="30,160 290,160 290,60" fill="rgba(255,255,255,.16)" stroke={B2} strokeWidth="2" strokeLinejoin="round" />
        <path d="M72 160 A42 42 0 0 0 69.2 145" fill="none" stroke={OR} strokeWidth="2.4" />
        <g transform={`translate(${c[0]} ${c[1]}) rotate(-21.04)`}>
          <rect x="-32" y="-21" width="64" height="42" rx="5" fill="rgba(255,255,255,.26)" stroke={B} strokeWidth="2.4" />
        </g>
        {fleche(c[0], c[1], c[0], 152, OR, 3)}
        {fleche(c[0], c[1], c[0] - 0.359 * 66, c[1] - 0.933 * 66, MENTHE, 3)}
        {fleche(c[0], c[1], c[0] + 0.933 * 52, c[1] - 0.359 * 52, B, 3)}
        <circle cx={c[0]} cy={c[1]} r="4" fill={B} />
      </>
    )
  },
  complexite: () => {
    const lg = (u: number) => Math.log2(1 + 15 * u) / 4
    const courbes: [(u: number) => number, string, number][] = [
      [(u) => 0.42 * lg(u), MENTHE, 2.6],
      [(u) => 0.62 * u, B2, 2.4],
      [(u) => 0.92 * u * lg(u), B, 3],
      [(u) => u * u * 1.02, OR, 3.2],
    ]
    return (
      <>
        {axes(50, 155)}
        {courbes.map(([f, c, w], i) => (
          <path key={i} d={trace(echantillon(f, 50, 280, 155, 136))} fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" />
        ))}
        <circle cx="280" cy={155 - 136 * 1.02} r="5" fill={OR} />
      </>
    )
  },
  logique: () => (
    <>
      <circle cx="112" cy="92" r="56" fill="rgba(255,255,255,.1)" stroke={B} strokeWidth="2.6" />
      <circle cx="182" cy="92" r="56" fill="rgba(255,255,255,.1)" stroke={B} strokeWidth="2.6" />
      <path d="M147 48.2 A56 56 0 0 1 147 135.8 A56 56 0 0 1 147 48.2 Z" fill={OR} fillOpacity=".6" />
      {[[86, 74], [98, 118], [74, 98], [147, 82], [150, 106], [206, 70], [214, 110], [196, 124]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="4" fill={i > 2 && i < 5 ? B : B2} />
      ))}
      <circle cx="268" cy="44" r="8" fill="none" stroke={MENTHE} strokeWidth="2.4" />
      <circle cx="268" cy="136" r="8" fill={MENTHE} />
      {fleche(268, 56, 268, 124, MENTHE, 2.4)}
    </>
  ),
  modulaire: () => {
    const c = [112, 90]
    const r = 64
    const pt = (k: number): [number, number] => [c[0] + r * Math.sin((k * Math.PI) / 6), c[1] - r * Math.cos((k * Math.PI) / 6)]
    const etoile = Array.from({ length: 13 }, (_, i) => pt((i * 5) % 12))
    const hex = Array.from({ length: 6 }, (_, i) => {
      const a = (i * Math.PI) / 3 - Math.PI / 2
      return `${(246 + 40 * Math.cos(a)).toFixed(1)},${(90 + 40 * Math.sin(a)).toFixed(1)}`
    }).join(' ')
    return (
      <>
        <circle cx={c[0]} cy={c[1]} r={r} fill="none" stroke={B2} strokeWidth="2" />
        <path d={trace(etoile)} fill="none" stroke={OR} strokeWidth="1.8" strokeOpacity=".9" strokeLinejoin="round" />
        {Array.from({ length: 12 }, (_, k) => <circle key={k} cx={pt(k)[0]} cy={pt(k)[1]} r={k === 0 ? 6 : 4} fill={k === 0 ? MENTHE : B} />)}
        <polygon points={hex} fill="rgba(255,255,255,.12)" stroke={MENTHE} strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M262 30 A62 62 0 0 1 300 72" fill="none" stroke={B2} strokeWidth="2" />
        <polygon points="300,72 292,62 302,60" fill={B2} />
      </>
    )
  },
  polynomes: () => {
    const f = (u: number) => 0.5 + 9.5 * (u - 0.12) * (u - 0.5) * (u - 0.86)
    return (
      <>
        <line x1="30" y1="96" x2="300" y2="96" stroke={B2} strokeWidth="1.6" />
        <path d={trace(echantillon(f, 30, 300, 96 + 0.5 * 120, 120))} fill="none" stroke={B} strokeWidth="3.2" strokeLinecap="round" />
        {[0.12, 0.5, 0.86].map((u) => <circle key={u} cx={30 + u * 270} cy="96" r="6.5" fill={OR} />)}
        {[0.12, 0.5, 0.86].map((u) => <line key={`l${u}`} x1={30 + u * 270} y1="30" x2={30 + u * 270} y2="160" stroke={B3} strokeWidth="1.4" strokeDasharray="4 5" />)}
      </>
    )
  },
  'corps-finis': () => {
    const p = 7
    const sur = new Set<string>()
    for (let x = 0; x < p; x++) for (let y = 0; y < p; y++) if ((y * y) % p === (x * x * x + 3 * x + 2) % p) sur.add(`${x},${y}`)
    const pts: ReactNode[] = []
    for (let x = 0; x < p; x++)
      for (let y = 0; y < p; y++) {
        const dedans = sur.has(`${x},${y}`)
        pts.push(<circle key={`${x}-${y}`} cx={88 + x * 24} cy={158 - y * 23} r={dedans ? 6.5 : 2.6} fill={dedans ? OR : B2} />)
      }
    return (
      <>
        <rect x="70" y="4" width="180" height="172" rx="10" fill="rgba(255,255,255,.08)" />
        {pts}
        <line x1="88" y1="158" x2="232" y2="20" stroke={MENTHE} strokeWidth="2" strokeDasharray="5 6" />
      </>
    )
  },
  elliptique: () => {
    const X = (x: number) => 40 + ((x + 1.6) / 3.8) * 250
    const Y = (y: number) => 90 - y * 26
    const g = (x: number) => x * x * x - x + 1
    const haut: [number, number][] = []
    const bas: [number, number][] = []
    for (let i = 0; i <= 80; i++) {
      const x = -1.3247 + (i / 80) * (2.15 + 1.3247)
      const y = Math.sqrt(Math.max(0, g(x)))
      haut.push([X(x), Y(y)])
      bas.push([X(x), Y(-y)])
    }
    const xp = -1
    const yp = 1
    const xq = 0.4
    const yq = Math.sqrt(g(xq))
    const m = (yq - yp) / (xq - xp)
    const xr = m * m - xp - xq
    const yr = m * (xr - xp) + yp
    return (
      <>
        <line x1="30" y1="90" x2="300" y2="90" stroke={B3} strokeWidth="1.4" />
        <path d={`${trace([...bas].reverse())} ${trace(haut).replace('M', 'L')}`} fill="none" stroke={B} strokeWidth="3" strokeLinecap="round" />
        <line x1={X(xp - 0.3)} y1={Y(yp - 0.3 * m)} x2={X(xr + 0.25)} y2={Y(yr + 0.25 * m)} stroke={B2} strokeWidth="2" />
        <line x1={X(xr)} y1={Y(yr)} x2={X(xr)} y2={Y(-yr)} stroke={MENTHE} strokeWidth="2" strokeDasharray="5 5" />
        <circle cx={X(xp)} cy={Y(yp)} r="5.5" fill={OR} />
        <circle cx={X(xq)} cy={Y(yq)} r="5.5" fill={OR} />
        <circle cx={X(xr)} cy={Y(yr)} r="4.5" fill={B} />
        <circle cx={X(xr)} cy={Y(-yr)} r="6.5" fill={MENTHE} />
      </>
    )
  },
  reseau: () => {
    const n: [number, number][] = [[50, 50], [70, 140], [130, 30], [250, 40], [280, 120], [220, 155], [120, 150]]
    const centre: [number, number] = [160, 92]
    return (
      <>
        {n.map(([x, y], i) => <line key={`c${i}`} x1={x} y1={y} x2={centre[0]} y2={centre[1]} stroke={B2} strokeWidth="2" />)}
        {n.map(([x, y], i) => {
          const [x2, y2] = n[(i + 1) % n.length]
          return <line key={`r${i}`} x1={x} y1={y} x2={x2} y2={y2} stroke={B3} strokeWidth="1.6" />
        })}
        {n.map(([x, y], i) => <circle key={`n${i}`} cx={x} cy={y} r="7" fill="rgba(255,255,255,.2)" stroke={B} strokeWidth="2.2" />)}
        {n.slice(0, 4).map(([x, y], i) => <circle key={`p${i}`} cx={(x + centre[0]) / 2} cy={(y + centre[1]) / 2} r="3.5" fill={MENTHE} />)}
        <path d="M146 88 V76 a14 14 0 0 1 28 0 V88" fill="none" stroke={OR} strokeWidth="4" />
        <rect x="138" y="86" width="44" height="34" rx="6" fill={OR} />
        <circle cx="160" cy="101" r="4.5" fill="rgba(0,0,0,.35)" />
        <rect x="158" y="103" width="4" height="9" rx="2" fill="rgba(0,0,0,.35)" />
      </>
    )
  },
  probabilites: () => {
    const gauss = (u: number) => Math.exp(-Math.pow((u - 0.5) / 0.16, 2) / 2)
    return (
      <>
        <line x1="30" y1="155" x2="300" y2="155" stroke={B2} strokeWidth="1.6" />
        {Array.from({ length: 11 }, (_, i) => {
          const u = (i + 0.5) / 11
          const h = gauss(u) * 118
          return <rect key={i} x={40 + i * 22.7} y={155 - h} width="18" height={h} rx="3" fill="rgba(255,255,255,.2)" />
        })}
        <path d={trace(echantillon(gauss, 40, 290, 155, 124))} fill="none" stroke={OR} strokeWidth="3.2" strokeLinecap="round" />
        <line x1="165" y1="155" x2="165" y2="24" stroke={MENTHE} strokeWidth="2" strokeDasharray="5 5" />
      </>
    )
  },
  espace: () => (
    <>
      <polygon points="110,70 190,70 190,150 110,150" fill="rgba(255,255,255,.12)" stroke={B} strokeWidth="2.4" />
      <polygon points="150,40 230,40 230,120 150,120" fill="none" stroke={B2} strokeWidth="2" strokeDasharray="5 5" />
      <path d="M110 70 L150 40 M190 70 L230 40 M190 150 L230 120 M110 150 L150 120" stroke={B} strokeWidth="2.2" />
      <polygon points="110,70 190,70 230,40 150,40" fill="rgba(255,255,255,.2)" />
      {fleche(110, 150, 290, 150, B2, 1.6)}
      {fleche(110, 150, 110, 14, B2, 1.6)}
      {fleche(110, 150, 60, 176, B2, 1.6)}
      <circle cx="230" cy="40" r="6" fill={OR} />
      <line x1="110" y1="150" x2="230" y2="40" stroke={OR} strokeWidth="2.2" />
    </>
  ),
  'exp-ln': () => (
    <>
      {axes(90, 140)}
      <line x1="30" y1="200" x2="230" y2="0" stroke={B3} strokeWidth="1.6" strokeDasharray="5 6" />
      <path d={trace(Array.from({ length: 40 }, (_, i) => { const x = -2.4 + i * 0.09; return [90 + x * 40, 140 - Math.exp(x) * 40] as [number, number] }).filter(([, y]) => y > 8))} fill="none" stroke={OR} strokeWidth="3.2" strokeLinecap="round" />
      <path d={trace(Array.from({ length: 60 }, (_, i) => { const x = 0.12 + i * 0.09; return [90 + x * 40, 140 - Math.log(x) * 40] as [number, number] }).filter(([x, y]) => y < 176 && x < 300))} fill="none" stroke={MENTHE} strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="90" cy="100" r="5" fill={OR} />
      <circle cx="130" cy="140" r="5" fill={MENTHE} />
    </>
  ),
  integrale: () => {
    const f = (u: number) => 0.25 + 0.55 * Math.sin(u * Math.PI * 0.9 + 0.2)
    return (
      <>
        {axes(40, 155)}
        {Array.from({ length: 9 }, (_, i) => {
          const u = (i + 0.5) / 12 + 0.1
          const h = f(u) * 130
          return <rect key={i} x={40 + (0.1 + i / 12) * 250} y={155 - h} width={250 / 12 - 2} height={h} fill="rgba(255,255,255,.2)" />
        })}
        <path d={trace(echantillon(f, 40, 290, 155, 130))} fill="none" stroke={OR} strokeWidth="3.2" strokeLinecap="round" />
      </>
    )
  },
  onde: () => (
    <>
      <path d={trace(echantillon((u) => 0.5 + 0.32 * Math.sin(u * Math.PI * 4), 20, 300, 160, 140, 80))} fill="none" stroke={B} strokeWidth="3" strokeLinecap="round" />
      <path d={trace(echantillon((u) => 0.5 + 0.18 * Math.sin(u * Math.PI * 4 + 1.2), 20, 300, 160, 140, 80))} fill="none" stroke={MENTHE} strokeWidth="2.2" strokeLinecap="round" />
      <line x1="230" y1="10" x2="262" y2="74" stroke={B2} strokeWidth="2" />
      <circle cx="262" cy="74" r="9" fill={OR} />
    </>
  ),
  arbre: () => {
    const noeuds: [number, number, number, number][] = [[160, 30, 100, 80], [160, 30, 220, 80], [100, 80, 66, 135], [100, 80, 134, 135], [220, 80, 194, 135], [220, 80, 252, 135]]
    return (
      <>
        {noeuds.map(([a, b, c, d], i) => <line key={i} x1={a} y1={b} x2={c} y2={d} stroke={B2} strokeWidth="2.2" />)}
        {[[160, 30, OR], [100, 80, B], [220, 80, B], [66, 135, MENTHE], [134, 135, B], [194, 135, B], [252, 135, MENTHE]].map(([x, y, c], i) => (
          <circle key={i} cx={x as number} cy={y as number} r="10" fill={c as string} />
        ))}
      </>
    )
  },
  geometrie: () => (
    <>
      <circle cx="160" cy="92" r="70" fill="none" stroke={B2} strokeWidth="2" />
      <polygon points="104,134 232,112 136,26" fill="rgba(255,255,255,.14)" stroke={B} strokeWidth="2.6" strokeLinejoin="round" />
      <circle cx="160" cy="92" r="4" fill={MENTHE} />
      {[[104, 134], [232, 112], [136, 26]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5.5" fill={OR} />)}
    </>
  ),
}

/** Assombrit une couleur #rrggbb (pour le dégradé de fond). */
export function assombrir(hex: string, facteur = 0.72): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return hex
  const n = parseInt(m[1], 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * facteur))
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

/**
 * Le dessin d'un chapitre sur sa couleur. Décoratif : caché aux lecteurs d'écran (le titre du chapitre est à côté).
 * `forme` : « tuile » (carte du catalogue) ou « banniere » (en-tête du chapitre, dessin à droite).
 */
export function Illustration({ nom, couleur, forme = 'tuile' }: { nom: NomIllustration; couleur: string; forme?: 'tuile' | 'banniere' }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const fonce = assombrir(couleur)
  const largeur = forme === 'banniere' ? 640 : 320
  return (
    <svg className={`illustration forme-${forme}`} viewBox={`0 0 ${largeur} 180`} preserveAspectRatio={forme === 'banniere' ? 'xMaxYMid slice' : 'xMidYMid slice'} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`f${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={couleur} />
          <stop offset="1" stopColor={fonce} />
        </linearGradient>
        <radialGradient id={`l${id}`} cx=".8" cy=".1" r=".9">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".22" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width={largeur} height="180" fill={`url(#f${id})`} />
      <rect width={largeur} height="180" fill={`url(#l${id})`} />
      <g transform={forme === 'banniere' ? `translate(${largeur - 330} 0)` : undefined}>{DESSINS[nom]()}</g>
    </svg>
  )
}

/** Raccourci : le dessin d'un parcours, d'après son slug, son titre, son thème et sa matière. */
export function IllustrationParcours({ p, forme }: { p: { slug: string; titre: string; theme?: string; matiere?: string; couverture: { couleur: string } }; forme?: 'tuile' | 'banniere' }) {
  return <Illustration nom={choisirIllustration(p)} couleur={p.couverture.couleur} forme={forme} />
}

export const NOMS_ILLUSTRATIONS = Object.keys(DESSINS) as NomIllustration[]
