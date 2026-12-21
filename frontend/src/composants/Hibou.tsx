/**
 * Le hibou de MathNexus (lot 34) : un vrai grand-duc filmé, dans une petite fenêtre, avec une phrase.
 *
 * Comment ça marche :
 * - l'image fixe (26 Ko) s'affiche toujours, tout de suite ;
 * - le clip (5 s, sans son, en boucle) se pose par-dessus seulement si `videoPermise` le veut (voir hibou.ts) ;
 * - le navigateur charge le clip à part : la page n'attend jamais la vidéo ;
 * - onglet caché → le clip se met en pause (batterie du téléphone).
 * La fenêtre est décorative (alt vide, vidéo cachée aux lecteurs d'écran) ; la phrase est du vrai texte.
 */
import { useEffect, useRef, useState } from 'react'
import { connexionActuelle, videoPermise } from '../hibou'

const reduit = () => (typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : undefined)
function permise(animationsReduites = false): boolean {
  const c = connexionActuelle()
  return videoPermise({ animationsReduites, economie: !!c?.saveData, reseau: c?.effectiveType })
}

export function Hibou({ parole, taille = 'moyen' }: { parole?: string; taille?: 'petit' | 'moyen' | 'grand' }) {
  // Décidé une fois, au premier affichage (la fonction passée à useState n'est appelée qu'à ce moment-là).
  const [video, setVideo] = useState(() => permise(reduit()?.matches))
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
    if (!video) return
    const selonOnglet = () => {
      const v = ref.current
      if (!v) return
      if (document.hidden) v.pause()
      else void v.play()?.catch(() => { /* lecture refusée par le navigateur : l'image fixe reste */ })
    }
    document.addEventListener('visibilitychange', selonOnglet)
    return () => document.removeEventListener('visibilitychange', selonOnglet)
  }, [video])

  return (
    <figure className={`hibou hibou-${taille}`}>
      {parole && <figcaption className="hibou-parole"><span className="sr-only">Le hibou de MathNexus : </span>{parole}</figcaption>}
      <div className="hibou-fenetre">
        <img src="/hibou/hibou.jpg" alt="" width={640} height={480} decoding="async" />
        {video && (
          <video ref={ref} muted loop playsInline autoPlay preload="auto" poster="/hibou/hibou.jpg" aria-hidden="true" tabIndex={-1}>
            <source src="/hibou/hibou.webm" type="video/webm" />
            <source src="/hibou/hibou.mp4" type="video/mp4" />
          </video>
        )}
      </div>
    </figure>
  )
}
