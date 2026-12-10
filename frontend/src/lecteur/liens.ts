/**
 * Lot 9 : les liens d'un fragment vers une autre étape. Le moteur écrit ces liens vers le site public
 * (`…/module-3.html#m3-cle`) ; dans la plateforme, si l'ancre est une clé d'étape du parcours, le lien mène à
 * cette étape de la classe. Seuls http(s) et les liens relatifs sont pris en compte.
 */
export function cibleInterne(href: string, cles: string[]): string | null {
  const diese = href.indexOf('#')
  if (diese <= 0) return null                 // pas d'ancre, ou ancre de la même page
  const avant = href.slice(0, diese)
  if (/^[a-z][a-z0-9+.-]*:/i.test(avant) && !/^https?:/i.test(avant)) return null
  const cle = decodeURIComponent(href.slice(diese + 1))
  return cles.includes(cle) ? cle : null
}

/** Réécrit les liens internes d'une étape et les fait suivre par le routeur (sans recharger la page). */
export function resoudreLiens(racine: HTMLElement, cles: string[], adresse: (cle: string) => string, aller: (chemin: string) => void): () => void {
  const liens: [HTMLAnchorElement, (e: MouseEvent) => void][] = []
  racine.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((a) => {
    const cle = cibleInterne(a.getAttribute('href') ?? '', cles)
    if (!cle) return
    const chemin = adresse(cle)
    a.setAttribute('href', chemin)
    a.removeAttribute('target')
    const clic = (e: MouseEvent) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return
      e.preventDefault()
      aller(chemin)
    }
    a.addEventListener('click', clic)
    liens.push([a, clic])
  })
  return () => liens.forEach(([a, f]) => a.removeEventListener('click', f))
}
