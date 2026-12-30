/** Lot 46 : supprimer un parcours, le détacher d'une classe. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ErreurApi } from '../api/client'
import type { BilanSuppression, ParcoursCatalogue } from '../api/types'
import { VueContenus } from '../pages/Admin'
import { ParcoursDeLaClasse, resumePerte } from '../pages/GestionParcours'

afterEach(() => vi.restoreAllMocks())

const P1: ParcoursCatalogue = { slug: 'p1', titre: 'Physique P1', matiere: 'Sciences physiques', cycle: 'lycee', groupes: ['g1'],
  versions: [{ id: 'v', parcours: 'p1', parcours_titre: 'Physique P1', numero: 1, statut: 'publiee', importee_le: '2026-12-01T00:00:00Z', publiee_le: null, nombre_etapes: 3 }] }
const AUTRE: ParcoursCatalogue = { ...P1, slug: 'p2', titre: 'Physique P2', groupes: [] }
const RIEN = { eleves: 0, etapes: 0, tests: 0, exercices: 0, devoirs: 0, copies: 0, pdf: 0 }
const bilan = (x: Partial<BilanSuppression> = {}): BilanSuppression =>
  ({ slug: 'p1', titre: 'Physique P1', classes: ['Terminale S2'], perdu: RIEN, titre_exige: false, ...x })

function ouvrir(b: BilanSuppression) {
  vi.spyOn(api, 'get').mockResolvedValue(b)
  const recharger = vi.fn()
  render(<MemoryRouter><VueContenus catalogue={[P1]} recharger={recharger} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: /^Supprimer ?: ?Physique P1/ }))
  return recharger
}

describe('lot 46 : supprimer', () => {
  it('un parcours jamais utilisé : une confirmation suffit, la liste se recharge', async () => {
    const supprimer = vi.spyOn(api, 'delete').mockResolvedValue(undefined)
    const recharger = ouvrir(bilan())
    expect(await screen.findByText(/Aucun élève n’a travaillé dessus/)).toBeTruthy()
    expect(screen.getByText(/Terminale S2/)).toBeTruthy()
    expect(supprimer).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer définitivement' }))
    await waitFor(() => expect(recharger).toHaveBeenCalled())
    expect(supprimer).toHaveBeenCalledWith('admin/contenus/parcours/p1/', { confirmation: '' })
  })

  it('avec du travail : ce qui sera perdu, et le titre à retaper', async () => {
    const supprimer = vi.spyOn(api, 'delete').mockResolvedValue(undefined)
    ouvrir(bilan({ titre_exige: true, perdu: { ...RIEN, eleves: 2, tests: 1, copies: 3 } }))
    expect(await screen.findByText(/le travail de 2 élèves : 1 test, 3 copies rendues/)).toBeTruthy()
    const bouton = screen.getByRole('button', { name: 'Supprimer définitivement' }) as HTMLButtonElement
    expect(bouton.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(/tape « Physique P1 »/), { target: { value: ' physique  p1 ' } })
    expect(bouton.disabled).toBe(false)
    fireEvent.click(bouton)
    await waitFor(() => expect(supprimer).toHaveBeenCalled())
  })

  it('« Annuler » ne supprime rien ; un refus du serveur s’affiche', async () => {
    vi.spyOn(api, 'delete').mockRejectedValue(new ErreurApi(400, { confirmation: ['Tape exactement le titre.'] }))
    ouvrir(bilan())
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer définitivement' }))
    expect(await screen.findByText('Tape exactement le titre.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('button', { name: 'Supprimer définitivement' })).toBeNull()
  })

  it('résume ce qui est perdu sans les zéros', () => {
    expect(resumePerte({ ...RIEN, devoirs: 1, pdf: 2 })).toBe('1 devoir donné, 2 PDF')
  })
})

describe('lot 46 : détacher', () => {
  it('montre les parcours de la classe et détache après confirmation', async () => {
    const supprimer = vi.spyOn(api, 'delete').mockResolvedValue(undefined)
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const change = vi.fn()
    render(<ParcoursDeLaClasse groupe={{ id: 'g1', nom: 'Terminale S2' }} catalogue={[P1, AUTRE]} change={change} />)
    expect(screen.queryByText('Physique P2')).toBeNull()
    const bouton = screen.getByRole('button', { name: /^Détacher ?: ?Physique P1/ })
    fireEvent.click(bouton)
    expect(supprimer).not.toHaveBeenCalled()
    confirmer.mockReturnValue(true)
    fireEvent.click(bouton)
    await waitFor(() => expect(change).toHaveBeenCalled())
    expect(supprimer).toHaveBeenCalledWith('admin/groupes/g1/parcours/p1/')
  })

  it('le dit quand la classe n’a aucun parcours', () => {
    render(<ParcoursDeLaClasse groupe={{ id: 'g9', nom: 'Vide' }} catalogue={[P1]} change={vi.fn()} />)
    expect(screen.getByText('Aucun parcours dans cette classe.')).toBeTruthy()
  })
})
