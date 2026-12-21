/** Lot 25 : Administration › Élèves, « Mot de passe oublié ? », session perdue, menu Affichage. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, EVENEMENT_SESSION_EXPIREE, requete } from '../api/client'
import type { EleveAdmin, GroupeAdmin } from '../api/types'
import { ReglagesAffichage } from '../composants/communs'
import { confirmationValide, FicheEleve, messageMotDePasse, VueEleves } from '../pages/Eleves'
import { PageMotDePasseOublie } from '../pages/MotDePasseOublie'

afterEach(() => vi.restoreAllMocks())

const ELEVE: EleveAdmin = {
  id: 'e1', prenom: 'Awa', nom: 'Sow', telephone: '+221771234567', mineur: true, telephone_parent: '+221776543210',
  statut: 'actif', inscrit_le: '2026-12-01T00:00:00Z', demande_mot_de_passe: true,
  classes: [{ id: 'g1', nom: 'Terminale S2', statut: 'validee' }],
}
const CLASSES = [
  { id: 'g1', nom: 'Terminale S2', archive: false },
  { id: 'g2', nom: 'Parcours prépa', archive: false },
] as unknown as GroupeAdmin[]

describe('Administration › Élèves', () => {
  it('liste les élèves avec leurs étiquettes et ouvre la fiche', () => {
    render(<VueEleves eleves={[ELEVE]} classes={CLASSES} recharger={vi.fn()} filtre={false} />)
    expect(screen.getByText('Awa Sow', { selector: 'strong' })).toBeTruthy()
    expect(screen.getByText('Mot de passe oublié')).toBeTruthy()
    expect(screen.getByText('Mineur')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Gérer Awa Sow' }))
    expect(screen.getByRole('form', { name: 'Informations de Awa Sow' })).toBeTruthy()
  })

  it('dit quand aucun élève ne correspond', () => {
    render(<VueEleves eleves={[]} classes={CLASSES} recharger={vi.fn()} filtre />)
    expect(screen.getByText('Aucun élève ne correspond')).toBeTruthy()
  })

  it('enregistre les modifications (et le téléphone du parent seulement pour un mineur)', async () => {
    const patch = vi.spyOn(api, 'patch').mockResolvedValue({} as never)
    const recharger = vi.fn()
    render(<FicheEleve eleve={ELEVE} classes={CLASSES} recharger={recharger} fermer={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Ndiaye' } })
    fireEvent.click(screen.getByLabelText('Élève mineur'))                       // n'est plus mineur
    expect(screen.queryByLabelText('Téléphone d’un parent')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(patch).toHaveBeenCalledWith('admin/eleves/e1/', {
      prenom: 'Awa', nom: 'Ndiaye', telephone: '+221771234567', mineur: false, telephone_parent: '',
    }))
    expect(await screen.findByText('Modifications enregistrées.')).toBeTruthy()
    expect(recharger).toHaveBeenCalled()
  })

  it('ajoute à une classe et retire d’une classe', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({} as never)
    const del = vi.spyOn(api, 'delete').mockResolvedValue({} as never)
    render(<FicheEleve eleve={ELEVE} classes={CLASSES} recharger={vi.fn()} fermer={vi.fn()} />)
    const select = screen.getByRole('combobox', { name: 'Ajouter à une classe' })
    expect(within(select).queryByText('Terminale S2')).toBeNull()                // déjà dedans
    fireEvent.change(select, { target: { value: 'g2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('admin/eleves/e1/classes/', { groupe: 'g2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Awa Sow de Terminale S2' }))
    await waitFor(() => expect(del).toHaveBeenCalledWith('admin/eleves/e1/classes/g1/'))
  })

  it('donne un mot de passe provisoire avec un message WhatsApp pour l’élève et le parent', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({ mot_de_passe_provisoire: 'kite-ruse-34' } as never)
    render(<FicheEleve eleve={ELEVE} classes={CLASSES} recharger={vi.fn()} fermer={vi.fn()} />)
    expect(screen.getByText(/a demandé un nouveau mot de passe/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Donner un mot de passe provisoire' }))
    expect(await screen.findByText('kite-ruse-34')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Envoyer à Awa (WhatsApp)' }).getAttribute('href')).toMatch(/^https:\/\/wa\.me\/221771234567\?text=/)
    expect(screen.getByRole('link', { name: 'Envoyer au parent' }).getAttribute('href')).toMatch(/^https:\/\/wa\.me\/221776543210\?/)
    expect(messageMotDePasse(ELEVE, 'x')).toContain('app.mathnexus.net/connexion')
  })

  it('la suppression définitive demande le prénom et le nom', async () => {
    const del = vi.spyOn(api, 'delete').mockResolvedValue(undefined as never)
    const fermer = vi.fn()
    render(<FicheEleve eleve={ELEVE} classes={CLASSES} recharger={vi.fn()} fermer={fermer} />)
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer définitivement…' }))
    const bouton = screen.getByRole('button', { name: 'Supprimer Awa Sow et son travail' }) as HTMLButtonElement
    expect(bouton.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(/Pour confirmer/), { target: { value: 'awa  SOW' } })
    expect(bouton.disabled).toBe(false)
    fireEvent.click(bouton)
    await waitFor(() => expect(del).toHaveBeenCalledWith('admin/eleves/e1/', { confirmation: 'awa  SOW' }))
    await waitFor(() => expect(fermer).toHaveBeenCalled())
    expect(confirmationValide('Awa', ELEVE)).toBe(false)
    expect(confirmationValide('', ELEVE)).toBe(false)
  })
})

describe('« Mot de passe oublié ? »', () => {
  it('envoie le numéro et montre la réponse du serveur', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ detail: 'Demande envoyée.' } as never)
    render(<MemoryRouter><PageMotDePasseOublie /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Numéro de téléphone'), { target: { value: '77 123 45 67' } })
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer la demande' }))
    expect(await screen.findByText('Demande envoyée.')).toBeTruthy()
    expect(post).toHaveBeenCalledWith('auth/mot-de-passe-oublie/', { telephone: '77 123 45 67' })
  })
})

describe('session perdue', () => {
  it('« non_connecte » (403) prévient aussi l’application', async () => {
    const ecoute = vi.fn()
    window.addEventListener(EVENEMENT_SESSION_EXPIREE, ecoute)
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ detail: 'Tu n’es plus connecté.', code: 'non_connecte' }), { status: 403 }))
    await expect(requete('GET', 'admin/profs/')).rejects.toThrow()
    expect(ecoute).toHaveBeenCalledTimes(1)
    window.removeEventListener(EVENEMENT_SESSION_EXPIREE, ecoute)
  })

  it('un 403 « pas le droit » ne déconnecte pas', async () => {
    const ecoute = vi.fn()
    window.addEventListener(EVENEMENT_SESSION_EXPIREE, ecoute)
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ detail: 'Réservé à l’administration.' }), { status: 403 }))
    await expect(requete('GET', 'admin/profs/')).rejects.toThrow()
    expect(ecoute).not.toHaveBeenCalled()
    window.removeEventListener(EVENEMENT_SESSION_EXPIREE, ecoute)
  })
})

describe('menu Affichage', () => {
  function Page() {
    const aller = useNavigate()
    return <><ReglagesAffichage /><p>dehors</p><button type="button" onClick={() => aller('/autre')}>changer de page</button></>
  }
  const ouvrir = () => fireEvent.click(screen.getByRole('button', { name: /Affichage/ }))
  const ouvert = () => screen.queryByText('Thème') !== null

  it('se ferme par un clic ailleurs, par Échap et en changeant de page ; reste ouvert pendant les réglages', () => {
    render(<MemoryRouter initialEntries={['/']}><Routes><Route path="*" element={<Page />} /></Routes></MemoryRouter>)
    ouvrir()
    fireEvent.click(screen.getByRole('button', { name: /Nuit du Sahel/ }))
    expect(ouvert()).toBe(true)                                                   // on peut régler plusieurs choses
    fireEvent.pointerDown(screen.getByText('dehors'))
    expect(ouvert()).toBe(false)
    ouvrir()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(ouvert()).toBe(false)
    ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'changer de page' }))
    expect(ouvert()).toBe(false)
  })
})
