import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as session from '../session'
import { Guide } from '../pages/Guide'
import { messageCodeClasse } from '../utilitaires'

beforeEach(() => { vi.spyOn(session, 'useSession').mockReturnValue({ session: null } as ReturnType<typeof session.useSession>) })

describe('lot 2 : lancer le pilote', () => {
  it('la fiche élèves-parents dit comment s’inscrire, rendre un devoir et lire sa correction', () => {
    render(<MemoryRouter initialEntries={['/guide?code=TERM-2026-K7Q4P']}><Guide /></MemoryRouter>)
    for (const titre of ['S’inscrire', 'Rendre un devoir', 'Lire sa correction', 'Pour les parents']) {
      expect(screen.getByRole('heading', { level: 2, name: new RegExp(titre) })).toBeTruthy()
    }
    expect(screen.getAllByText('TERM-2026-K7Q4P').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /Imprimer/ })).toBeTruthy()
  })

  it('le message du code de classe contient le lien d’inscription déjà rempli', () => {
    const m = messageCodeClasse('Terminale S2', 'TERM-2026-K7Q4P', 'https://app.mathnexus.net')
    expect(m).toContain('https://app.mathnexus.net/inscription?code=TERM-2026-K7Q4P')
    expect(m).toContain('https://app.mathnexus.net/guide?code=TERM-2026-K7Q4P')
    expect(m).toContain('Terminale S2')
  })

  it('un code bizarre dans l’adresse n’est pas affiché tel quel', () => {
    render(<MemoryRouter initialEntries={['/guide?code=<b>x</b>']}><Guide /></MemoryRouter>)
    expect(screen.queryByText('<b>x</b>')).toBeNull()
  })
})
