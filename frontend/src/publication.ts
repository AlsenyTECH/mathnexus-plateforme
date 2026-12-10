/**
 * Lot 21 : où en est un parcours dans « rédaction → brouillon → relecture → publié ». Sans affichage (testé à part).
 * La rédaction se fait hors de la plateforme (projet Claude du parcours, puis son dépôt GitHub) ; le dépôt envoie le
 * paquet, qui arrive en brouillon. La relecture commence quand l'admin ouvre l'aperçu du brouillon.
 */
import type { ResumeVersion } from './api/types'

export type EtapePublication = 0 | 1 | 2 | 3
export const ETAPES_PUBLICATION = ['Rédaction', 'Brouillon', 'Relecture', 'Publié'] as const

export function etatPublication(versions: ResumeVersion[]): { etape: EtapePublication; aRelire: ResumeVersion | null; publiee: ResumeVersion | null } {
  const publiee = versions.find((v) => v.statut === 'publiee') ?? null
  const brouillons = versions.filter((v) => v.statut === 'brouillon' && (!publiee || v.numero > publiee.numero))
  brouillons.sort((a, b) => b.numero - a.numero)
  const aRelire = brouillons[0] ?? null
  if (aRelire) return { etape: aRelire.relecture_le ? 2 : 1, aRelire, publiee }
  return { etape: publiee ? 3 : 0, aRelire: null, publiee }
}
