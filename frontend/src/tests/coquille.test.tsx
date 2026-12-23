/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as session from '../session'
import type { Session } from '../api/types'
import { Coquille } from '../composants/Coquille'
import { choisirIllustration, Illustration, NOMS_ILLUSTRATIONS } from '../illustrations'
import { espaceDe, espacesPour, lienActif, liensPour } from '../navigation'
import { matieresDe } from '../matieres'

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contraste(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (l1 + 0.05) / (l2 + 0.05)
}

afterEach(() => vi.restoreAllMocks())

const eleve = { est_admin: false, enseigne: false, classes_eleve: [{ id: 'g1', nom: 'Terminale S2' }] }
const alseny = { est_admin: true, enseigne: true, classes_eleve: [{ id: 'm1', nom: 'M1 MCS' }] }

describe('lot 18 : navigation', () => {
  it('l’espace se lit dans l’adresse ; la classe d’élève d’un admin est « Mes études »', () => {
    expect(espaceDe('/classe/g1/tableau', eleve)).toBe('eleve')
    expect(espaceDe('/classe/m1', alseny)).toBe('etudes')
    expect(espaceDe('/classe/g1/nombres-complexes', alseny)).toBe('eleve') // vue élève d'une classe où il enseigne
    expect(espaceDe('/classe/m1', alseny, true)).toBe('eleve')
    expect(espaceDe('/prof/g1', alseny)).toBe('prof')
    expect(espaceDe('/admin/classes', alseny)).toBe('admin')
    expect(espaceDe('/compte/securite', alseny)).toBe('compte')
  })

  it('le lien actif est le plus précis', () => {
    const liens = liensPour('eleve', '/classe/g1/nombres-complexes')
    expect(liens.map((l) => l.libelle)).toEqual(['Accueil', 'Cours', 'Réviser', 'Moi'])
    expect(lienActif(liens, '/classe/g1/nombres-complexes/forme')).toBe('/classe/g1')
    expect(lienActif(liens, '/classe/g1/tableau')).toBe('/classe/g1/tableau')
    // Lot 40 : le devoir et les progrès viennent de l'accueil ; toutes les pages du compte sont dans « Moi ».
    expect(lienActif(liens, '/classe/g1/devoirs/d1')).toBe('/classe/g1/tableau')
    expect(lienActif(liens, '/classe/g1/progres')).toBe('/classe/g1/tableau')
    expect(lienActif(liens, '/compte/affichage')).toBe('/compte/profil')
    expect(liensPour('etudes', '/classe/g1').map((l) => l.libelle)).toEqual(['Accueil', 'Cours', 'Réviser'])
    expect(lienActif(liensPour('prof', '/prof/banque'), '/prof/banque')).toBe('/prof/banque')
    expect(lienActif(liensPour('admin', '/admin/videos'), '/admin/videos')).toBe('/admin/videos')
  })

  it('un élève n’a pas de sélecteur d’espace ; l’admin a Administration, prof et Mes études', () => {
    expect(espacesPour(eleve)).toEqual([])
    expect(espacesPour(alseny).map((c) => c.libelle)).toEqual(['Administration', 'Mes classes', 'Mes études'])
  })
})

function avecSession(u: Partial<Session['utilisateur']> | null) {
  vi.spyOn(session, 'useSession').mockReturnValue({
    chargement: false, expiree: false,
    session: u ? { utilisateur: { id: 'u', prenom: 'Élève', nom: 'Essai', telephone: '', email: '', statut: 'actif', doit_changer_mot_de_passe: false, totp_active: false, totp_requis: false, ...eleve, ...u }, destination: { type: 'groupe', groupe: 'g1' } } as Session : null,
    rafraichir: vi.fn(), definir: vi.fn(), deconnecter: vi.fn(async () => {}),
  })
}

describe('lot 18 : coquille', () => {
  it('élève : barre latérale et onglets du téléphone, lien courant marqué', () => {
    avecSession({})
    render(<MemoryRouter initialEntries={['/classe/g1/carnet']}><Coquille><p>contenu</p></Coquille></MemoryRouter>)
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' })
    expect(within(nav).getByRole('link', { name: /Réviser/ }).getAttribute('aria-current')).toBe('page')
    const bas = screen.getByRole('navigation', { name: 'Navigation rapide' })
    expect(within(bas).getByRole('link', { name: /Accueil/ }).getAttribute('href')).toBe('/classe/g1/tableau')
    expect(screen.queryByRole('navigation', { name: "Changer d'espace" })).toBeNull()
    // Lot 40 : le menu le plus simple possible : « Moi » à la place de « Plus », pas de bouton « Affichage ».
    expect(within(bas).getByRole('link', { name: 'Moi' }).getAttribute('href')).toBe('/compte/profil')
    expect(screen.queryByRole('button', { name: 'Plus' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Affichage/ })).toBeNull()
  })

  it('lot 40 : sur les pages « Moi », l’élève garde le menu de sa classe', () => {
    avecSession({})
    render(<MemoryRouter initialEntries={['/compte/affichage']}><Coquille><p>contenu</p></Coquille></MemoryRouter>)
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' })
    expect(within(nav).getByRole('link', { name: 'Cours' }).getAttribute('href')).toBe('/classe/g1')
    expect(within(nav).getByRole('link', { name: 'Moi' }).getAttribute('aria-current')).toBe('page')
  })

  it('le bouton « Plus » ouvre le menu, Échap le referme', () => {
    avecSession(alseny)   // un compte à plusieurs espaces garde le menu complet
    render(<MemoryRouter initialEntries={['/classe/m1']}><Coquille><p>contenu</p></Coquille></MemoryRouter>)
    const plus = screen.getByRole('button', { name: 'Plus' })
    fireEvent.click(plus)
    expect(document.getElementById('lateral')?.className).toContain('ouvert')
    expect(plus.getAttribute('aria-expanded')).toBe('true')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(document.getElementById('lateral')?.className).not.toContain('ouvert')
  })

  it('admin : sélecteur d’espace avec « Mes études »', () => {
    avecSession({ ...alseny, prenom: 'Alseny' })
    render(<MemoryRouter initialEntries={['/classe/m1/tableau']}><Coquille><p>contenu</p></Coquille></MemoryRouter>)
    const espaces = screen.getByRole('navigation', { name: "Changer d'espace" })
    expect(within(espaces).getByRole('link', { name: /Mes études/ }).getAttribute('aria-current')).toBe('true')
    expect(screen.getAllByText('Mes études').length).toBeGreaterThan(0)
  })

  it('sans session : page publique, sans menu', () => {
    avecSession(null)
    render(<MemoryRouter initialEntries={['/connexion']}><Coquille><p>formulaire</p></Coquille></MemoryRouter>)
    expect(screen.getByText('formulaire')).toBeTruthy()
    expect(screen.queryByRole('navigation')).toBeNull()
  })
})

describe('lot 18 : illustrations des chapitres', () => {
  it('chaque parcours préchargé a son dessin', () => {
    const attendu: Record<string, string> = {
      'nombres-complexes': 'complexes', 'etude-de-fonction': 'fonction', 'prepa-limites-suites': 'suites',
      'prepa-suites-fonctions': 'suites-fonctions', 'prepa-algebre-lineaire': 'algebre', 'physique-p1-cinematique': 'cinematique',
      'physique-p2-dynamique': 'dynamique', 'complexite-algorithmes': 'complexite', 'mcs-fondements-niveau-0': 'logique',
      'mcs-fondements-niveau-1': 'modulaire', 'mcs-fondements-niveau-2': 'polynomes', 'mcs-fondements-niveau-3': 'corps-finis',
      'mcs-fondements-niveau-4': 'elliptique', 'reseaux-securite-s2': 'reseau',
    }
    for (const [slug, nom] of Object.entries(attendu)) expect(choisirIllustration({ slug }), slug).toBe(nom)
  })

  it('un nouveau parcours : mots-clés du titre, puis matière', () => {
    expect(choisirIllustration({ slug: 'p-1', titre: 'Le logarithme népérien' })).toBe('exp-ln')
    expect(choisirIllustration({ slug: 'p-2', titre: 'Probabilités conditionnelles' })).toBe('probabilites')
    expect(choisirIllustration({ slug: 'p-3', titre: 'Optique', matiere: 'Sciences physiques' })).toBe('onde')
    expect(choisirIllustration({ slug: 'p-4', titre: 'Chapitre 9' })).toBe('geometrie')
  })

  it('chaque dessin se trace, sans valeur invalide, et reste caché aux lecteurs d’écran', () => {
    for (const nom of NOMS_ILLUSTRATIONS) {
      const { container, unmount } = render(<Illustration nom={nom} couleur="#1c3bb0" />)
      const svg = container.querySelector('svg')!
      expect(svg.getAttribute('aria-hidden')).toBe('true')
      expect(container.innerHTML, nom).not.toMatch(/NaN|undefined|Infinity/)
      unmount()
    }
  })

  it('matières : progression additionnée sur les chapitres', () => {
    const p = (matiere: string, validees: number, total: number) => ({ matiere, avancement: { validees, total } }) as never
    const m = matieresDe([p('Mathématiques', 3, 10), p('Mathématiques', 1, 10), p('Sciences physiques', 0, 5)])
    expect(m.map((x) => [x.nom, x.chapitres, x.pct])).toEqual([['Mathématiques', 2, 20], ['Sciences physiques', 1, 0]])
    expect(m[1].illustration).toBe('onde')
  })
})

describe('lot 18 : contrastes de la barre latérale', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/style/coquille.css'), 'utf8')
  const valeur = (nom: string) => new RegExp(`--${nom}:(#[0-9a-fA-F]{6})`).exec(css)![1]
  it('texte et texte discret lisibles sur les deux teintes du fond', () => {
    for (const fond of ['lateral-fond', 'lateral-fond-2']) {
      expect(contraste(valeur('lateral-texte'), valeur(fond))).toBeGreaterThanOrEqual(7)
      expect(contraste(valeur('lateral-discret'), valeur(fond))).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('lot 22 : formules écrites par les profs', () => {
  it('$…$ devient une formule KaTeX, sans jamais insérer de HTML', async () => {
    const { TexteMath } = await import('../lecteur/TexteMath')
    const { container } = render(<TexteMath texte={'Calculer $z^2$ <img src=x onerror=1>'} />)
    expect(container.querySelector('.katex')).toBeTruthy()
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toContain('<img src=x onerror=1>')
  })
})

describe('barre latérale sur ordinateur (22/12)', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/style/coquille.css'), 'utf8')

  it('défile en hauteur seulement : le cercle décoratif, plus large que la barre, est coupé', () => {
    const regle = css.match(/\n\.lateral\{[^}]*\}/)?.[0] ?? ''
    expect(regle).toContain('overflow:hidden auto')
    expect(regle).not.toContain('overflow-y:auto')
  })

  it('se resserre sur un écran peu haut, pour que les liens du bas restent visibles', () => {
    expect(css).toMatch(/@media \(min-width: 1101px\) and \(max-height: 820px\)/)
  })
})
