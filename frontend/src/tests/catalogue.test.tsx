import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { ResumeParcours } from '../api/types'
import { aReprendre, etatCarte, rangerParTheme } from '../catalogue'
import { Catalogue } from '../pages/Catalogue'

const base = (p: Partial<ResumeParcours>): ResumeParcours => ({
  slug: 'x', titre: 'X', matiere: 'Mathématiques', description: '', ouverture: 'tout', version: 1,
  avancement: { validees: 0, total: 10 }, theme: 'Analyse', niveau: 'Terminale',
  couverture: { symbole: 'f′(x)', couleur: '#12408f' }, nb_parties: 3, nb_etapes: 10, duree_min: 90,
  reprendre: { cle: 'e1', titre: 'Étape 1', partie: 'Partie 1' }, derniere_activite: null, ...p,
})

const liste = [
  base({ slug: 'suites', titre: 'Suites', avancement: { validees: 10, total: 10 }, reprendre: null }),
  base({ slug: 'fonctions', titre: 'Étude de fonction', avancement: { validees: 3, total: 10 }, derniere_activite: '2026-12-05T10:00:00Z' }),
  base({ slug: 'complexes', titre: 'Nombres complexes', theme: 'Nombres complexes et géométrie', avancement: { validees: 1, total: 10 }, derniere_activite: '2026-12-06T08:00:00Z', reprendre: { cle: 'forme-exp', titre: 'Forme exponentielle', partie: 'Partie 2' } }),
  base({ slug: 'ln', titre: 'Logarithme', reprendre: null }),
  base({ slug: 'meca', titre: 'Mécanique', matiere: 'Sciences physiques', theme: 'Mécanique' }),
]

describe('lot 13 : catalogue', () => {
  it('état et action de chaque carte', () => {
    expect(etatCarte(liste[0])).toMatchObject({ etat: 'Terminé', action: 'Revoir', pct: 100 })
    expect(etatCarte(liste[1])).toMatchObject({ etat: '30 % fait', action: 'Continuer', pct: 30 })
    expect(etatCarte(liste[3])).toMatchObject({ etat: 'Pas encore ouvert', ferme: true })
    expect(etatCarte(base({}))).toMatchObject({ etat: 'À commencer', action: 'Découvrir' })
  })

  it('range par thème dans la matière choisie, dans l’ordre d’apparition', () => {
    const themes = rangerParTheme(liste, 'Mathématiques')
    expect(themes.map((t) => t.nom)).toEqual(['Analyse', 'Nombres complexes et géométrie'])
    expect(themes[0].parcours.map((p) => p.slug)).toEqual(['suites', 'fonctions', 'ln'])
    expect(rangerParTheme([base({ theme: '' })], 'Mathématiques')[0].nom).toBe('Autres chapitres')
  })

  it('reprend le chapitre ouvert le plus récemment', () => {
    expect(aReprendre(liste)?.slug).toBe('complexes')
    expect(aReprendre([base({})])).toBeNull()
  })

  it('page « Mes cours » : matières, reprendre, cartes par thème', () => {
    render(<MemoryRouter><Catalogue groupe="g1" parcours={liste} /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: 'Mes cours' })).toBeTruthy()
    const reprendre = screen.getByRole('region', { name: /Reprendre/ })
    expect(within(reprendre).getByText('Nombres complexes')).toBeTruthy()
    expect(within(reprendre).getByRole('link', { name: 'Continuer' }).getAttribute('href')).toBe('/classe/g1/complexes/forme-exp')
    expect(screen.getByRole('heading', { level: 2, name: 'Analyse' })).toBeTruthy()
    expect(screen.queryByText('Mécanique')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Sciences physiques' }))
    expect(screen.getByRole('button', { name: 'Sciences physiques' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('heading', { level: 3, name: 'Mécanique' })).toBeTruthy()
    const carte = screen.getByRole('article', { name: 'Mécanique' })
    expect(within(carte).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0')
    expect(within(carte).getByRole('link', { name: /Découvrir/ }).getAttribute('href')).toBe('/classe/g1/meca')
  })

  it('lot 18 : la tuile montre le dessin du chapitre, jamais le symbole (ni du HTML)', () => {
    render(<MemoryRouter><Catalogue groupe="g1" parcours={[base({ couverture: { symbole: '<img src=x onerror=1>', couleur: '#12408f' } })]} /></MemoryRouter>)
    expect(document.querySelector('img[src="x"]')).toBeNull()
    expect(screen.queryByText('<img src=x onerror=1>')).toBeNull()
    expect(document.querySelector('.couverture svg.illustration')).toBeTruthy()
  })

  it('lot 18 : la matière demandée dans l’adresse est choisie', () => {
    render(<MemoryRouter initialEntries={['/classe/g1?matiere=Sciences%20physiques']}><Catalogue groupe="g1" parcours={liste} /></MemoryRouter>)
    expect(screen.getByRole('button', { name: 'Sciences physiques' }).getAttribute('aria-pressed')).toBe('true')
  })
})
