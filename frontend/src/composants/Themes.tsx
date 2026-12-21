/**
 * Lot 39 : le choix du thème, en vignettes. Chaque vignette est un petit aperçu du thème (son fond, une carte, sa
 * couleur d'accent et deux autres couleurs vives) : on voit le thème avant de le choisir.
 * Deux tailles : `compact` dans le menu « Affichage », grande (avec l'origine des couleurs) dans « Mon profil ».
 */
import { PALETTES } from '../themes'
import { THEMES, type Theme } from '../preferences'

interface Apercu { fond: string; carte: string; texte: string; accent: string; points: string[] }

const JOUR: Apercu = { fond: '#e9ece6', carte: '#ffffff', texte: '#16202a', accent: '#0f5e63', points: ['#0f5e63', '#8f3f05', '#1b6e3c'] }
const NUIT: Apercu = { fond: '#141a2b', carte: '#1d2540', texte: '#ece8dd', accent: '#f2b54a', points: ['#f2b54a', '#8fbcff', '#7fd8a4'] }

function apercuDe(id: Theme): Apercu {
  if (id === 'clair' || id === 'auto') return JOUR
  if (id === 'sombre') return NUIT
  const f = PALETTES.find((p) => p.id === id)!.fiche
  return { fond: f.fond, carte: f.carte, texte: f.texte, accent: f.accent, points: [f.accent, f.second, f.vert] }
}

const SOURCES: Record<string, string> = {
  auto: 'Jour ou nuit, comme ton téléphone', clair: 'Le thème de jour de MathNexus', sombre: 'Le thème du soir de MathNexus',
  ...Object.fromEntries(PALETTES.map((p) => [p.id, p.inspire])),
}

export function ChoixTheme({ valeur, choisir, compact = false }: { valeur: Theme; choisir: (t: Theme) => void; compact?: boolean }) {
  return (
    <div className={compact ? 'themes-galerie compact' : 'themes-galerie'}>
      {THEMES.map((t) => {
        const a = apercuDe(t.id)
        // « Auto » : moitié jour, moitié nuit.
        const fond = t.id === 'auto' ? `linear-gradient(135deg, ${JOUR.fond} 0 50%, ${NUIT.fond} 50% 100%)` : a.fond
        return (
          <button key={t.id} type="button" className="theme-choix" aria-pressed={valeur === t.id} onClick={() => choisir(t.id)}
            title={compact ? `${t.nom} : ${SOURCES[t.id]}` : undefined}>
            <span className="theme-apercu" style={{ background: fond }} aria-hidden="true">
              <span className="theme-apercu-carte" style={{ background: a.carte, color: a.texte }}>
                Aa<span className="theme-apercu-trait" style={{ background: a.accent }} />
              </span>
              <span className="theme-apercu-points">{a.points.map((c, i) => <i key={i} style={{ background: c }} />)}</span>
            </span>
            <span className="theme-nom">{t.nom}</span>
            {!compact && <span className="theme-source">{SOURCES[t.id]}</span>}
          </button>
        )
      })}
    </div>
  )
}
