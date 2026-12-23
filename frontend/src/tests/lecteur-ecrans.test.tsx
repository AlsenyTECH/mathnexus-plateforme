/** Lot 42 : le lecteur, écran par écran, avec une API simulée. */
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ErreurApi } from '../api/client'
import { LecteurEtape } from '../pages/Eleve'
import * as session from '../session'

const long = 'Une phrase de cours assez longue pour compter. '.repeat(12)
const LECON = {
  cle: 'a', titre: 'Les limites', partie: 'P1', duree_min: 10, acces: 'inscrit', validee: false, precedente: null, suivante: 'b',
  html: `<h3>L’idée</h3><p>${long}</p><h3 id="methode">La méthode</h3><p>${long}<a href="#methode2">voir</a></p><h3 id="methode2">Fin</h3><p>${long}</p>`,
}
const SOMMAIRE = {
  slug: 'ch', titre: 'Analyse', matiere: 'Mathématiques', avancement: { validees: 0, total: 2 },
  parties: [{ cle: 'p', titre: 'P1', etapes: [{ cle: 'a', titre: 'Les limites', accessible: true, validee: false }, { cle: 'b', titre: 'Suite', accessible: true, validee: false }] }],
}
const visibles = () => Array.from(document.querySelectorAll('.lbody > *:not([data-hors-ecran])')).map((b) => b.tagName)
function Adresse() { const l = useLocation(); return <output data-testid="adresse">{l.pathname + l.search}</output> }

beforeEach(() => {
  window.scrollTo = vi.fn() as never
  vi.spyOn(session, 'useSession').mockReturnValue({ session: { utilisateur: { id: 'u', est_admin: false, enseigne: false, classes_eleve: [{ id: 'g', nom: 'T' }] } } } as never)
  vi.spyOn(api, 'get').mockImplementation((async (u: string) => (u.includes('/etapes/') ? { ...LECON, cle: u.includes('/b/') ? 'b' : 'a' } : SOMMAIRE)) as never)
})
afterEach(() => { vi.restoreAllMocks(); localStorage.clear() })
const ouvrir = async (adresse = '/classe/g/ch/a') => {
  render(<MemoryRouter initialEntries={[adresse]}><Adresse /><Routes><Route path="/classe/:groupe/:slug/:cle" element={<LecteurEtape />} /></Routes></MemoryRouter>)
  await screen.findByRole('navigation', { name: 'Avancer dans la leçon' })
}
/** Le bouton de fin attend une demi-seconde après l'arrivée sur l'écran. */
const pause = () => new Promise((r) => setTimeout(r, 550))
const adresse = () => screen.getByTestId('adresse').textContent

describe('lot 42 : lire une leçon', () => {
  it('un écran à la fois, l’écran est dans l’adresse, « Précédent » revient', async () => {
    await ouvrir()
    expect(visibles()).toEqual(['H3', 'P'])
    expect(screen.getByRole('progressbar', { name: 'Avancement dans la leçon' }).getAttribute('aria-valuemax')).toBe('3')
    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }))
    expect(adresse()).toBe('/classe/g/ch/a?p=2')
    expect(screen.getByText('2 sur 3, la méthode')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Écran précédent' }))
    expect(screen.getByText('1 sur 3, comprendre')).toBeTruthy()
  })
  it('« Tout lire » montre la leçon entière et reste choisi', async () => {
    await ouvrir('/classe/g/ch/a?p=2')
    expect(visibles()).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Tout lire' }))
    expect(visibles()).toHaveLength(6)
    expect(localStorage.getItem('mathnexus:tout-lire')).toBe('1')
    fireEvent.click(screen.getByRole('button', { name: 'Écran par écran' }))
    expect(visibles()).toHaveLength(2)
  })
  it('un numéro d’écran impossible retombe dans la leçon ; la présentation montre tout', async () => {
    await ouvrir('/classe/g/ch/a?p=99')
    expect(screen.getByText(/3 sur 3/)).toBeTruthy()
  })
  it('un lien interne ouvre le bon écran', async () => {
    await ouvrir('/classe/g/ch/a?p=2')
    Element.prototype.scrollIntoView = vi.fn()
    fireEvent.click(screen.getByText('voir'))
    expect(adresse()).toContain('p=3')
  })
  it('toucher deux fois « Suivant » ne termine pas la leçon', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({})
    await ouvrir('/classe/g/ch/a?p=2')
    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }))
    fireEvent.click(screen.getByRole('button', { name: 'J’ai terminé' }))
    expect(post).not.toHaveBeenCalled()
  })
  it('à la fin : valide, félicite et propose la suite', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({})
    await ouvrir('/classe/g/ch/a?p=3')
    await pause()
    fireEvent.click(screen.getByRole('button', { name: 'J’ai terminé' }))
    expect((await screen.findByRole('link', { name: 'Leçon suivante' })).getAttribute('href')).toBe('/classe/g/ch/b')
    expect(post).toHaveBeenCalledWith('groupes/g/parcours/ch/etapes/a/valider/')
  })
  it('test pas encore fait (409) : le dit et laisse passer', async () => {
    vi.spyOn(api, 'post').mockRejectedValue(new ErreurApi(409, { raison: 'evaluation_a_faire', detail: 'x', evaluations: [{ cle: 't1', titre: 'Mini-test' }] }))
    await ouvrir('/classe/g/ch/a?p=3')
    await pause()
    fireEvent.click(screen.getByRole('button', { name: 'J’ai terminé' }))
    expect(await screen.findByText(/Mini-test/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Passer sans terminer' }).getAttribute('href')).toBe('/classe/g/ch/b')
  })
})
