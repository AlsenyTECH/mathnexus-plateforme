/**
 * Les séquences pas à pas : <div data-composant="sequence"> contenant des <div class="seq-etape">.
 *
 * Le paquet apporte toutes les étapes déjà dessinées (une figure et sa légende chacune) : aucun script ne
 * voyage avec le contenu. Ici, on n'en montre qu'une à la fois et on ajoute « Précédent » / « Étape suivante ».
 * Sans ce module (aperçu statique), les étapes restent simplement les unes sous les autres.
 */
export function monterSequences(racine: HTMLElement): () => void {
  const nettoyages: (() => void)[] = []
  racine.querySelectorAll<HTMLElement>('[data-composant="sequence"]').forEach((bloc) => {
    const etapes = Array.from(bloc.querySelectorAll<HTMLElement>(':scope > .seq-etape'))
    if (etapes.length < 2) return
    const commandes = document.createElement('div')
    commandes.className = 'seq-ctl'
    const precedent = document.createElement('button')
    precedent.type = 'button'
    precedent.className = 'seq-btn seq-prec'
    precedent.textContent = 'Précédent'
    const suivant = document.createElement('button')
    suivant.type = 'button'
    suivant.className = 'seq-btn seq-suiv'
    const compteur = document.createElement('span')
    compteur.className = 'seq-num'
    compteur.setAttribute('aria-live', 'polite')
    commandes.append(precedent, suivant, compteur)
    bloc.append(commandes)
    bloc.classList.add('seq-active')
    let i = 0
    const afficher = () => {
      etapes.forEach((e, k) => { e.hidden = k !== i })
      precedent.disabled = i === 0
      suivant.disabled = i === etapes.length - 1
      suivant.textContent = i === etapes.length - 1 ? 'Terminé' : 'Étape suivante'
      compteur.textContent = `Étape ${i + 1} sur ${etapes.length}`
    }
    const reculer = () => { if (i > 0) { i--; afficher() } }
    const avancer = () => { if (i < etapes.length - 1) { i++; afficher() } }
    precedent.addEventListener('click', reculer)
    suivant.addEventListener('click', avancer)
    afficher()
    nettoyages.push(() => {
      commandes.remove()
      bloc.classList.remove('seq-active')
      etapes.forEach((e) => { e.hidden = false })
    })
  })
  return () => nettoyages.forEach((n) => n())
}
