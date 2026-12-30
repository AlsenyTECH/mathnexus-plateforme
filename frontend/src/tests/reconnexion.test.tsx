/**
 * Reconnexion après le mot de passe provisoire : le navigateur doit savoir quel compte change de mot de passe (sinon il
 * repropose l'ancien), et l'élève doit savoir que le provisoire ne marchera plus.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ErreurApi } from '../api/client'
import type { Session } from '../api/types'
import { identifiantPour, oublierSaisie, retenirSaisie } from '../identifiant'
import { messageMotDePasse } from '../pages/Eleves'
import { Connexion, MotDePasse } from '../pages/Entree'
import { FormulaireMotDePasse } from '../pages/Profil'
import * as session from '../session'

beforeEach(() => oublierSaisie())
afterEach(() => vi.restoreAllMocks())

const NUMERO = { telephone: '+221771234567', identifiant: null }
const COMPTE = {
  utilisateur: { id: 'u', prenom: 'Élève', nom: 'Essai', telephone: '+221771234567', email: '', statut: 'actif', est_admin: false,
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
  it('reprend le numéro comme il a été tapé (c’est sous cette forme que le navigateur l’a enregistré)', () => {
    retenirSaisie('77 123 45 67')
    expect(identifiantPour(NUMERO)).toBe('77 123 45 67')
  })

  it('sans numéro tapé, ou s’il est celui d’un autre compte, prend le numéro du compte', () => {
    expect(identifiantPour(NUMERO)).toBe('+221771234567')
    retenirSaisie('78 000 00 00')
    expect(identifiantPour(NUMERO)).toBe('+221771234567')
    retenirSaisie('67')
    expect(identifiantPour(NUMERO)).toBe('+221771234567')
  })

  it('est dans le formulaire du premier mot de passe, avant les mots de passe, sans gêner l’élève', () => {
    avecSession(COMPTE)
    const { container } = render(<MemoryRouter><MotDePasse /></MemoryRouter>)
    const champ = champCompte(container)
    expect(champ?.value).toBe('+221771234567')
    expect(champ?.readOnly).toBe(true)
    expect(champ?.tabIndex).toBe(-1)
    expect(container.querySelector('form input')).toBe(champ)
  })

  it('est aussi dans « Mon mot de passe »', () => {
    const { container } = render(<FormulaireMotDePasse compte={NUMERO} />)
    expect(champCompte(container)?.value).toBe('+221771234567')
  })

  it('la connexion retient le numéro tapé', async () => {
    avecSession(null)
    vi.spyOn(api, 'post').mockResolvedValue(COMPTE as never)
    render(<MemoryRouter><Connexion /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Téléphone ou identifiant'), { target: { value: '77 123 45 67' } })
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'provisoire1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entrer' }))
    await vi.waitFor(() => expect(identifiantPour(NUMERO)).toBe('77 123 45 67'))
  })
})

describe('le mot de passe provisoire ne marchera plus', () => {
  it('l’élève le lit en choisissant le sien', () => {
    avecSession(COMPTE)
    render(<MemoryRouter><MotDePasse /></MemoryRouter>)
    expect(screen.getByText(/provisoire ne marchera plus/)).toBeTruthy()
  })

  it('une connexion refusée le rappelle', async () => {
    avecSession(null)
    vi.spyOn(api, 'post').mockRejectedValue(new ErreurApi(400, { detail: 'Identifiants incorrects.' }))
    render(<MemoryRouter><Connexion /></MemoryRouter>)
    expect(screen.queryByText(/provisoire ne marche plus/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Entrer' }))
    expect(await screen.findByText(/provisoire ne marche plus/)).toBeTruthy()
  })

  it('le message WhatsApp le dit, avec la durée de 7 jours', () => {
    const m = messageMotDePasse({ prenom: 'Élève', telephone: '+221771234567' }, 'kite-ruse-34')
    expect(m).toContain('7 jours')
    expect(m).toContain('ne marchera plus')
  })
})
