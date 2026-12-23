/**
 * Lot 42 : une leçon se lit écran par écran, une idée à la fois.
 *
 * Le paquet ne change pas : `decouper` lit le HTML déjà nettoyé de la leçon et marque chaque bloc de premier niveau
 * avec le numéro de son écran (`data-page`). Le lecteur garde TOUT le contenu dans la page et cache seulement les
 * autres écrans : un chronomètre, une réponse ou un graphique commencé restent en place quand on tourne la page.
 *
 * Les règles, dans l'ordre :
 * 1. un titre (h2, h3, h4) ouvre un écran ;
 * 2. un exercice, un test ou une vidéo a son écran, avec le titre ou la phrase qui l'annonce ;
 * 3. un écran déjà long se coupe avant un bloc (à retenir, figure, exemple…), jamais après un titre ni une phrase
 *    qui finit par « : » ;
 * 4. un reste minuscule rejoint l'écran d'à côté ; une leçon courte reste en un seul écran.
 */
export interface PageLecon { type: string; tests: string[] }

const SEUL = '.exo,.exo-interactif,.qcm,.eval,.evd,.chrono,figure.video,.video,[data-composant="exercice"],[data-composant="evaluation"],[data-composant="video"],[data-composant="construction"]'
const BLOC = '.retenir,.demo,.exemple,.methode,.howto,.pieges,.confusion,.warn,.master,.prof,.copie,.fiche,.code,.table-wrap,.graphfig,.seq,.section,figure,table,[data-composant]'
/** Longueur (en caractères) à partir de laquelle on coupe avant un bloc ; reste trop petit pour faire un écran. */
const LONG = 850
const MINUSCULE = 140

const estTitre = (e: Element) => /^H[1-6]$/.test(e.tagName)
const texte = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()
const annonce = (e: Element) => estTitre(e) || /[:：]\s*$/.test(texte(e)) || e.classList.contains('lab')
const visuel = (e: Element) => e.matches('canvas,svg,img,figure,.graphfig,[data-composant]') || Boolean(e.querySelector('canvas,svg,img,.graphfig,[data-fig],[data-composant]'))
const poids = (e: Element) => texte(e).length + (visuel(e) ? 450 : 0)

function typeDe(blocs: Element[]): string {
  const a = (s: string) => blocs.some((b) => b.matches(s) || b.querySelector(s))
  const corps = blocs.filter((b) => !estTitre(b))
  const titre = blocs.filter(estTitre).map(texte).join(' ').toLowerCase()
  if (a('[data-composant="evaluation"],.eval,.evd')) return 'le test'
  if (a('.exo,[data-composant="exercice"],[data-composant="construction"],.chrono')) return 'à toi'
  if (a('.qcm')) return 'vérifie'
  if (a('figure.video,.video,[data-composant="video"]')) return 'la vidéo'
  if (/exemple/.test(titre) || corps.every((b) => b.matches('.exemple'))) return 'un exemple'
  if (/pi[eè]ge/.test(titre) || corps.some((b) => b.matches('.pieges'))) return 'les pièges'
  if (corps.length > 0 && corps.every((b) => b.matches('.retenir,.fiche'))) return 'à retenir'
  if (/m[ée]thode/.test(titre) || corps.some((b) => b.matches('.methode,.howto'))) return 'la méthode'
  if (corps.some((b) => b.matches('.demo'))) return 'la démonstration'
  if (a('.graphfig,[data-composant="graphique"],[data-composant="sequence"]')) return 'je regarde'
  return 'comprendre'
}

export function decouper(html: string): { html: string; pages: PageLecon[] } {
  const corps = new DOMParser().parseFromString(html, 'text/html').body
  // Un texte posé sans balise n'a pas d'attribut : on l'enveloppe pour pouvoir le cacher avec son écran.
  for (const n of Array.from(corps.childNodes)) {
    if (n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) {
      const p = corps.ownerDocument.createElement('p')
      n.replaceWith(p)
      p.append(n)
    }
  }
  const pages: Element[][] = []
  let page: Element[] = []
  let total = 0
  let apresSeul = false
  const fermer = () => { if (page.length) pages.push(page); page = []; total = 0; apresSeul = false }
  for (const b of Array.from(corps.children)) {
    if (apresSeul) fermer()   // rien ne se colle sous un exercice (règle 2) ; un petit reste y reviendra (règle 4)
    const dernier = page.at(-1)
    const accroche = dernier !== undefined && annonce(dernier)
    const seul = b.matches(SEUL)
    // Le titre ou la phrase qui annonce suit le bloc : s'il reste autre chose avant lui, c'est lui qui ouvre l'écran.
    const entete = () => {
      const debut = page.length - Array.from(page).reverse().findIndex((x) => !annonce(x))
      if (page.every(annonce)) return
      const garde = page.splice(debut)
      fermer()
      page = garde
      total = garde.reduce((s, x) => s + poids(x), 0)
    }
    if (estTitre(b)) { if (!page.every(estTitre)) fermer() }
    else if (seul) { if (accroche) entete(); else if (page.length && total >= MINUSCULE) fermer() }
    else if (page.length && !accroche && total + poids(b) > LONG && (b.matches(BLOC) || total > LONG)) fermer()
    page.push(b)
    total += poids(b)
    if (seul) apresSeul = true
  }
  fermer()
  // Un écran minuscule (une note, une phrase, un objectif) rejoint son voisin.
  const petite = (p: Element[]) => !p.some((b) => estTitre(b) || visuel(b) || b.matches(SEUL)) && p.reduce((s, b) => s + poids(b), 0) < MINUSCULE
  for (let i = 0; i < pages.length;) {
    if (pages.length === 1 || !petite(pages[i])) { i++; continue }
    const [p] = pages.splice(i, 1)
    if (i === 0) pages[0].unshift(...p); else pages[i - 1].push(...p)
  }
  pages.forEach((p, i) => p.forEach((b) => b.setAttribute('data-page', String(i))))
  return {
    html: corps.innerHTML,
    pages: pages.map((p) => ({
      type: typeDe(p),
      tests: p.flatMap((b) => [b, ...b.querySelectorAll('[data-composant="evaluation"]')])
        .filter((b) => b.getAttribute('data-composant') === 'evaluation').map((b) => b.getAttribute('data-cle') ?? ''),
    })),
  }
}

/** Montre un seul écran (ou tout, avec `null`). Un attribut et non une classe : les composants réécrivent la
 * leur (`className = 'exercice'`) quand ils arrivent, après ce passage. */
export function montrerPage(racine: HTMLElement, page: number | null): void {
  racine.querySelectorAll<HTMLElement>(':scope > [data-page]').forEach((b) => { b.toggleAttribute('data-hors-ecran', page !== null && b.dataset.page !== String(page)) })
}

/** L'écran où se trouve un élément de la leçon (lien interne « #… »). */
export function pageDe(racine: HTMLElement, cible: Element): number | null {
  const bloc = Array.from(racine.children).find((b) => b.contains(cible)) as HTMLElement | undefined
  return bloc?.dataset.page === undefined ? null : Number(bloc.dataset.page)
}

/** « Tout lire » : gardé sur l'appareil. Par défaut, écran par écran. */
const CLE = 'mathnexus:tout-lire'
export function lireToutLire(): boolean {
  try { return localStorage.getItem(CLE) === '1' } catch { return false }
}
export function garderToutLire(oui: boolean): void {
  try { localStorage.setItem(CLE, oui ? '1' : '0') } catch { /* stockage refusé : le choix vaut pour cette page */ }
}
