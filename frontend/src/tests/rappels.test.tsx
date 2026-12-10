import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ListeRappels } from '../pages/Tableaux'
import { messageRappel } from '../utilitaires'

describe('lot 6 : rappels', () => {
  it('l’élève voit ses rappels non lus et peut les marquer comme lus', () => {
    const lire = vi.fn()
    render(<MemoryRouter><ListeRappels rappels={[
      { id: 'r1', type: 'devoir', texte: '« Série 2 » est à rendre aujourd’hui.', lien: '/classe/g/devoirs/d', cree_le: '', lu: false },
      { id: 'r2', type: 'revision', texte: 'Déjà lu', lien: '/classe/g/carnet', cree_le: '', lu: true },
    ]} lire={lire} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: /Série 2/ }).getAttribute('href')).toBe('/classe/g/devoirs/d')
    expect(screen.queryByText('Déjà lu')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /C’est noté/ }))
    expect(lire).toHaveBeenCalledWith('r1')
  })

  it('message WhatsApp de rappel d’un devoir', () => {
    const m = messageRappel('Série 2', '2026-12-10T18:00:00Z', 'https://app.mathnexus.net/classe/g/devoirs/d')
    expect(m).toMatch(/^Rappel : « Série 2 » est à rendre avant le /)
    expect(m).toContain('https://app.mathnexus.net/classe/g/devoirs/d')
  })
})
