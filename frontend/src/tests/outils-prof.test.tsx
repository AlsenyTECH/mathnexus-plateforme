import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { Exercice, ObjectifDonnees, TableauProfDonnees } from '../api/types'
import { VueBanque } from '../pages/Banque'
import { Felicitations, ObjectifSemaine, VueTableauProf } from '../pages/Tableaux'

afterEach(() => vi.restoreAllMocks())

const exercices: Exercice[] = [
  { id: 'x1', organisation: 1, notion: 'Nombres complexes', titre: 'Forme exponentielle', difficulte: 2, enonce: 'Écrire $1+i$…', corrige: '', auteur: 'Alseny Diallo', modifiable: true, modifie_le: '2026-12-06T10:00:00Z' },
  { id: 'x2', organisation: 1, notion: 'Suites', titre: 'Suite géométrique', difficulte: 1, enonce: 'Calculer…', corrige: 'u_n = 2^n', auteur: 'Autre Prof', modifiable: false, modifie_le: '2026-12-06T10:00:00Z' },
]

describe('lot 16 : outils du prof et motivation', () => {
  it('banque : rangée par notion, modification réservée à l’auteur, « Donner en devoir » pour chacun', () => {
    const donner = vi.fn()
    render(<VueBanque exercices={exercices} donner={donner} modifier={() => {}} supprimer={() => {}} />)
    expect(screen.getByRole('heading', { name: 'Nombres complexes' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Suites' })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /Modifier/ })).toHaveLength(1)
    fireEvent.click(screen.getAllByRole('button', { name: /Donner en devoir/ })[1])
    expect(donner).toHaveBeenCalledWith(exercices[1])
  })

  it('tableau prof : export des notes en Excel et en CSV', () => {
    const t: TableauProfDonnees = { indicateurs: [], a_corriger: [], resultats: [], questions: [], eleves_a_suivre: [] }
    render(<MemoryRouter><VueTableauProf groupe="g1" t={t} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: /Exporter les notes \(Excel\)/ }).getAttribute('href')).toBe('/api/groupes/g1/notes/xlsx/')
    expect(screen.getByRole('link', { name: /CSV/ }).getAttribute('href')).toBe('/api/groupes/g1/notes/csv/')
  })

  it('objectif de la semaine : l’élève le fixe, puis voit sa progression', async () => {
    const vide: ObjectifDonnees = { semaine: '2026-12-07', etapes: null, faites: 1, atteint: false }
    const put = vi.spyOn(api, 'put').mockResolvedValue({ ...vide, etapes: 3 })
    const change = vi.fn()
    const { rerender } = render(<ObjectifSemaine groupe="g1" objectif={vide} change={change} />)
    fireEvent.change(screen.getByLabelText(/Combien d’étapes/), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: /Me fixer cet objectif/ }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('groupes/g1/objectif/', { etapes: 3 }))
    expect(change).toHaveBeenCalled()
    rerender(<ObjectifSemaine groupe="g1" objectif={{ ...vide, etapes: 3 }} change={change} />)
    expect(screen.getByRole('progressbar', { name: /Objectif de la semaine/ }).getAttribute('aria-valuenow')).toBe('33')   // 1 sur 3
    expect(screen.getByText('1 / 3')).toBeTruthy()
  })

  it('félicitations affichées dans une région annoncée', () => {
    render(<Felicitations liste={[{ type: 'objectif', texte: 'Objectif de la semaine atteint : 3 étapes validées. Bravo !' }]} />)
    expect(screen.getByRole('status').textContent).toMatch(/Bravo/)
  })
})
