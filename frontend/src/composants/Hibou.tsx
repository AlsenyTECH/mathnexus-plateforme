/**
 * Le hibou de MathNexus : un vrai grand-duc filmé, sur sa branche, la nuit.
 *
 * Trois façons de le montrer :
 * - `HibouFond` (lot 35) : en grand, comme fond d'une page ou d'un bandeau (connexion, accueil, félicitations, 404) ;
 * - `HibouCoin` (lot 35) : un rond animé en bas à droite, sur ordinateur, qui ouvre les raccourcis de l'espace ;
 * - `Hibou` (lot 34) : une petite fenêtre avec une phrase.
 *
 * Comment ça marche, pour les trois :
 * - l'image fixe s'affiche toujours, tout de suite ;
 * - le clip (5 s, sans son, en boucle) se pose par-dessus seulement si `videoPermise` le veut (voir hibou.ts) ;
 * - le navigateur charge le clip à part : la page n'attend jamais la vidéo ;
 * - onglet caché → le clip se met en pause (batterie du téléphone).
 * Le hibou est décoratif (alt vide, vidéo cachée aux lecteurs d'écran) ; ce qu'il « dit » est du vrai texte.
 */
import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { choisirClip, coinPermis, connexionActuelle, videoPermise } from '../hibou'

const reduit = () => (typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : undefined)
function permise(animationsReduites = false): boolean {
  const c = connexionActuelle()
  return videoPermise({ animationsReduites, economie: !!c?.saveData, reseau: c?.effectiveType })
}

/**
 * Un « hook » : une fonction qui range dans un composant un état et ses effets, pour les réutiliser.
 * Celui-ci dit s'il faut jouer le clip, et donne la référence à poser sur la balise <video>.
 */
function useClip(): { video: boolean; ref: RefObject<HTMLVideoElement | null> } {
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

  return { video, ref }
}

/** L'image fixe, et le clip par-dessus quand il est permis. `base` : adresse sans extension. */
function Clip({ base, largeur, hauteur }: { base: string; largeur: number; hauteur: number }) {
  const { video, ref } = useClip()
  return (
    <>
      <img src={`${base}.jpg`} alt="" width={largeur} height={hauteur} decoding="async" />
      {video && (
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
  return clip === 'grand' ? <Clip base={base} largeur={1280} hauteur={720} /> : <Clip base={`${base}-petit`} largeur={640} hauteur={360} />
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
 * Le hibou du coin (lot 35) : en bas à droite sur ordinateur, à la place habituelle d'une aide.
 * Un clic ouvre les raccourcis de l'espace où l'on est (les mêmes liens que le menu) ; Échap ou un changement de
 * page le referme. Ce n'est pas un chat : aucune donnée ne part, rien n'est demandé au serveur.
 */
export function HibouCoin({ liens, parole = 'Je suis là. Où veux-tu aller ?' }: { liens: { vers: string; libelle: string }[]; parole?: string }) {
  const [visible, setVisible] = useState(() => coinPermis(window.innerWidth))
  // Le panneau est ouvert « sur » une adresse : en changeant de page, il se retrouve fermé sans rien faire de plus.
  const chemin = useLocation().pathname
  const [ouvertSur, setOuvertSur] = useState<string | null>(null)
  const ouvert = ouvertSur === chemin
  const setOuvert = (o: boolean) => setOuvertSur(o ? chemin : null)

  useEffect(() => {
    const suivre = () => setVisible(coinPermis(window.innerWidth))
    window.addEventListener('resize', suivre)
    return () => window.removeEventListener('resize', suivre)
  }, [])
  // Lot 39 : le panneau se ferme aussi par un clic (ou un toucher) n'importe où ailleurs, comme le menu Affichage ;
  // avant, il fallait recliquer sur le hibou. `zone` est le hibou et son panneau : un clic dedans ne ferme rien.
  const zone = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!ouvert) return
    const touche = (e: KeyboardEvent) => { if (e.key === 'Escape') setOuvertSur(null) }
    const dehors = (e: PointerEvent) => { if (zone.current && !zone.current.contains(e.target as Node)) setOuvertSur(null) }
    window.addEventListener('keydown', touche)
    document.addEventListener('pointerdown', dehors)
    return () => { window.removeEventListener('keydown', touche); document.removeEventListener('pointerdown', dehors) }
  }, [ouvert])

  if (!visible) return null
  return (
    <div className="hibou-coin" ref={zone}>
      {ouvert && (
        <div className="hibou-coin-panneau" id="hibou-coin-panneau">
          <p className="hibou-coin-parole">{parole}</p>
          <nav aria-label="Raccourcis du hibou">
            {liens.map((l) => <Link key={l.vers} to={l.vers}>{l.libelle}</Link>)}
            <Link to="/guide">Aide et guide</Link>
          </nav>
        </div>
      )}
      <button type="button" className="hibou-coin-bouton" aria-expanded={ouvert} aria-controls="hibou-coin-panneau"
        aria-label={ouvert ? 'Le hibou de MathNexus : fermer les raccourcis' : 'Le hibou de MathNexus : ouvrir les raccourcis'}
        onClick={() => setOuvert(!ouvert)}>
        <Clip base="/hibou/hibou" largeur={640} hauteur={480} />
      </button>
    </div>
  )
}
