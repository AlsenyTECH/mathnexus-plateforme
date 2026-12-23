/**
 * Pages de connexion et d'inscription (lot 23) : à gauche (en haut sur téléphone) la « constellation » MathNexus,
 * à droite le formulaire.
 *
 * La constellation dit le nom : les mathématiques (le logo) au centre, reliées à huit sciences. Toutes les 3 s, une
 * impulsion part du centre vers une science, qui s'allume et montre une formule où les mathématiques travaillent
 * pour elle. Les sciences voisines sont aussi reliées entre elles : c'est un réseau, pas une roue.
 *
 * Choix techniques :
 * - SVG dessiné dans le code + animations CSS (style/nexus.css) : aucune dépendance, aucun fichier à télécharger,
 *   rien qui tourne en JavaScript (le navigateur ralentit seul les animations d'un onglet caché) ;
 * - une seule animation (stroke-dashoffset et opacity), légère pour un téléphone Android d'entrée de gamme ;
 * - « Réduire les animations » du système respecté : tout est montré, rien ne bouge ;
 * - le dessin est décoratif (aria-hidden) : le texte utile (nom, phrase d'accueil) est du vrai texte à côté.
 * Les formules sont écrites en caractères Unicode (pas de KaTeX ici : la page de connexion reste légère).
 */
import type { CSSProperties, ReactNode } from 'react'
import { ReglagesAffichage } from './communs'
import { SymboleMathNexus } from './Logo'
import { HibouFond } from './Hibou'
import { arc, C, etiquette, POSITIONS, R_CENTRE, SCIENCES, trajet, VOISINS } from './constellation'

export function Constellation() {
  return (
    <svg className="constellation" viewBox="0 40 800 710" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      <g className="nexus-voisins">
        {VOISINS.map((v) => <path key={v.join('-')} d={arc(v)} />)}
      </g>
      {SCIENCES.map((s, i) => {
        const e = etiquette(i)
        const { x, y } = POSITIONS[i]
        return (
          <g key={s.nom} className="nexus-science" style={{ '--i': i } as CSSProperties}>
            <path className="nexus-lien" d={trajet(i)} />
            <path className="nexus-impulsion" d={trajet(i)} pathLength={100} />
            <circle className="nexus-halo" cx={x} cy={y} r="16" />
            <circle className="nexus-point" cx={x} cy={y} r="7" />
            <text className="nexus-nom" x={e.x} y={e.nom} textAnchor={e.ancre}>{s.nom}</text>
            <text className="nexus-formule" x={e.x} y={e.formule} textAnchor={e.ancre}>{s.formule}</text>
          </g>
        )
      })}
      <circle className="nexus-disque" cx={C} cy={C} r={R_CENTRE} />
      <SymboleMathNexus taille={112} x={C - 56} y={C - 66} />
      <text className="nexus-maths" x={C} y={C + R_CENTRE + 34} textAnchor="middle">Mathématiques</text>
    </svg>
  )
}

/**
 * Le cadre des pages de connexion et d'inscription.
 * Lot 35 : deux scènes.
 * - `hibou` (connexion, mot de passe oublié) : le hibou est le fond de TOUTE la page et le formulaire est une carte
 *   posée au centre (demande d'Alseny). Le clip est décalé vers la gauche pour que la carte ne cache pas le hibou.
 * - `constellation` (inscription) : la scène à gauche, le formulaire à droite, comme au lot 23.
 */
export function CadreNexus({ children, scene = 'constellation', parole }: { children: ReactNode; scene?: 'hibou' | 'constellation'; parole?: string }) {
  if (scene === 'hibou') {
    return (
      <div className="nexus nexus-plein">
        <HibouFond />
        <div className="nexus-haut">
          <ReglagesAffichage />
        </div>
        {/* Lot 40 : le logo et le nom d'abord, en grand ; le hibou accompagne, il ne prend plus leur place. */}
        <p className="nexus-enseigne"><SymboleMathNexus taille={84} className="nexus-enseigne-logo" /><span>MathNexus</span></p>
        <main id="contenu" className="nexus-cote">
          <div className="nexus-formulaire">{children}</div>
        </main>
        <div className="nexus-bas">
          {parole && <p className="hibou-parole"><span className="sr-only">Le hibou de MathNexus : </span>{parole}</p>}
          <p className="nexus-devise">Les maths, reliées à toutes les sciences.</p>
        </div>
      </div>
    )
  }
  return (
    <div className="nexus">
      <section className="nexus-scene">
        <div className="nexus-haut">
          <p className="nexus-mot"><SymboleMathNexus taille={40} />MathNexus</p>
          <ReglagesAffichage />
        </div>
        <Constellation />
        <div className="nexus-bas">
          <p className="nexus-accroche">Les mathématiques au cœur des sciences : cours, exercices et suivi de ta classe.</p>
        </div>
      </section>
      <main id="contenu" className="nexus-cote">
        <div className="nexus-formulaire">{children}</div>
      </main>
    </div>
  )
}
