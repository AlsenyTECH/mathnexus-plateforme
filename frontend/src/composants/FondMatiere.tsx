/**
 * Le fond d'un bandeau de matière ou de chapitre (lot 36).
 * Si la matière a une vraie vidéo (voir fonds.ts), on la montre ; sinon on garde le dessin passé en `children`.
 * Même prudence que pour le hibou : l'image fixe d'abord, le clip seulement s'il est permis (voir hibou.ts),
 * les petits fichiers sur téléphone et en 3G. Le fond est décoratif : caché aux lecteurs d'écran.
 */
import type { ReactNode } from 'react'
import { fondVideo } from '../fonds'
import { ClipAdapte } from './Hibou'

export function FondMatiere({ matiere, children }: { matiere: string; children: ReactNode }) {
  const fichier = fondVideo(matiere)
  if (!fichier) return <span className="banniere-dessin">{children}</span>
  return <span className="banniere-dessin banniere-video" aria-hidden="true"><ClipAdapte base={`/fonds/${fichier}`} /></span>
}
