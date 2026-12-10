/**
 * Fonds décoratifs (lot 18), à la place du quadrillé : lignes de niveau qui ondulent et quelques points reliés,
 * comme une figure de cours vue de loin. SVG dans le code (aucun fichier), caché aux lecteurs d'écran. La couleur
 * vient de `currentColor` : le même dessin sert sur fond sombre (traits clairs) et sur fond clair (traits discrets).
 */
const ONDES = Array.from({ length: 9 }, (_, i) => {
  const y = 40 + i * 62
  const a = 26 + i * 4
  return `M-40 ${y} C 220 ${y - a}, 420 ${y + a * 1.6}, 700 ${y - a * 0.4} S 1140 ${y + a}, 1480 ${y - a * 0.6}`
})

const POINTS: [number, number][] = [[1060, 120], [1180, 70], [1290, 160], [1210, 250], [1340, 300], [1120, 330]]
const LIENS: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 0], [2, 4], [3, 5], [5, 0]]

export function Decor({ intensite = 1 }: { intensite?: number }) {
  return (
    <svg className="decor" viewBox="0 0 1440 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
        {ONDES.map((d, i) => <path key={i} d={d} strokeOpacity={(0.05 + (i % 3) * 0.03) * intensite} />)}
      </g>
      <g stroke="currentColor" strokeOpacity={0.18 * intensite} strokeWidth="1.4">
        {LIENS.map(([a, b], i) => <line key={i} x1={POINTS[a][0]} y1={POINTS[a][1]} x2={POINTS[b][0]} y2={POINTS[b][1]} />)}
      </g>
      <g fill="currentColor">
        {POINTS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === 2 ? 6 : 3.5} fillOpacity={(i === 2 ? 0.5 : 0.28) * intensite} />)}
      </g>
      <circle cx="1290" cy="160" r="46" fill="none" stroke="currentColor" strokeOpacity={0.12 * intensite} strokeWidth="1.4" strokeDasharray="3 7" />
    </svg>
  )
}
