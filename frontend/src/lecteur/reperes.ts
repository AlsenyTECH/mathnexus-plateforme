/**
 * Lot 50 : savoir de quel endroit de la leçon parle l'élève, sans le lui demander.
 *
 * Un « repère » est un titre, un exercice des pages cahier ou un exercice suivi. Ils sont numérotés dans l'ordre de la
 * page, AVANT que les composants ne s'y montent ; le serveur compte les mêmes éléments, dans le même ordre
 * (backend/seances/reperes.py). Le navigateur n'envoie donc qu'un numéro : le titre et le passage viennent du serveur.
 */
export const SELECTEUR = 'h2, h3, [class~="exo"], [data-composant="exercice"][data-cle]'

/** À appeler sur le HTML brut de la leçon. Ne fait rien si c'est déjà fait (les composants ont pu ajouter des titres). */
export function marquerReperes(racine: HTMLElement): void {
  if (racine.querySelector('[data-repere]')) return
  racine.querySelectorAll<HTMLElement>(SELECTEUR).forEach((e, i) => { e.dataset.repere = String(i + 1) })
}

/** Le dernier repère passé au-dessus du milieu de l'écran : ce que l'élève est en train de lire. 0 : le début de la leçon. */
export function repereVisible(racine: ParentNode = document, milieu = window.innerHeight / 2): number {
  let n = 0
  for (const e of racine.querySelectorAll<HTMLElement>('.lbody [data-repere]')) {
    if (e.getBoundingClientRect().top > milieu) break
    n = Number(e.dataset.repere)
  }
  return n
}

export function allerAuRepere(n: number): void {
  const e = document.querySelector<HTMLElement>(`.lbody [data-repere="${n}"]`)
  if (!e) return
  e.scrollIntoView({ block: 'start' })
  e.classList.add('repere-vise')
  window.setTimeout(() => e.classList.remove('repere-vise'), 2500)
}

/** Sous chaque exercice, « Une question sur cet exercice » : deux exercices peuvent être à l'écran en même temps. */
export function monterBoutonsExercices(racine: HTMLElement, demander: (n: number) => void): () => void {
  const boutons: HTMLElement[] = []
  racine.querySelectorAll<HTMLElement>('[class~="exo"][data-repere], [data-composant="exercice"][data-repere]').forEach((hote) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'question-exercice'
    b.textContent = 'Une question sur cet exercice'
    b.addEventListener('click', () => demander(Number(hote.dataset.repere)))
    // Un exercice suivi redessine tout son contenu à chaque réponse : le bouton vit donc à côté, pas dedans.
    if (hote.dataset.composant) hote.after(b)
    else hote.append(b)
    boutons.push(b)
  })
  return () => boutons.forEach((b) => b.remove())
}
