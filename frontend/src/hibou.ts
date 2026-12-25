/**
 * Le hibou, mascotte de MathNexus (lots 34 et 35) : quand jouer le clip, lequel, et avec quelle humeur (lot 40).
 * Séparé des composants pour être testé sans navigateur.
 *
 * Deux clips du même hibou :
 * - le grand (16:9, 1280 × 720, environ 110 Ko en WebM), qui sert de fond à la connexion et aux bandeaux ;
 * - le petit (640 × 360, environ 47 Ko), pour le téléphone et la 3G.
 * On garde l'image fixe quand l'élève a demandé moins d'animations, quand son téléphone économise les données, ou en 2G.
 */
import { lirePreferences } from './preferences'

export type Reseau = { animationsReduites: boolean; economie: boolean; reseau?: string }

export function videoPermise({ animationsReduites, economie, reseau }: Reseau): boolean {
  if (animationsReduites || economie) return false
  return reseau !== 'slow-2g' && reseau !== '2g'
}

/** Quel clip de fond charger : le grand seulement sur un écran large avec une bonne connexion. */
export function choisirClip({ largeur, reseau }: { largeur: number; reseau?: string }): 'grand' | 'petit' {
  return largeur > 760 && reseau !== '3g' ? 'grand' : 'petit'
}

/** Ce que le navigateur sait de la connexion (absent de Firefox et de Safari : on suppose alors qu'elle est bonne). */
export function connexionActuelle(): { saveData?: boolean; effectiveType?: string } | undefined {
  return (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
}

/**
 * Lot 40 : les humeurs du hibou, tirées du même clip. Il réagit à ce que fait l'élève, jamais pendant la lecture :
 * `attentif` (accueil), `jubile` (réponse juste, félicitations), `encourage` (réponse fausse, travail en retard),
 * `dort` (tout est fait ; image fixe seulement).
 */
export type Humeur = 'attentif' | 'jubile' | 'encourage' | 'dort'
export const HUMEURS: Humeur[] = ['attentif', 'jubile', 'encourage', 'dort']

/** Le hibou peut bouger : réglage de l'élève (Moi › Affichage), « Réduire les animations », économie de données. */
export function hibouAnime(): boolean {
  if (!lirePreferences().hibou) return false
  const reduites = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const c = connexionActuelle()
  return videoPermise({ animationsReduites: reduites, economie: !!c?.saveData, reseau: c?.effectiveType })
}

/**
 * Lot 45 : lance le clip tout de suite, sans attendre que l'élève le touche.
 * Certains téléphones refusent (iPhone en mode économie d'énergie : la vidéo reste figée avec un bouton lecture).
 * `siRefus` est alors appelé, pour montrer l'image animée (`-anime.webp`), qui n'a pas besoin d'être lancée.
 */
export function demarrerClip(video: HTMLVideoElement, siRefus: () => void): void {
  video.muted = true
  video.play()?.catch((e: unknown) => { if ((e as DOMException | undefined)?.name === 'NotAllowedError') siRefus() })
}

/**
 * Le hibou dans un rond, avec son humeur, pour le code sans React (les exercices du lecteur).
 * L'image fixe d'abord ; le clip par-dessus s'il est permis. Décoratif : le verdict est écrit à côté.
 */
export function creerHibou(humeur: Humeur): HTMLElement {
  const rond = document.createElement('span')
  rond.className = `hibou-humeur humeur-${humeur}`
  rond.setAttribute('aria-hidden', 'true')
  const image = document.createElement('img')
  image.src = `/hibou/humeur-${humeur}.jpg`
  image.alt = ''
  image.width = image.height = 240
  rond.append(image)
  if (humeur !== 'dort' && hibouAnime()) {
    const video = document.createElement('video')
    video.muted = video.loop = video.playsInline = video.autoplay = true
    video.tabIndex = -1
    for (const [ext, type] of [['webm', 'video/webm'], ['mp4', 'video/mp4']]) {
      const source = document.createElement('source')
      source.src = `/hibou/humeur-${humeur}.${ext}`
      source.type = type
      video.append(source)
    }
    rond.append(video)
    demarrerClip(video, () => {
      // Posée par-dessus l'image fixe, qui reste dessous si l'image animée ne se charge pas (réseau coupé).
      const anime = image.cloneNode() as HTMLImageElement
      anime.src = `/hibou/humeur-${humeur}-anime.webp`
      video.replaceWith(anime)
    })
  }
  return rond
}
