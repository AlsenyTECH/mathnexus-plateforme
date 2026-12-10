/** Lot 24 : les niveaux d'une classe, dans l'ordre (mêmes valeurs que Groupe.Cycle côté serveur). */
export const NIVEAUX_CLASSE = {
  elementaire: 'Élémentaire',
  college: 'Collège',
  lycee: 'Lycée',
  prepa: 'Prépa',
  pro: 'BTS / formation professionnelle',
  universite: 'Université',
  continue: 'Formation continue',
  autre: 'Autre',
} as const

export type NiveauClasse = keyof typeof NIVEAUX_CLASSE

/** Le libellé d'un niveau ; une valeur inconnue (ajoutée plus tard au serveur) s'affiche telle quelle. */
export function libelleNiveau(valeur: string): string {
  return (NIVEAUX_CLASSE as Record<string, string>)[valeur] ?? valeur
}
