/**
 * Le hibou de MathNexus : un vrai grand-duc filmé, sur sa branche, la nuit.
 *
 * Trois façons de le montrer :
 * - `HibouFond` (lot 35) : en grand, comme fond d'une page ou d'un bandeau (connexion, accueil, félicitations, 404) ;
 * - `HibouHumeur` et `BulleHibou` (lot 40) : un rond qui réagit (attentif, jubile, encourage, dort) ;
 * - `Hibou` (lot 34) : une petite fenêtre avec une phrase.
 *
 * Comment ça marche, pour les trois :
 * - l'image fixe s'affiche toujours, tout de suite ;
 * - le clip (5 s, sans son, en boucle) se pose par-dessus seulement si `videoPermise` le veut (voir hibou.ts) ;
 * - le navigateur charge le clip à part : la page n'attend jamais la vidéo ;
 * - si le téléphone refuse de lancer la vidéo, une image animée la remplace (lot 45) : rien à toucher ;
 * - onglet caché → le clip se met en pause (batterie du téléphone).
 * Le hibou est décoratif (alt vide, vidéo cachée aux lecteurs d'écran) ; ce qu'il « dit » est du vrai texte.
 */
import { useEffect, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import { choisirClip, connexionActuelle, demarrerClip, videoPermise, type Humeur } from '../hibou'
import { lirePreferences } from '../preferences'

const reduit = () => (typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : undefined)
function permise(animationsReduites = false): boolean {
  if (!lirePreferences().hibou) return false   // lot 40 : réglage « Le hibou bouge »
  const c = connexionActuelle()
  return videoPermise({ animationsReduites, economie: !!c?.saveData, reseau: c?.effectiveType })
}

/**
 * Un « hook » : une fonction qui range dans un composant un état et ses effets, pour les réutiliser.
 * Celui-ci dit s'il faut jouer le clip, et donne la référence à poser sur la balise <video>.
 */
function useClip(): { video: boolean; refuse: boolean; ref: RefObject<HTMLVideoElement | null> } {
  // Décidé une fois, au premier affichage (la fonction passée à useState n'est appelée qu'à ce moment-là).
  const [video, setVideo] = useState(() => permise(reduit()?.matches))
  const [refuse, setRefuse] = useState(false)   // lot 45 : le téléphone ne lance pas la vidéo tout seul
  const ref = useRef<HTMLVideoElement>(null)

  // Si l'élève change le réglage « Réduire les animations » pendant qu'il est là, on suit.
  useEffect(() => {
    const mq = reduit()
    if (!mq?.addEventListener) return
    const suivre = () => setVideo(permise(mq.matches))
    mq.addEventListener('change', suivre)
    return () => mq.removeEventListener('change', suivre)
  }, [])

  useEffect(() => {
    if (!video || refuse) return
    if (ref.current && !document.hidden) demarrerClip(ref.current, () => setRefuse(true))
    const selonOnglet = () => {
      const v = ref.current
      if (!v) return
      if (document.hidden) v.pause()
      else demarrerClip(v, () => setRefuse(true))
    }
    document.addEventListener('visibilitychange', selonOnglet)
    return () => document.removeEventListener('visibilitychange', selonOnglet)
  }, [video, refuse])

  return { video, refuse, ref }
}

/**
 * L'image fixe, et le clip par-dessus quand il est permis. `base` : adresse sans extension.
 * Si le téléphone refuse la vidéo, `anime` (image animée, une seule taille) prend sa place (lot 45).
 */
function Clip({ base, anime = base, largeur, hauteur }: { base: string; anime?: string; largeur: number; hauteur: number }) {
  const { video, refuse, ref } = useClip()
  return (
    <>
      <img src={`${base}.jpg`} alt="" width={largeur} height={hauteur} decoding="async" />
      {video && refuse && <img src={`${anime}-anime.webp`} alt="" width={largeur} height={hauteur} />}
      {video && !refuse && (
        <video ref={ref} muted loop playsInline autoPlay preload="auto" poster={`${base}.jpg`} aria-hidden="true" tabIndex={-1}>
          <source src={`${base}.webm`} type="video/webm" />
          <source src={`${base}.mp4`} type="video/mp4" />
        </video>
      )}
    </>
  )
}

/**
 * Le hibou en grand, en fond de son parent (lot 35). Le parent doit être positionné (`position:relative`) ;
 * le voile qui garde le texte lisible et la place du hibou se règlent en CSS (variables `--hibou-*`, refonte.css).
 */
export function HibouFond() {
  return <div className="hibou-fond" aria-hidden="true"><ClipAdapte base="/hibou/hibou-fond" /></div>
}

/**
 * Un clip de fond en deux tailles : `<base>` (1280 × 720) sur écran large, `<base>-petit` (640 × 360) sur téléphone
 * et en 3G. Sert au hibou et aux fonds vidéo des matières (lot 36).
 */
export function ClipAdapte({ base }: { base: string }) {
  // Choisi une fois : on ne recharge pas un autre clip si la fenêtre change de taille.
  const [clip] = useState(() => choisirClip({ largeur: window.innerWidth, reseau: connexionActuelle()?.effectiveType }))
  return clip === 'grand' ? <Clip base={base} largeur={1280} hauteur={720} /> : <Clip base={`${base}-petit`} anime={base} largeur={640} hauteur={360} />
}

/** La petite fenêtre du lot 34, avec une phrase. */
export function Hibou({ parole, taille = 'moyen' }: { parole?: string; taille?: 'petit' | 'moyen' | 'grand' }) {
  return (
    <figure className={`hibou hibou-${taille}`}>
      {parole && <figcaption className="hibou-parole"><span className="sr-only">Le hibou de MathNexus : </span>{parole}</figcaption>}
      <div className="hibou-fenetre"><Clip base="/hibou/hibou" largeur={640} hauteur={480} /></div>
    </figure>
  )
}

/**
 * Lot 40 : le hibou dans un rond, avec son humeur (accueil, félicitations, fin de leçon). Même règles que les autres :
 * image fixe d'abord, clip s'il est permis, et l'élève peut l'arrêter dans Moi › Affichage.
 */
export function HibouHumeur({ humeur, taille = 'moyen' }: { humeur: Humeur; taille?: 'petit' | 'moyen' | 'grand' }) {
  return (
    <span className={`hibou-humeur humeur-${humeur} hibou-h-${taille}`} aria-hidden="true">
      {humeur === 'dort'
        ? <img src="/hibou/humeur-dort.jpg" alt="" width={240} height={240} decoding="async" />
        : <Clip base={`/hibou/humeur-${humeur}`} largeur={240} hauteur={240} />}
    </span>
  )
}

/** Le hibou et sa phrase, dans une bulle. `humeur` change sa tête ; la phrase dit la même chose à qui ne le voit pas. */
export function BulleHibou({ humeur, children }: { humeur: Humeur; children: ReactNode }) {
  return (
    <div className="bulle-hibou">
      <HibouHumeur humeur={humeur} key={humeur} />
      <div className="bulle-hibou-texte">{children}</div>
    </div>
  )
}
