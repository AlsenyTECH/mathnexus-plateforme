/**
 * Le hibou, mascotte de MathNexus (lots 34 et 35) : quand jouer le clip, lequel, et où montrer le hibou du coin.
 * Séparé des composants pour être testé sans navigateur.
 *
 * Deux clips du même hibou :
 * - le grand (16:9, 1280 × 720, environ 110 Ko en WebM), qui sert de fond à la connexion et aux bandeaux ;
 * - le petit (640 × 360, environ 47 Ko), pour le téléphone et la 3G.
 * On garde l'image fixe quand l'élève a demandé moins d'animations, quand son téléphone économise les données, ou en 2G.
 */
export type Reseau = { animationsReduites: boolean; economie: boolean; reseau?: string }

export function videoPermise({ animationsReduites, economie, reseau }: Reseau): boolean {
  if (animationsReduites || economie) return false
  return reseau !== 'slow-2g' && reseau !== '2g'
}

/** Quel clip de fond charger : le grand seulement sur un écran large avec une bonne connexion. */
export function choisirClip({ largeur, reseau }: { largeur: number; reseau?: string }): 'grand' | 'petit' {
  return largeur > 760 && reseau !== '3g' ? 'grand' : 'petit'
}

/** Le hibou du coin (en bas à droite) : seulement sur ordinateur, là où la barre latérale est entière (lot 32). */
export function coinPermis(largeur: number): boolean {
  return largeur > 1100
}

/** Ce que le navigateur sait de la connexion (absent de Firefox et de Safari : on suppose alors qu'elle est bonne). */
export function connexionActuelle(): { saveData?: boolean; effectiveType?: string } | undefined {
  return (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
}
