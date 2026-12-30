/** Lot 44 : retrouver un parcours par classe, matière et état ; « Mes classes » à la place d'« Espace prof ». */
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { ParcoursCatalogue, ResumeVersion } from '../api/types'
import { espacesPour, liensPour } from '../navigation'
import { VueContenus } from '../pages/Admin'
import {
  A_CLASSER, classeDe, compter, ecrireFiltres, filtrer, FILTRES_VIDES, grouperParClasse, lireFiltres, options, retourParcours,
} from '../rechercheParcours'

const v = (x: Partial<ResumeVersion> = {}): ResumeVersion => ({ id: 'v', parcours: 'x', parcours_titre: 'X', numero: 1, statut: 'publiee',
  importee_le: '2026-12-01T00:00:00Z', publiee_le: null, nombre_etapes: 3, ...x })
const parcours = (slug: string, titre: string, matiere: string, niveau: string, x: Partial<ParcoursCatalogue> = {}): ParcoursCatalogue =>
  ({ slug, titre, matiere, niveau, cycle: 'lycee', groupes: ['g1'], versions: [v({ id: slug })], ...x })

const CATALOGUE = [
  parcours('mcs', 'Fondements', 'Mathématiques', 'M1'),
  parcours('ef', 'Étude de fonction', 'Mathématiques', 'Terminale'),
  parcours('p1', 'Cinématique', 'Sciences physiques', 'Terminale', { groupes: [] }),
  parcours('fr', 'Fractions', 'Mathématiques', 'Sixième'),
  parcours('py', 'Pythagore', 'Mathématiques', '3ème', { versions: [v({ id: 'b', statut: 'brouillon' })], groupes: [] }),
  parcours('al', 'Algèbre linéaire', 'Mathématiques', 'ECG1'),
  parcours('xx', 'Sans niveau', 'Informatique', ''),
]
const slugs = (l: ParcoursCatalogue[]) => l.map((p) => p.slug)

describe('lot 44 : classe d’un parcours', () => {
  it('une même classe écrite de plusieurs façons ne fait qu’un bouton', () => {
    expect(['6e', '6ème', 'Sixième', ' 6 eme '].map((niveau) => classeDe({ niveau }))).toEqual(['6e', '6e', '6e', '6e'])
    expect(['Seconde', '2nde', 'Première', '1ère', 'terminale'].map((niveau) => classeDe({ niveau })))
      .toEqual(['Seconde', 'Seconde', 'Première', 'Première', 'Terminale'])
    expect(classeDe({ niveau: 'Terminale S2' })).toBe('Terminale S2')
    expect([classeDe({ niveau: ' ' }), classeDe({})]).toEqual([A_CLASSER, A_CLASSER])
  })

  it('les classes vont de la 6e au master, « À classer » en dernier', () => {
    expect(options(CATALOGUE, 'classe')).toEqual(['6e', '3e', 'Terminale', 'ECG1', 'M1', A_CLASSER])
    const l = ['L1', 'CM2', 'Première', '4e', 'Seconde', 'Autre chose', 'Terminale S2', 'Terminale', 'M2', 'L3', '5e'].map((n, i) => parcours(`${i}`, n, 'M', n))
    expect(options(l, 'classe')).toEqual(['CM2', '5e', '4e', 'Seconde', 'Première', 'Terminale', 'Terminale S2', 'L1', 'L3', 'M2', 'Autre chose'])
  })
})

describe('lot 44 : filtres', () => {
  it('classe, matière et état se combinent', () => {
    expect(slugs(filtrer(CATALOGUE, { ...FILTRES_VIDES, classe: 'Terminale' }))).toEqual(['ef', 'p1'])
    expect(slugs(filtrer(CATALOGUE, { ...FILTRES_VIDES, classe: 'Terminale', matiere: 'Mathématiques' }))).toEqual(['ef'])
    expect(slugs(filtrer(CATALOGUE, { ...FILTRES_VIDES, etat: 'a_relire' }))).toEqual(['py'])
    expect(slugs(filtrer(CATALOGUE, { ...FILTRES_VIDES, etat: 'sans_classe' }))).toEqual(['p1', 'py'])
    expect(filtrer(CATALOGUE, { ...FILTRES_VIDES, etat: 'publies' })).toHaveLength(6)
    expect(slugs(filtrer(CATALOGUE, { ...FILTRES_VIDES, texte: '6e' }))).toEqual(['fr'])   // écrit « Sixième » dans le paquet
  })

  it('le nombre d’un bouton = ce qu’on verra en le touchant, les autres filtres gardés', () => {
    const f = { ...FILTRES_VIDES, classe: 'Terminale' }
    expect(compter(CATALOGUE, f, 'matiere', 'Mathématiques')).toBe(1)
    expect(compter(CATALOGUE, f, 'classe', 'M1')).toBe(1)
    expect(compter(CATALOGUE, f, 'classe', '')).toBe(7)
    expect(compter(CATALOGUE, f, 'matiere', 'Informatique')).toBe(0)
  })

  it('rangés par classe puis par matière', () => {
    const g = grouperParClasse(CATALOGUE)
    expect(g.map(([c]) => c)).toEqual(['6e', '3e', 'Terminale', 'ECG1', 'M1', A_CLASSER])
    expect(g[2][1].map(([m, l]) => [m, slugs(l)])).toEqual([['Mathématiques', ['ef']], ['Sciences physiques', ['p1']]])
  })

  it('les filtres s’écrivent dans l’adresse et s’y relisent ; un état inconnu est ignoré', () => {
    const f = { texte: 'étude', classe: 'Terminale', matiere: 'Mathématiques', etat: 'publies' as const }
    expect(lireFiltres(ecrireFiltres(f))).toEqual(f)
    expect(ecrireFiltres(FILTRES_VIDES).toString()).toBe('')
    expect(lireFiltres(new URLSearchParams('etat=nimporte'))).toEqual(FILTRES_VIDES)
  })

  it('le retour vers la liste ne sort jamais de la page Parcours', () => {
    expect(retourParcours({ filtres: '?classe=3e' })).toBe('/admin/contenus?classe=3e')
    for (const etat of [null, undefined, {}, { filtres: 3 }, { filtres: '//ailleurs.example' }]) expect(retourParcours(etat)).toBe('/admin/contenus')
  })
})

function Adresse() {
  return <output data-testid="adresse">{useLocation().search}</output>
}
const page = (adresse = '/admin/contenus') => render(
  <MemoryRouter initialEntries={[adresse]}><VueContenus catalogue={CATALOGUE} recharger={vi.fn()} /><Adresse /></MemoryRouter>)

describe('lot 44 : page Parcours', () => {
  it('un toucher filtre, l’adresse suit, un filtre sans résultat est désactivé', () => {
    page()
    const classes = screen.getByRole('group', { name: 'Classe' })
    fireEvent.click(within(classes).getByRole('button', { name: /^Terminale/ }))
    expect(within(classes).getByRole('button', { name: /^Terminale/ }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('2 parcours sur 7')).toBeTruthy()
    expect(screen.queryByText('Fractions')).toBeNull()
    expect(screen.getByTestId('adresse').textContent).toBe('?classe=Terminale')
    const matieres = screen.getByRole('group', { name: 'Matière' })
    expect((within(matieres).getByRole('button', { name: /^Informatique/ }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Tout effacer' }))
    expect(screen.getByText('Fractions')).toBeTruthy()
    expect(screen.getByTestId('adresse').textContent).toBe('')
  })

  it('l’adresse rouvre la liste filtrée', () => {
    page('/admin/contenus?classe=3e')
    expect(screen.getByText('Pythagore')).toBeTruthy()
    expect(screen.queryByText('Fractions')).toBeNull()
  })

  it('la liste vient avant les explications, repliées', () => {
    page()
    const aide = screen.getByText('Comment un parcours arrive chez les élèves').closest('details')!
    expect(aide.open).toBe(false)
    const liste = screen.getByRole('heading', { name: /Mes parcours/ })
    expect(liste.compareDocumentPosition(aide) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('lot 44 : Alseny est seul admin', () => {
  const alseny = { est_admin: true, enseigne: true, classes_eleve: [{ id: 'm1', nom: 'M1 MCS' }] }
  it('« Mes classes » remplace « Espace prof » ; « Profs » n’est plus au menu', () => {
    expect(espacesPour(alseny).map((c) => c.libelle)).toEqual(['Administration', 'Mes classes', 'Mes études'])
    expect(liensPour('admin', '/admin').map((l) => l.libelle)).toEqual(['Accueil', 'Classes', 'Élèves', 'Parcours', 'Suivi', 'Vidéos'])
    expect(liensPour('prof', '/prof').map((l) => l.libelle)).toEqual(['Accueil', 'Questions', 'Suivi', 'Bibliothèque', "Banque d'exercices"])
  })
})
