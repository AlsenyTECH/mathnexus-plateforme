/**
 * Le logo MathNexus (lot 23), redessiné en SVG d'après le logo d'Alseny : un atome à trois orbites et, au centre,
 * un écusson où un élève (la tête) lit un livre ouvert. Dessiné dans le code : aucun fichier à télécharger, net à
 * toute taille. Les tracés (logo-traces.ts) servent aussi à public/logo.svg et public/favicon.svg (tests/entree-nexus.test.tsx
 * vérifie qu'ils restent identiques au composant).
 *
 * Le fond de l'écusson et de l'électron cache les orbites qui passent derrière : il prend la couleur de ce qui
 * est sous le logo (`fond`, blanc par défaut).
 */
import { useId } from 'react'
import { LOGO } from './logo-traces'

/** Le symbole seul. Avec `titre`, un lecteur d'écran le lit ; sans titre, il est décoratif. */
export function SymboleMathNexus({ taille = 40, titre, fond = '#fff', className = '', x, y }:
  { taille?: number; titre?: string; fond?: string; className?: string; x?: number; y?: number }) {
  const id = `page-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const [cx, cy] = LOGO.centre
  return (
    <svg className={`symbole-mathnexus ${className}`.trim()} x={x} y={y} viewBox={LOGO.viewBox} width={taille} height={Math.round((taille * 124) / 112)}
      role={titre ? 'img' : undefined} aria-label={titre} aria-hidden={titre ? undefined : true} focusable="false">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={LOGO.degrade[0]} />
          <stop offset="1" stopColor={LOGO.degrade[1]} />
        </linearGradient>
      </defs>
      <g fill="none" stroke={LOGO.bleu} strokeWidth="3.6" strokeLinejoin="round">
        {LOGO.orbites.map(([rx, ry, angle]) => (
          <ellipse key={angle} cx={cx} cy={cy} rx={rx} ry={ry} transform={angle ? `rotate(${angle} ${cx} ${cy})` : undefined} />
        ))}
        <circle cx={LOGO.electron[0]} cy={LOGO.electron[1]} r="3.6" fill={fond} />
        <path d={LOGO.ecusson} fill={fond} />
      </g>
      <circle cx={LOGO.tete[0]} cy={LOGO.tete[1]} r={LOGO.tete[2]} fill={LOGO.bleu} />
      <path d={LOGO.pageGauche} fill={`url(#${id})`} />
      <path d={LOGO.pageDroite} fill={`url(#${id})`} />
    </svg>
  )
}
