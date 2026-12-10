import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { GroupeAdmin, InvitationProfAdmin, ProfAdmin } from '../api/types'
import { messageInvitation, VueProfs } from '../pages/Profs'

afterEach(() => vi.restoreAllMocks())

const classe: GroupeAdmin = { id: 'g1', nom: 'Terminale S2', cycle: 'lycee', organisation: 'o', annee: 1, code_inscription: 'T', inscriptions_ouvertes: true, validation_automatique: false, archive: false, effectif: 3 }
const prof: ProfAdmin = { id: 'p1', prenom: 'Prof', nom: 'Essai', telephone: '+221776001122', statut: 'actif',
  affectations: [{ id: 'a1', groupe: 'g1', groupe_nom: 'Terminale S2', matiere: 1, matiere_nom: 'Mathématiques' }] }
const matieres = [{ id: 1, nom: 'Mathématiques' }, { id: 2, nom: 'Sciences physiques' }]

function rendu(recharger = vi.fn(), invitations: InvitationProfAdmin[] = []) {
  render(<MemoryRouter><VueProfs profs={[prof]} invitations={invitations} classes={[classe]} matieres={matieres} recharger={recharger} /></MemoryRouter>)
  return recharger
}

describe('lot 19 : profs', () => {
  it('chaque prof montre ses affectations (classe · matière), retirables', async () => {
    const del = vi.spyOn(api, 'delete').mockResolvedValue(undefined as never)
    const recharger = rendu()
    const liste = screen.getByRole('list', { name: 'Affectations de Prof Essai' })
    expect(within(liste).getByText('Terminale S2 · Mathématiques')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Mathématiques en Terminale S2 à Prof Essai' }))
    await waitFor(() => expect(del).toHaveBeenCalledWith('admin/profs/p1/affectations/a1/'))
    expect(recharger).toHaveBeenCalled()
  })

  it('le code d’invitation est montré une seule fois, avec un message WhatsApp prêt', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({ id: 'i1', groupe: 'g1', groupe_nom: 'Terminale S2', matiere_nom: 'Mathématiques', cree_le: '', expire_le: '', etat: 'active', utilisee_par: null, code: 'PROF-ABCD-EFGH' } as never)
    rendu()
    const form = screen.getByRole('heading', { name: 'Donner un code d’invitation'.replace('’', "'") }).closest('form')!
    fireEvent.change(within(form).getByLabelText('Classe'), { target: { value: 'g1' } })
    fireEvent.change(within(form).getByLabelText('Matière'), { target: { value: '1' } })
    fireEvent.submit(form)
    expect(await screen.findByText('PROF-ABCD-EFGH')).toBeTruthy()
    expect(api.post).toHaveBeenCalledWith('admin/invitations-profs/', { groupe: 'g1', matiere: 1 })
    expect(screen.getByRole('link', { name: /WhatsApp/ }).getAttribute('href')).toContain(encodeURIComponent('PROF-ABCD-EFGH'))
    expect(messageInvitation('PROF-X', 'T', 'M')).toMatch(/une fois/)
  })

  it('le mot de passe provisoire d’un compte créé est affiché', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({ ...prof, mot_de_passe_provisoire: 'abcd2345ef' } as never)
    rendu()
    const form = screen.getByRole('heading', { name: "Créer le compte d'un prof" }).closest('form')!
    fireEvent.change(within(form).getByLabelText('Prénom'), { target: { value: 'Prof' } })
    fireEvent.change(within(form).getByLabelText('Nom'), { target: { value: 'Essai' } })
    fireEvent.change(within(form).getByLabelText('Téléphone'), { target: { value: '776001122' } })
    fireEvent.change(within(form).getByLabelText('Classe'), { target: { value: 'g1' } })
    fireEvent.change(within(form).getByLabelText('Matière'), { target: { value: '2' } })
    fireEvent.submit(form)
    expect(await screen.findByText('abcd2345ef')).toBeTruthy()
    expect(api.post).toHaveBeenCalledWith('admin/profs/', { prenom: 'Prof', nom: 'Essai', telephone: '776001122', affectations: [{ groupe: 'g1', matiere: 2 }] })
  })
})

describe('lot 19 : inscription avec un code de prof', () => {
  it('le code PROF- cache les questions d’élève et envoie un compte d’adulte', async () => {
    const session = await import('../session')
    vi.spyOn(session, 'useSession').mockReturnValue({ chargement: false, expiree: false, session: null, rafraichir: vi.fn(), definir: vi.fn(), deconnecter: vi.fn() })
    const post = vi.spyOn(api, 'post').mockRejectedValue(new Error('stop'))
    const { Inscription } = await import('../pages/Entree')
    render(<MemoryRouter initialEntries={['/inscription?code=PROF-ABCD-EFGH']}><Inscription /></MemoryRouter>)
    expect(screen.queryByText(/moins de 18 ans/)).toBeNull()
    expect(screen.getByText(/Code d'invitation de prof/)).toBeTruthy()
    fireEvent.submit(screen.getByRole('button', { name: /Créer mon compte/ }).closest('form')!)
    await waitFor(() => expect(post).toHaveBeenCalled())
    expect(post.mock.calls[0][1]).toMatchObject({ code_classe: 'PROF-ABCD-EFGH', est_mineur: false, telephone_parent: '' })
  })
})
