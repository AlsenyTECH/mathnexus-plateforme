/** Lot 27 : maîtrise par savoir-faire, couverture d'une version. */
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CarteDiagnostic, ListeMaitrise, TableauCouverture, TableauMaitriseClasse } from '../pages/Maitrise'

afterEach(() => vi.restoreAllMocks())

describe('maîtrise', () => {
  it('l’élève voit chaque savoir-faire avec son état en toutes lettres', () => {
    render(<ListeMaitrise savoirs={[
      { cle: 'a', titre: 'Domaine d’une rationnelle', etat: 'acquis', reponses: 4, justes: 4, exercices: 3 },
      { cle: 'b', titre: 'Domaine avec une racine', etat: 'fragile', reponses: 3, justes: 1, exercices: 2 },
      { cle: 'c', titre: 'Médiatrice', etat: 'pas_commence', reponses: 0, justes: 0, exercices: 1 },
    ]} />)
    expect(screen.getByText(/1 savoir-faire acquis sur 3/)).toBeTruthy()
    expect(screen.getByText('À retravailler')).toBeTruthy()   // l'état ne repose pas sur la couleur seule
    expect(screen.getByText('1 sur 3')).toBeTruthy()
  })
  it('rien à afficher pour un parcours sans savoir-faire', () => {
    const { container } = render(<ListeMaitrise savoirs={[]} />)
    expect(container.firstChild).toBeNull()
  })
  it('le prof voit d’abord les savoir-faire les moins réussis', () => {
    render(<TableauMaitriseClasse eleves={2} lignes={[
      { cle: 'a', titre: 'Bien su', pas_commence: 0, en_cours: 0, fragile: 0, acquis: 2, reponses: 8, reussite: 90 },
      { cle: 'b', titre: 'Mal su', pas_commence: 0, en_cours: 1, fragile: 1, acquis: 0, reponses: 6, reussite: 33 },
    ]} />)
    const lignes = screen.getAllByRole('rowheader').map((e) => e.textContent)
    expect(lignes).toEqual(['Mal su', 'Bien su'])
  })
  it('l’admin voit les savoir-faire sans exercice', () => {
    render(<TableauCouverture c={{
      parties: [{ cle: 'p', titre: 'Domaine', etapes: 4, exercices: 3, type_examen: 1, figures: 1, evaluations: 1, videos: 0, rattrapages: 1 }],
      savoir_faire: [{ cle: 'a', titre: 'Domaine d’une rationnelle', exercices: 3 }, { cle: 'b', titre: 'Fonctions par morceaux', exercices: 0 }],
    }} />)
    expect(screen.getByText('Sans exercice : Fonctions par morceaux.')).toBeTruthy()
  })
})

describe('lot 28 : rattrapage et diagnostic', () => {
  it('après le test d’entrée : les points à reprendre et où les travailler', () => {
    render(<MemoryRouter><CarteDiagnostic groupe="g1" slug="etude" d={{ fait: true, a_reprendre: [
      { cle: 'trinome', titre: 'Étudier le signe d’un trinôme', etapes: [{ cle: 'rappel-trinome', titre: 'Rappel : le trinôme' }] }] }} /></MemoryRouter>)
    expect(screen.getByText('Étudier le signe d’un trinôme')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Rappel : le trinôme' }).getAttribute('href')).toBe('/classe/g1/etude/rappel-trinome')
  })
  it('test réussi : une phrase ; pas de test : rien', () => {
    const { container, rerender } = render(<MemoryRouter><CarteDiagnostic groupe="g" slug="s" d={{ fait: true, a_reprendre: [] }} /></MemoryRouter>)
    expect(screen.getByText(/Tout est en place/)).toBeTruthy()
    rerender(<MemoryRouter><CarteDiagnostic groupe="g" slug="s" d={{ fait: false, a_reprendre: [] }} /></MemoryRouter>)
    expect(container.querySelector('section')).toBeNull()
  })
})
