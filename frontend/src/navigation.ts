/**
 * Navigation de la coquille (lot 18), sans affichage : quel espace est ouvert (élève, prof, admin, Mes études)
 * et quels liens montrer. Testée à part (navigation.test.ts). Les droits restent vérifiés par le serveur : un lien
 * absent ne protège rien, il évite seulement de proposer une page qui répondrait 404.
 */
import { matchPath } from 'react-router-dom'
import type { Session, Utilisateur } from './api/types'

export type Espace = 'eleve' | 'etudes' | 'prof' | 'admin' | 'compte'
export type Icone = 'accueil' | 'cours' | 'carnet' | 'moi' | 'classes' | 'banque' | 'comptes' | 'parcours' | 'videos' | 'securite' | 'profil' | 'aujourdhui' | 'bibliotheque' | 'suivi' | 'question'

export interface Lien {
  vers: string
  libelle: string
  icone: Icone
  /** Le lien est actif seulement sur son adresse exacte (et non sur les sous-pages). */
  exact?: boolean
}

export interface ChoixEspace {
  espace: Espace
  libelle: string
  vers: string
}

/** La classe d'élève de l'adresse (/classe/<id>/…), s'il y en a une. */
export function classeDeLAdresse(chemin: string): string | null {
  return matchPath('/classe/:groupe/*', chemin)?.params.groupe ?? matchPath('/classe/:groupe', chemin)?.params.groupe ?? null
}

/** « Mes études » : une classe où un compte qui enseigne ou administre est lui-même élève (le master d'Alseny). */
export function estEspaceEtudes(u: Pick<Utilisateur, 'est_admin' | 'enseigne' | 'classes_eleve'>, groupe: string): boolean {
  return (u.est_admin || u.enseigne) && u.classes_eleve.some((c) => c.id === groupe)
}

export function espaceDe(chemin: string, u: Pick<Utilisateur, 'est_admin' | 'enseigne' | 'classes_eleve'>, vueEleve = false): Espace {
  const g = classeDeLAdresse(chemin)
  if (g) return !vueEleve && estEspaceEtudes(u, g) ? 'etudes' : 'eleve'
  if (chemin.startsWith('/prof')) return 'prof'
  if (chemin.startsWith('/admin')) return 'admin'
  return 'compte'
}

/**
 * La classe où travaille un élève quand l'adresse ne la dit pas (pages « Moi ») : celle de sa session, sinon sa
 * première classe. Lot 40 : le menu de l'élève reste donc le même partout.
 */
export function classeCourante(s: Session): string | null {
  if (s.destination.type === 'groupe') return s.destination.groupe
  return s.utilisateur.classes_eleve[0]?.id ?? null
}

/** `classe` : la classe à prendre quand l'adresse n'en contient pas. */
export function liensPour(espace: Espace, chemin: string, classe: string | null = null): Lien[] {
  const g = classeDeLAdresse(chemin) ?? classe
  if ((espace === 'eleve' || espace === 'etudes') && g) {
    // Lot 40 : quatre mots simples, les mêmes sur téléphone et sur ordinateur. « Moi » remplace « Plus » pour l'élève.
    const liens: Lien[] = [
      { vers: `/classe/${g}/tableau`, libelle: 'Accueil', icone: 'accueil' },
      { vers: `/classe/${g}`, libelle: 'Cours', icone: 'cours' },
      { vers: `/classe/${g}/carnet`, libelle: 'Réviser', icone: 'carnet' },
    ]
    return espace === 'eleve' ? [...liens, { vers: '/compte/profil', libelle: 'Moi', icone: 'moi' }] : liens
  }
  if (espace === 'prof') {
    return [
      { vers: '/prof', libelle: 'Accueil', icone: 'accueil' },
      { vers: '/prof/questions', libelle: 'Questions', icone: 'question' },  // lot 50
      { vers: '/prof/suivi', libelle: 'Suivi', icone: 'suivi' },  // lot 47
      { vers: '/prof/bibliotheque', libelle: 'Bibliothèque', icone: 'bibliotheque' },
      { vers: '/prof/banque', libelle: "Banque d'exercices", icone: 'banque' },
    ]
  }
  if (espace === 'admin') {
    return [
      { vers: '/admin', libelle: 'Accueil', icone: 'accueil' },
      { vers: '/admin/classes', libelle: 'Classes', icone: 'classes' },
      { vers: '/admin/eleves', libelle: 'Élèves', icone: 'comptes' },  // lot 25
      // Lot 44 : « Profs » n'est plus au menu (Alseny est seul admin). La page /admin/profs et ses routes restent.
      { vers: '/admin/contenus', libelle: 'Parcours', icone: 'parcours' },
      { vers: '/admin/suivi', libelle: 'Suivi', icone: 'suivi' },  // lot 47 : la même page que /prof/suivi
      { vers: '/admin/videos', libelle: 'Vidéos', icone: 'videos' },
    ]
  }
  return []
}

/** Les espaces entre lesquels le compte peut passer (sélecteur en haut de la barre latérale). */
export function espacesPour(u: Pick<Utilisateur, 'est_admin' | 'enseigne' | 'classes_eleve'>): ChoixEspace[] {
  const choix: ChoixEspace[] = []
  if (u.est_admin) choix.push({ espace: 'admin', libelle: 'Administration', vers: '/admin' })
  if (u.est_admin || u.enseigne) choix.push({ espace: 'prof', libelle: 'Mes classes', vers: '/prof' })
  if (u.est_admin || u.enseigne) {
    const plusieurs = u.classes_eleve.length > 1
    for (const c of u.classes_eleve) choix.push({ espace: 'etudes', libelle: plusieurs ? `Mes études · ${c.nom}` : 'Mes études', vers: `/classe/${c.id}/tableau` })
  }
  return choix
}

/** Le lien actif : le plus long qui correspond à l'adresse (« /prof/banque » plutôt que « /prof »). */
export function lienActif(liens: Lien[], chemin: string): string | null {
  if (chemin.startsWith('/compte/')) return liens.find((l) => l.vers === '/compte/profil')?.vers ?? null
  if (/^\/classe\/[^/]+\/(progres|devoirs|questions)(\/|$)/.test(chemin)) return liens.find((l) => l.icone === 'accueil')?.vers ?? null
  const candidats = liens.filter((l) => (l.exact ? chemin === l.vers : chemin === l.vers || chemin.startsWith(`${l.vers}/`)))
  candidats.sort((a, b) => b.vers.length - a.vers.length)
  return candidats[0]?.vers ?? null
}

export const NOMS_ESPACES: Record<Espace, string> = {
  eleve: 'Espace élève',
  etudes: 'Mes études',
  prof: 'Mes classes',
  admin: 'Administration',
  compte: 'Mon compte',
}
