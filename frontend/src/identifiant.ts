/**
 * Quel compte change de mot de passe ? Un gestionnaire de mots de passe (Chrome, iPhone…) ne remplace l'ancien que s'il
 * trouve l'identifiant dans le même formulaire, écrit comme il l'a enregistré à la connexion : « 77 123 45 67 » et
 * « +221771234567 » seraient pour lui deux comptes, et il continuerait à proposer le mot de passe provisoire.
 *
 * Le numéro tapé reste en mémoire, jamais sur l'appareil : après un rechargement, on prend celui du compte.
 */
let tape = ''

export function retenirNumero(numero: string) { tape = numero.trim() }
export function oublierNumero() { tape = '' }

export function identifiantPour(telephone: string): string {
  const chiffres = tape.replace(/\D/g, '')
  // 9 chiffres : un numéro sénégalais entier. Moins, ou un autre numéro : ce n'est pas ce compte.
  return chiffres.length >= 9 && telephone.replace(/\D/g, '').endsWith(chiffres.replace(/^00/, '')) ? tape : telephone
}
