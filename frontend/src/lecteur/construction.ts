/**
 * Atelier de géométrie (format 4). Le lot 29 y met les outils (règle, compas, équerre, rapporteur) ; d'ici là,
 * la figure de départ est annoncée sans outil.
 */
export interface DonneesConstruction {
  titre?: string
  consigne: string
  fenetre: [number, number, number, number]
  grille: boolean
  tolerance: number
  outils: string[]
  donnes: Record<string, unknown>[]
  attendus: Record<string, unknown>[]
}

export function monterConstruction(hote: HTMLElement, d: DonneesConstruction, _surVerdict?: (reussie: boolean) => void): () => void {
  hote.className = 'construction'
  hote.textContent = `${d.titre || 'Construction'} : l’atelier de géométrie arrive bientôt.`
  return () => {}
}
