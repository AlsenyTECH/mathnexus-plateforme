import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { type ContexteParcours, monterApercus, monterComposants } from './composants'
import { resoudreLiens } from './liens'
import { monterAutocorrections } from './autocorrection'
import { monterEvaluations } from './evaluation'
import { monterFormat4, type EtatExercice, type Figures } from './exercice'
import { monterFigures } from './figures'
import { monterSequences } from './sequence'
import { rendreFormules } from './maths'
import { nettoyer } from './nettoyage'
import { montrerPage, pageDe } from './pages'
import '../style/blocs.css'
import '../style/exercices.css'

/**
 * Affiche le HTML d'une étape et y monte les composants (formules, graphiques, évaluations).
 *
 * React ne gère que le HTML de l'étape (dangerouslySetInnerHTML, après DOMPurify) ; les
 * composants s'y greffent dans useEffect, qui s'exécute une fois le HTML dans la page. La
 * fonction renvoyée par useEffect les démonte quand on change d'étape (minuteurs arrêtés,
 * dernier temps de réponse envoyé).
 */
export function Contenu({ html, prefixeNotes, contexte = null, etapes, apercuVersion, apercuEleve = false, cleEtape, figures, apercuExercices, page = null, allerPage }: {
  html: string
  prefixeNotes: string
  contexte?: ContexteParcours | null
  /** Lot 9 : clés des étapes du parcours, pour garder dans la plateforme les liens vers une autre étape. */
  etapes?: string[]
  /** Lot 9 : aperçu admin d'une version : les évaluations s'affichent avec leurs bonnes réponses. */
  apercuVersion?: string
  /** Lot 37 : dans l'aperçu, passer les évaluations comme un élève (correction dans le navigateur). */
  apercuEleve?: boolean
  /** Lot 26 (format 4) : la clé de l'étape (pour charger ses exercices), ses graphiques et constructions. */
  cleEtape?: string
  figures?: Figures
  /** Aperçu admin : les exercices complets, correction comprise. */
  apercuExercices?: EtatExercice[]
  /** Lot 42 : l'écran à montrer (HTML passé par `decouper`) ; null : toute la leçon. */
  page?: number | null
  allerPage?: (page: number) => void
}) {
  const naviguer = useNavigate()
  const clesEtapes = etapes?.join(' ') ?? ''
  const ref = useRef<HTMLDivElement>(null)
  const propre = useMemo(() => nettoyer(html), [html])
  // Deux chaînes plutôt que l'objet : un objet { groupe, slug } est recréé à chaque rendu, et
  // l'effet remonterait alors les composants (chronomètre compris) à chaque rendu.
  const groupe = contexte?.groupe
  const slug = contexte?.slug

  // Lot 42 : avant que l'écran ne soit peint (useLayoutEffect), pour ne pas voir passer toute la leçon.
  useLayoutEffect(() => { if (ref.current) montrerPage(ref.current, page) }, [propre, page])
  // Un lien « #… » vers un autre écran de la leçon : on y va, puis on descend jusqu'à l'élément.
  const aller = useRef(allerPage)
  useEffect(() => { aller.current = allerPage })
  useEffect(() => {
    const racine = ref.current
    if (!racine) return
    const clic = (e: MouseEvent) => {
      const href = (e.target as Element | null)?.closest('a[href^="#"]')?.getAttribute('href')
      const cible = href && href.length > 1 ? racine.querySelector(`[id="${CSS.escape(decodeURIComponent(href.slice(1)))}"]`) : null
      if (!cible) return
      e.preventDefault()
      const p = pageDe(racine, cible)
      if (p !== null) aller.current?.(p)
      window.setTimeout(() => cible.scrollIntoView({ block: 'start' }), 60)
    }
    racine.addEventListener('click', clic)
    return () => racine.removeEventListener('click', clic)
  }, [propre])

  useEffect(() => {
    const racine = ref.current
    if (!racine) return
    rendreFormules(racine)
    const demonterFigures = monterFigures(racine)
    const demonterEvaluations = monterEvaluations(racine, prefixeNotes, rendreFormules)
    monterAutocorrections(racine, rendreFormules)
    const demonterSequences = monterSequences(racine)
    const ctx = groupe && slug ? { groupe, slug } : null
    const demonterComposants = apercuVersion ? monterApercus(racine, apercuVersion, rendreFormules, apercuEleve) : monterComposants(racine, ctx, rendreFormules)
    const demonterFormat4 = monterFormat4(racine, { contexte: ctx, cleEtape, figures, apercu: apercuVersion ? apercuExercices ?? [] : undefined }, rendreFormules)
    const demonterLiens = ctx && clesEtapes
      ? resoudreLiens(racine, clesEtapes.split(' '), (cle) => `/classe/${ctx.groupe}/${ctx.slug}/${cle}${window.location.search}`, naviguer)
      : () => {}
    return () => {
      demonterFigures()
      demonterEvaluations()
      demonterComposants()
      demonterFormat4()
      demonterLiens()
      demonterSequences()
    }
  // figures et apercuExercices arrivent avec le HTML de l'étape (même réponse du serveur) : `propre` suffit à relancer.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propre, prefixeNotes, groupe, slug, clesEtapes, apercuVersion, apercuEleve, naviguer, cleEtape])

  return <div ref={ref} className="lbody" dangerouslySetInnerHTML={{ __html: propre }} />
}
