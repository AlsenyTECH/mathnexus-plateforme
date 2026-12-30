import { useEffect, useMemo, useRef } from 'react'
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
import { marquerReperes, monterBoutonsExercices } from './reperes'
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
export function Contenu({ html, prefixeNotes, contexte = null, etapes, apercuVersion, apercuEleve = false, cleEtape, figures, apercuExercices, surQuestion }: {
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
  /** Lot 50 : l'élève a une question sur l'exercice numéro n (voir reperes.ts). Absent : pas de bouton. */
  surQuestion?: (repere: number) => void
}) {
  const naviguer = useNavigate()
  const clesEtapes = etapes?.join(' ') ?? ''
  const ref = useRef<HTMLDivElement>(null)
  const propre = useMemo(() => nettoyer(html), [html])
  // Deux chaînes plutôt que l'objet : un objet { groupe, slug } est recréé à chaque rendu, et
  // l'effet remonterait alors les composants (chronomètre compris) à chaque rendu.
  const groupe = contexte?.groupe
  const slug = contexte?.slug
  const vueEleve = contexte?.vueEleve === true

  useEffect(() => {
    const racine = ref.current
    if (!racine) return
    marquerReperes(racine)   // avant tout composant : le serveur compte les titres du HTML brut
    rendreFormules(racine)
    const demonterFigures = monterFigures(racine)
    const demonterEvaluations = monterEvaluations(racine, prefixeNotes, rendreFormules)
    monterAutocorrections(racine, rendreFormules)
    const demonterSequences = monterSequences(racine)
    const ctx = groupe && slug ? { groupe, slug, vueEleve } : null
    const demonterComposants = apercuVersion ? monterApercus(racine, apercuVersion, rendreFormules, apercuEleve) : monterComposants(racine, ctx, rendreFormules)
    const demonterFormat4 = monterFormat4(racine, { contexte: ctx, cleEtape, figures, apercu: apercuVersion ? apercuExercices ?? [] : undefined, prefixe: prefixeNotes }, rendreFormules)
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
  }, [propre, prefixeNotes, groupe, slug, vueEleve, clesEtapes, apercuVersion, apercuEleve, naviguer, cleEtape])

  const demander = useRef(surQuestion)
  demander.current = surQuestion
  const avecQuestions = surQuestion !== undefined
  useEffect(() => (ref.current && avecQuestions ? monterBoutonsExercices(ref.current, (n) => demander.current?.(n)) : undefined), [propre, avecQuestions])

  return <div ref={ref} className="lbody" dangerouslySetInnerHTML={{ __html: propre }} />
}
