/** Aide à la correction par IA : invisible tant qu'elle est éteinte ; l'IA propose, le prof décide. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import { AccordIA, PropositionCorrection, VueProposition } from '../pages/AideIA'

afterEach(() => vi.restoreAllMocks())
const BAREME = [{ intitule: 'Condition écrite', points: 1 }, { intitule: 'Domaine donné', points: 2 }]
const PROPOSITION = { points: [1, 1.5], commentaire: 'Bon début.', erreurs: ['Ligne 2 : borne fermée à tort'], illisible: false }

describe('aide à la correction', () => {
  it('éteinte : le prof ne voit rien', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ active: false, possible: false, raison: 'x', reste_aujourd_hui: 0, derniere: null })
    const { container } = render(<PropositionCorrection devoir="d" eleve="e" bareme={BAREME} />)
    await waitFor(() => expect(get).toHaveBeenCalled())
    expect(container.textContent).toBe('')
  })
  it('allumée sans accord : la raison, pas de bouton', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ active: true, possible: false, raison: 'Pas d’accord enregistré pour cet élève.', reste_aujourd_hui: 40, derniere: null })
    render(<PropositionCorrection devoir="d" eleve="e" bareme={BAREME} />)
    expect(await screen.findByText('Pas d’accord enregistré pour cet élève.')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
  it('la proposition s’affiche ligne par ligne et dit qu’elle n’enregistre rien', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ active: true, possible: true, raison: null, reste_aujourd_hui: 40, derniere: null })
    const post = vi.spyOn(api, 'post').mockResolvedValue({ proposition: PROPOSITION })
    render(<PropositionCorrection devoir="d" eleve="e" bareme={BAREME} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Demander une proposition' }))
    expect(await screen.findByText('1,5 / 2')).toBeTruthy()
    expect(post).toHaveBeenCalledWith('devoirs/d/eleves/e/ia/proposer/')
    expect(screen.getByText(/rien n’est enregistré/)).toBeTruthy()
  })
  it('copie illisible : c’est dit', () => {
    render(<VueProposition p={{ ...PROPOSITION, illisible: true }} bareme={BAREME} />)
    expect(screen.getByText(/illisible pour l’IA/)).toBeTruthy()
  })
  it('l’admin note l’accord ; pour un mineur, c’est celui des parents', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ accord: false, active: false })
    const post = vi.spyOn(api, 'post').mockResolvedValue({ accord: true })
    render(<AccordIA eleve="e1" mineur />)
    expect(await screen.findByText(/accord écrit des parents/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Noter l’accord' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('admin/eleves/e1/accord-ia/'))
  })
})
