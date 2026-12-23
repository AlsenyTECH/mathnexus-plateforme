/**
 * Retrouver un parcours (lot 24, refait au lot 44) : Administration › Parcours et « Rattacher un parcours ».
 * Des fonctions pures, testées à part (tests/lot24.test.tsx, tests/lot44.test.tsx) ; les écrans ne font que les appeler.
 */
import type { ParcoursCatalogue } from './api/types'
import { etatPublication } from './publication'

/** Minuscules, sans accents : « Équations » se trouve en tapant « equa ». */
export function normaliser(texte: string): string {
  return texte.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

// --- La classe d'un parcours -----------------------------------------------------------

/** Un parcours dont le paquet ne dit pas la classe : rangé à part, pour ne pas se perdre. */
export const A_CLASSER = 'À classer'

/** Le « niveau » d'un paquet est un texte libre : les écritures courantes d'une même classe sont réunies. */
const ECRITURES: [RegExp, string][] = [
  [/^(6 ?(e|eme)|sixieme)$/, '6e'],
  [/^(5 ?(e|eme)|cinquieme)$/, '5e'],
  [/^(4 ?(e|eme)|quatrieme)$/, '4e'],
  [/^(3 ?(e|eme)|troisieme)$/, '3e'],
  [/^(2 ?n?de|seconde)$/, 'Seconde'],
  [/^(1 ?(re|ere)|premiere)$/, 'Première'],
  [/^(tle|terminale)$/, 'Terminale'],
]

export function classeDe(p: Pick<ParcoursCatalogue, 'niveau'>): string {
  const brut = (p.niveau ?? '').trim()
  if (!brut) return A_CLASSER
  const n = normaliser(brut)
  return ECRITURES.find(([motif]) => motif.test(n))?.[1] ?? brut
}

/** L'ordre des études, du CI au master ; « Terminale S2 » se range avec « Terminale ». */
const ORDRE = [/^ci\b/, /^cp\b/, /^ce1/, /^ce2/, /^cm1/, /^cm2/, /^6e/, /^5e/, /^4e/, /^3e/, /^seconde/, /^premiere/, /^terminale/,
  /^(prepa|ecg|mpsi|pcsi)/, /^l1/, /^l2/, /^l3/, /^m1/, /^m2/]

function rang(classe: string): number {
  if (classe === A_CLASSER) return ORDRE.length + 1
  const i = ORDRE.findIndex((motif) => motif.test(normaliser(classe)))
  return i < 0 ? ORDRE.length : i
}

const alphabetique = (a: string, b: string) => a.localeCompare(b, 'fr', { sensitivity: 'base' })
const ordreClasses = (a: string, b: string) => rang(a) - rang(b) || alphabetique(a, b)

// --- Les filtres -----------------------------------------------------------------------

export const ETATS = { a_relire: 'À relire', publies: 'Publiés', sans_classe: 'Dans aucune classe' } as const
export type EtatFiltre = '' | keyof typeof ETATS

export interface Filtres {
  texte: string
  classe: string       // '' = toutes
  matiere: string      // '' = toutes
  etat: EtatFiltre     // '' = tous
}

export const FILTRES_VIDES: Filtres = { texte: '', classe: '', matiere: '', etat: '' }

function aLEtat(p: ParcoursCatalogue, etat: EtatFiltre): boolean {
  if (etat === 'a_relire') return etatPublication(p.versions).aRelire !== null
  if (etat === 'publies') return etatPublication(p.versions).publiee !== null
  if (etat === 'sans_classe') return p.groupes.length === 0
  return true
}

export function filtrer(liste: ParcoursCatalogue[], f: Filtres): ParcoursCatalogue[] {
  const mots = normaliser(f.texte).split(/\s+/).filter(Boolean)
  return liste.filter((p) => {
    const classe = classeDe(p)
    if (f.classe && classe !== f.classe) return false
    if (f.matiere && p.matiere !== f.matiere) return false
    if (!aLEtat(p, f.etat)) return false
    const botte = normaliser([p.titre, p.slug, p.matiere, p.theme ?? '', p.niveau ?? '', classe].join(' '))
    return mots.every((m) => botte.includes(m))     // chaque mot tapé doit se trouver quelque part
  })
}

/** Les boutons d'un filtre : les valeurs qui existent, dans l'ordre des études ou de l'alphabet. */
export function options(liste: ParcoursCatalogue[], champ: 'classe' | 'matiere'): string[] {
  if (champ === 'classe') return [...new Set(liste.map(classeDe))].sort(ordreClasses)
  return [...new Set(liste.map((p) => p.matiere))].sort(alphabetique)
}

/** Combien de parcours on verra en touchant ce bouton, les autres filtres restant en place. */
export function compter(liste: ParcoursCatalogue[], f: Filtres, champ: 'classe' | 'matiere' | 'etat', valeur: string): number {
  return filtrer(liste, { ...f, [champ]: valeur }).length
}

/** Classe → matière → parcours. */
export function grouperParClasse(liste: ParcoursCatalogue[]): [string, [string, ParcoursCatalogue[]][]][] {
  return options(liste, 'classe').map((classe) => {
    const deLaClasse = liste.filter((p) => classeDe(p) === classe)
    return [classe, options(deLaClasse, 'matiere').map((matiere) => [
      matiere, deLaClasse.filter((p) => p.matiere === matiere).sort((a, b) => alphabetique(a.titre, b.titre)),
    ])]
  })
}

// --- Les filtres dans l'adresse (?classe=3e&matiere=…) : ils survivent à un aller-retour et à un rechargement -----

export function ecrireFiltres(f: Filtres): URLSearchParams {
  const params = new URLSearchParams()
  for (const [cle, valeur] of Object.entries(f)) if (valeur) params.set(cle, valeur)
  return params
}

export function lireFiltres(params: URLSearchParams): Filtres {
  const etat = params.get('etat') ?? ''
  return {
    texte: params.get('texte') ?? '', classe: params.get('classe') ?? '', matiere: params.get('matiere') ?? '',
    etat: Object.hasOwn(ETATS, etat) ? (etat as EtatFiltre) : '',
  }
}

/** Depuis la relecture d'une version : revenir à la liste, avec les filtres notés en partant (`state` du lien). */
export function retourParcours(etat: unknown): string {
  const filtres = (etat as { filtres?: unknown } | null | undefined)?.filtres
  return `/admin/contenus${typeof filtres === 'string' && filtres.startsWith('?') ? filtres : ''}`
}
