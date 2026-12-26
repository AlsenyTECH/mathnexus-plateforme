/**
 * Lot 39 : le choix du thème, en vignettes. Chaque vignette est un petit aperçu du thème (son fond, une carte, sa
 * couleur d'accent et deux autres couleurs vives) : on voit le thème avant de le choisir.
 * Sert au menu « Affichage » ; la page « Moi » a ses propres boutons, plus grands.
 */
import { PALETTES } from '../themes'
import { THEMES, type Theme } from '../preferences'

interface Apercu { fond: string; carte: string; accent: string; points: string[] }

const JOUR: Apercu = { fond: '#e9ece6', carte: '#ffffff', accent: '#0f5e63', points: ['#0f5e63', '#8f3f05', '#1b6e3c'] }
const NUIT: Apercu = { fond: '#141a2b', carte: '#1d2540', accent: '#f2b54a', points: ['#f2b54a', '#8fbcff', '#7fd8a4'] }

function apercuDe(id: Theme): Apercu {
  if (id === 'clair' || id === 'auto') return JOUR
  if (id === 'sombre') return NUIT
  const f = PALETTES.find((p) => p.id === id)!.fiche
  return { fond: f.fond, carte: f.carte, accent: f.accent, points: [f.accent, f.second, f.vert] }
}

const TEXTES: Record<string, string> = {
  auto: 'Jour ou nuit, comme ton téléphone', clair: 'Le thème de jour de MathNexus', sombre: 'Le thème du soir de MathNexus',
  ...Object.fromEntries(PALETTES.map((p) => [p.id, p.texte])),
}

export function ChoixTheme({ valeur, choisir }: { valeur: Theme; choisir: (t: Theme) => void }) {
  return (
    <div className="themes-galerie">
      {THEMES.map((t) => {
        const a = apercuDe(t.id)
        // « Auto » : moitié jour, moitié nuit.
        const fond = t.id === 'auto' ? `linear-gradient(135deg, ${JOUR.fond} 0 50%, ${NUIT.fond} 50% 100%)` : a.fond
        return (
          <button key={t.id} type="button" className="theme-choix" aria-pressed={valeur === t.id} onClick={() => choisir(t.id)}
            title={`${t.nom} : ${TEXTES[t.id]}`}>
            <span className="theme-apercu" style={{ background: fond }} aria-hidden="true">
              <span className="theme-apercu-carte" style={{ background: a.carte }}>
                <span className="theme-apercu-trait" style={{ background: a.accent }} />
              </span>
              <span className="theme-apercu-points">{a.points.map((c, i) => <i key={i} style={{ background: c }} />)}</span>
            </span>
            <span className="theme-nom">{t.nom}</span>
          </button>
        )
      })}
    </div>
  )
}
