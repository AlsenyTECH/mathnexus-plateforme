import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { BandeauVueEleve, cibleClavier, suffixeVue } from '../vueEleve'

describe('lot 11 : voir comme un élève, mode présentation', () => {
  it('garde la vue élève et la projection d’une page à l’autre, rien d’autre', () => {
    expect(suffixeVue(new URLSearchParams('vue=eleve&projeter=1&x=<script>'))).toBe('?vue=eleve&projeter=1')
    expect(suffixeVue(new URLSearchParams('vue=prof'))).toBe('')
    expect(suffixeVue(new URLSearchParams(''))).toBe('')
  })

  it('flèches et Échap en mode présentation', () => {
    const e = { precedente: 'a', suivante: 'c' }
    expect(cibleClavier('ArrowRight', e)).toBe('c')
    expect(cibleClavier('ArrowLeft', e)).toBe('a')
    expect(cibleClavier('PageDown', e)).toBe('c')
    expect(cibleClavier('ArrowRight', { precedente: 'a', suivante: null })).toBeNull()
    expect(cibleClavier('Escape', e)).toBe('quitter')
    expect(cibleClavier('x', e)).toBeNull()
  })

  it('bandeau : rien n’est enregistré, retour à l’espace prof', () => {
    render(<MemoryRouter><BandeauVueEleve retour="/prof/g1/nc" /></MemoryRouter>)
    expect(screen.getByRole('status').textContent).toMatch(/Rien n’est enregistré/)
    expect(screen.getByRole('link', { name: /Quitter la vue élève/ }).getAttribute('href')).toBe('/prof/g1/nc')
  })
})
