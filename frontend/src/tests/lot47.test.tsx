/** Lot 47 : suivi de tous les élèves et journal d'un élève. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { JournalEleveDonnees, LigneSuiviEleve, SuiviElevesDonnees } from '../api/types'
import { lienActif, liensPour } from '../navigation'
import { PageSuiviEleves, parJour, ResumeSuivi, resumeFait, VueJournal } from '../pages/SuiviEleves'

vi.mock('../composants/Coquille', () => ({ Coquille: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
afterEach(() => vi.restoreAllMocks())

const E: LigneSuiviEleve = { id: 'e1', prenom: 'Élève', nom: 'Un', groupe: 'g1', classes: ['Terminale S2'], derniere_activite: null, etat: 'jamais',
  parcours: [{ slug: 'a', titre: 'Suites', validees: 2, total: 5 }, { slug: 'b', titre: 'Limites', validees: 0, total: 4 }],
  fait: { lecons: 2, tests: 1, exercices: 0, devoirs: 0 }, moyenne: 12.5, tendance: 'baisse' }
const D: SuiviElevesDonnees = { maintenant: '2026-12-30T00:00:00Z', jours: 7, eleves: [E, { ...E, id: 'e2', nom: 'Deux', etat: 'aujourdhui' }],
  chiffres: { eleves: 2, aujourdhui: 1, semaine: 1, a_relancer: 1 },
  choix: { classes: [{ id: 'g1', nom: 'Terminale S2' }], parcours: [{ slug: 'a', titre: 'Suites' }] } }

describe('lot 47', () => {
  it('résume le travail sans les zéros', () => {
    expect(resumeFait(E.fait)).toBe('2 leçons, 1 test')
    expect(resumeFait({ lecons: 0, tests: 0, exercices: 0, devoirs: 2 })).toBe('2 devoirs rendus')
    expect(resumeFait({ lecons: 0, tests: 0, exercices: 0, devoirs: 0 })).toBe('rien')
  })

  it('range le journal par jour', () => {
    const ev = (quand: string) => ({ quand, genre: 'lecon', texte: 't', parcours: '' })
    expect(parJour([ev('2026-12-30T12:00:00Z'), ev('2026-12-30T11:00:00Z'), ev('2026-12-28T12:00:00Z')]).map(([, l]) => l.length)).toEqual([2, 1])
  })

  it('le menu mène au suivi dans les deux espaces', () => {
    expect(lienActif(liensPour('prof', '/prof/suivi/e1'), '/prof/suivi/e1')).toBe('/prof/suivi')
    expect(lienActif(liensPour('admin', '/admin/suivi'), '/admin/suivi')).toBe('/admin/suivi')
  })

  it('un filtre relit la liste tout de suite et passe dans les liens', async () => {
    const lire = vi.spyOn(api, 'get').mockResolvedValue(D)
    render(<MemoryRouter initialEntries={['/admin/suivi']}><Routes><Route path="/admin/suivi" element={<PageSuiviEleves />} /></Routes></MemoryRouter>)
    fireEvent.change(await screen.findByLabelText('Classe'), { target: { value: 'g1' } })
    await waitFor(() => expect(lire).toHaveBeenCalledWith('suivi-eleves/?groupe=g1'))
    expect(screen.getByRole('link', { name: 'Élève Un' }).getAttribute('href')).toBe('/admin/suivi/e1?groupe=g1')
    expect(screen.getAllByText(/en baisse/)).toHaveLength(2)
    expect(screen.getAllByText('1 parcours sans leçon terminée')).toHaveLength(2)
  })

  it('le journal montre chaque action avec son parcours', () => {
    const j: JournalEleveDonnees = { ...E, jours: 30, courbe: [], choix: { parcours: [] },
      evenements: [{ quand: '2026-12-30T12:00:00Z', genre: 'test', texte: 'A fini le test « Suites » : 12/20', parcours: 'Suites' }] }
    render(<MemoryRouter><VueJournal e={j} /></MemoryRouter>)
    expect(screen.getByText(/A fini le test « Suites » : 12\/20/)).toBeTruthy()
  })

  it('l’accueil nomme les élèves actifs et ceux à relancer', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(D)
    render(<MemoryRouter><ResumeSuivi base="/admin/suivi" /></MemoryRouter>)
    expect((await screen.findByText(/À relancer/)).textContent).toContain('Élève Un')
    expect(screen.getByText(/^Aujourd’hui/).textContent).toContain('Élève Deux')
  })
})
