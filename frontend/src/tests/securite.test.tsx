import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import { EnrolementTotp, formaterSecret } from '../pages/Securite'
import { routePour } from '../session'

afterEach(() => vi.restoreAllMocks())

describe('lot 5 : double authentification', () => {
  it('la destination « double_authentification » mène à la page Sécurité', () => {
    expect(routePour({ type: 'double_authentification' })).toBe('/compte/securite')
  })

  it('la clé se lit par groupes de quatre', () => {
    expect(formaterSecret('JBSWY3DPEHPK3PXP')).toBe('JBSW Y3DP EHPK 3PXP')
  })

  it('enrôlement : mot de passe, clé et lien, premier code, codes de secours montrés une fois', async () => {
    const post = vi.spyOn(api, 'post').mockImplementation(async (chemin: string) => {
      if (chemin === 'moi/totp/enrolement/') return { secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/MathNexus:%2B221771000000?secret=JBSWY3DPEHPK3PXP&issuer=MathNexus' }
      if (chemin === 'moi/totp/activer/') return { codes_secours: ['ab12-cd34', 'ef56-ab78'] }
      throw new Error(chemin)
    })
    const fini = vi.fn()
    render(<MemoryRouter><EnrolementTotp fini={fini} /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'secret' } })
    fireEvent.click(screen.getByRole('button', { name: /Continuer/ }))
    expect(await screen.findByText('JBSW Y3DP EHPK 3PXP')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Ouvrir dans l’application/ }).getAttribute('href')).toMatch(/^otpauth:\/\/totp\//)
    fireEvent.change(screen.getByLabelText(/Code à 6 chiffres/), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: /Activer/ }))
    expect(await screen.findByText('ab12-cd34')).toBeTruthy()
    expect(post).toHaveBeenCalledWith('moi/totp/activer/', { code: '123456' })
    fireEvent.click(screen.getByRole('button', { name: /J’ai noté mes codes/ }))
    await waitFor(() => expect(fini).toHaveBeenCalled())
  })
})
