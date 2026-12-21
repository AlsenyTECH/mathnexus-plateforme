/**
 * Lot 33 : « tantôt ça, tantôt autre chose ». À chaque visite de l'accueil, on montre le dessin d'un autre chapitre.
 * Le compteur vit dans le navigateur (localStorage) : rien n'est envoyé au serveur. S'il est illisible (navigation
 * privée), on prend le jour du mois : le dessin change quand même d'un jour à l'autre.
 */
const CLE = 'mathnexus.visite'

export function compteurVisite(): number {
  try {
    const n = (Number(localStorage.getItem(CLE)) || 0) + 1
    localStorage.setItem(CLE, String(n))
    return n
  } catch {
    return new Date().getDate()
  }
}

/** L'élément du tour : la liste est parcourue en rond. */
export function choisirDuTour<T>(liste: T[], compteur: number): T | undefined {
  if (liste.length === 0) return undefined
  return liste[((compteur % liste.length) + liste.length) % liste.length]
}
