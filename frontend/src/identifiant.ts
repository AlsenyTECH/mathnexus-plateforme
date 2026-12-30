/**
 * Quel compte change de mot de passe ? Un gestionnaire de mots de passe (Chrome, iPhone…) ne remplace l'ancien que s'il
 * trouve le nom du compte dans le même formulaire, écrit comme il l'a enregistré à la connexion : « 77 123 45 67 » et
 * « +221771234567 » seraient pour lui deux comptes, et il continuerait à proposer le mot de passe provisoire.
 *
 * Lot 41b : ce nom est un numéro de téléphone ou un identifiant (« awa-k7m4 »).
 * Ce qui a été tapé reste en mémoire, jamais sur l'appareil : après un rechargement, on prend celui du compte.
 */
import type { Utilisateur } from './api/types'

export type NomsDuCompte = Pick<Utilisateur, 'telephone' | 'identifiant'>

let tape = ''

export function retenirSaisie(saisie: string) { tape = saisie.trim() }
export function oublierSaisie() { tape = '' }

/** Les lettres et les chiffres seulement, comme le serveur (comptes/identifiant.py) : « Awa K7M4 » est « awa-k7m4 ». */
const signes = (t: string) => t.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '')

function tapePour({ telephone, identifiant }: NomsDuCompte): boolean {
  if (identifiant && signes(tape) === signes(identifiant)) return true
  const chiffres = tape.replace(/\D/g, '')
  // 9 chiffres : un numéro sénégalais entier. Moins, ou un autre numéro : ce n'est pas ce compte.
  return !!telephone && chiffres.length >= 9 && telephone.replace(/\D/g, '').endsWith(chiffres.replace(/^00/, ''))
}

export function identifiantPour(compte: NomsDuCompte): string {
  return tapePour(compte) ? tape : compte.telephone ?? compte.identifiant ?? ''
}
