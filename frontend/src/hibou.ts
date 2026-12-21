/**
 * Le hibou, mascotte de MathNexus (lot 34) : quand jouer le clip, quand garder l'image fixe.
 * Séparé du composant pour être testé sans navigateur.
 *
 * Le clip pèse environ 55 Ko (5 secondes, sans son) : il passe en 3G. On garde pourtant l'image fixe quand
 * l'élève a demandé moins d'animations, quand son téléphone économise les données, ou en 2G.
 */
export type Reseau = { animationsReduites: boolean; economie: boolean; reseau?: string }

export function videoPermise({ animationsReduites, economie, reseau }: Reseau): boolean {
  if (animationsReduites || economie) return false
  return reseau !== 'slow-2g' && reseau !== '2g'
}

/** Ce que le navigateur sait de la connexion (absent de Firefox et de Safari : on suppose alors qu'elle est bonne). */
export function connexionActuelle(): { saveData?: boolean; effectiveType?: string } | undefined {
  return (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
}
