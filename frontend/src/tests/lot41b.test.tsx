/** Lot 41b : se connecter avec un téléphone ou un identifiant (« awa-k7m4 »), et le dire au navigateur. */
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { Session } from '../api/types'
import { identifiantPour, oublierSaisie, retenirSaisie } from '../identifiant'
import { Connexion, DejaConnecte, MotDePasse } from '../pages/Entree'
import { FormulaireMotDePasse, Moi } from '../pages/Profil'
import * as session from '../session'

beforeEach(() => oublierSaisie())
afterEach(() => vi.restoreAllMocks())

const AWA = { telephone: null, identifiant: 'awa-k7m4' }
const LES_DEUX = { telephone: '+221771234567', identifiant: 'awa-k7m4' }
const COMPTE = {
  utilisateur: { id: 'u', prenom: 'Awa', nom: 'Essai', ...AWA, email: '', statut: 'actif', est_admin: false,
    classes_eleve: [], enseigne: false, doit_changer_mot_de_passe: true, totp_active: false, totp_requis: false },
  destination: { type: 'changer_mot_de_passe' },
} as unknown as Session

function avecSession(s: Session | null) {
  vi.spyOn(session, 'useSession').mockReturnValue({
    chargement: false, expiree: false, rafraichir: vi.fn(), definir: vi.fn(), deconnecter: vi.fn(async () => {}), session: s,
  })
}
const champCompte = (c: HTMLElement) => c.querySelector<HTMLInputElement>('form input[autocomplete="username"]')

describe('le compte transmis au navigateur', () => {
  it('sans téléphone, c’est l’identifiant', () => {
    expect(identifiantPour(AWA)).toBe('awa-k7m4')
    expect(identifiantPour({ telephone: null, identifiant: null })).toBe('')
  })

  it.each(['Awa-K7M4', 'awa k7m4', 'awak7m4', 'Àwa-k7m4'])('reprend « %s » comme il a été tapé', (saisie) => {
    retenirSaisie(saisie)
    expect(identifiantPour(AWA)).toBe(saisie)
  })

  it('avec les deux, reprend celui qui a servi à entrer, sinon le téléphone', () => {
    expect(identifiantPour(LES_DEUX)).toBe('+221771234567')
    retenirSaisie('awa-k7m4')
    expect(identifiantPour(LES_DEUX)).toBe('awa-k7m4')
    retenirSaisie('77 123 45 67')
    expect(identifiantPour(LES_DEUX)).toBe('77 123 45 67')
  })

  it('ne donne jamais l’identifiant d’un autre compte', () => {
    retenirSaisie('ali-k7m4')
    expect(identifiantPour(AWA)).toBe('awa-k7m4')
  })

  it('est dans les deux formulaires de mot de passe', () => {
    avecSession(COMPTE)
    expect(champCompte(render(<MemoryRouter><MotDePasse /></MemoryRouter>).container)?.value).toBe('awa-k7m4')
    expect(champCompte(render(<FormulaireMotDePasse compte={AWA} />).container)?.value).toBe('awa-k7m4')
  })
})

describe('la connexion', () => {
  it('a un seul champ, où l’on peut taper des lettres, sans correction du clavier', () => {
    avecSession(null)
    render(<MemoryRouter><Connexion /></MemoryRouter>)
    const champ = screen.getByLabelText<HTMLInputElement>('Téléphone ou identifiant')
    expect(champ.type).toBe('text')
    expect(champ.inputMode).not.toBe('tel')
    expect(champ.getAttribute('autocapitalize')).toBe('none')
    expect(champ.getAttribute('autocorrect')).toBe('off')
    expect(champ.autocomplete).toBe('username')
  })

  it('envoie ce qui est tapé et le retient', async () => {
    avecSession(null)
    const post = vi.spyOn(api, 'post').mockResolvedValue(COMPTE as never)
    render(<MemoryRouter><Connexion /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Téléphone ou identifiant'), { target: { value: 'Awa K7M4' } })
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'provisoire1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entrer' }))
    await vi.waitFor(() => expect(identifiantPour(AWA)).toBe('Awa K7M4'))
    expect(post).toHaveBeenCalledWith('auth/connexion/', { identifiant: 'Awa K7M4', mot_de_passe: 'provisoire1' })
  })
})

it('un compte sans téléphone voit son identifiant dans « Moi » et sur la page d’inscription', () => {
  avecSession(COMPTE)
  render(<MemoryRouter><Moi utilisateur={COMPTE.utilisateur} deconnecter={vi.fn()} /></MemoryRouter>)
  expect(screen.getByText('awa-k7m4')).toBeTruthy()
  render(<MemoryRouter><DejaConnecte session={COMPTE} code={null} /></MemoryRouter>)
  expect(screen.getByText(/\(awa-k7m4\)/)).toBeTruthy()
})
