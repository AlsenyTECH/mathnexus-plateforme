/** Lot 43 : la leçon défile en entier ; un seul bouton à la fin, qui enchaîne. Le hibou ne s'arrête qu'en fin de partie. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ErreurApi } from '../api/client'
import { apresLaLecon, LecteurEtape } from '../pages/Eleve'
import * as session from '../session'

const html = '<h3>L’idée</h3><p>Texte.</p><h3>À toi</h3><div class="exo">Exercice</div><div data-composant="evaluation" data-cle="t1"></div>'
const ORDRE = ['a', 'b', 'c']
const lecon = (cle: string, o = {}) => ({ cle, titre: `Leçon ${cle}`, partie: 'P1', duree_min: 10, acces: 'inscrit', validee: false, html,
  precedente: ORDRE[ORDRE.indexOf(cle) - 1] ?? null, suivante: ORDRE[ORDRE.indexOf(cle) + 1] ?? null, ...o })
const etape = (cle: string) => ({ cle, titre: `Leçon ${cle}`, accessible: true, validee: false })
const SOMMAIRE = { slug: 'ch', titre: 'Analyse', matiere: 'Maths', avancement: { validees: 0, total: 3 },
  parties: [{ cle: 'p1', titre: 'Domaine', etapes: [etape('a'), etape('b')] }, { cle: 'p2', titre: 'Limites', etapes: [etape('c')] }] }
function Adresse() { return <output data-testid="adresse">{useLocation().pathname}</output> }
const adresse = () => screen.getByTestId('adresse').textContent
const pause = () => new Promise((r) => setTimeout(r, 550))

let validees: Record<string, object> = {}
beforeEach(() => {
  validees = {}
  window.scrollTo = vi.fn() as never
  Element.prototype.scrollIntoView = vi.fn()
  vi.spyOn(session, 'useSession').mockReturnValue({ session: { utilisateur: { id: 'u', est_admin: false, enseigne: false, classes_eleve: [{ id: 'g', nom: 'T' }] } } } as never)
  vi.spyOn(api, 'get').mockImplementation((async (u: string) => {
    const cle = /etapes\/(\w)\/$/.exec(u)?.[1]
    return cle ? lecon(cle, validees[cle]) : u.includes('/evaluations/') ? new Promise(() => {}) : SOMMAIRE
  }) as never)
})
afterEach(() => vi.restoreAllMocks())
const ouvrir = async (cle: string, suite = '') => {
  render(<MemoryRouter initialEntries={[`/classe/g/ch/${cle}${suite}`]}><Adresse /><Routes><Route path="/classe/:groupe/:slug/:cle" element={<LecteurEtape />} /></Routes></MemoryRouter>)
  await screen.findByRole('heading', { level: 1, name: `Leçon ${cle}` })
  await waitFor(() => expect(screen.getByRole('navigation', { name: 'Sommaire du chapitre' }).textContent).toContain('Domaine'))
}

describe('lot 43 : lire une leçon', () => {
  it('toute la leçon est là, avec un seul bouton pour avancer, après le texte', async () => {
    await ouvrir('a')
    const corps = document.querySelector('.lbody')!
    expect(Array.from(corps.children).every((b) => !(b as HTMLElement).hidden)).toBe(true)
    const pager = screen.getByRole('navigation', { name: 'Avancer dans le chapitre' })
    expect(pager.querySelectorAll('button')).toHaveLength(1)
    expect(corps.compareDocumentPosition(pager) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Suivant' })).toBeNull()
  })
  it('même partie : enregistre et ouvre la leçon suivante, sans écran entre les deux', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({})
    await ouvrir('a')
    await pause()
    fireEvent.click(screen.getByRole('button', { name: 'J’ai terminé, leçon suivante' }))
    await waitFor(() => expect(adresse()).toBe('/classe/g/ch/b'))
    expect(post).toHaveBeenCalledWith('groupes/g/parcours/ch/etapes/a/valider/')
    expect(screen.queryByText(/Bravo/)).toBeNull()
  })
  it('une double touche ne termine pas aussi la leçon qui s’ouvre', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({})
    await ouvrir('a')
    fireEvent.click(screen.getByRole('button', { name: 'J’ai terminé, leçon suivante' }))
    expect(post).not.toHaveBeenCalled()
  })
  it('fin d’une partie : le hibou félicite, puis « Partie suivante »', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({})
    await ouvrir('b')
    await pause()
    fireEvent.click(screen.getByRole('button', { name: 'J’ai terminé, leçon suivante' }))
    expect(await screen.findByText(/Bravo, partie terminée/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Partie suivante' }).getAttribute('href')).toBe('/classe/g/ch/c')
  })
  it('fin du chapitre', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({})
    await ouvrir('c')
    await pause()
    fireEvent.click(screen.getByRole('button', { name: 'J’ai terminé le chapitre' }))
    expect(await screen.findByText(/Bravo, chapitre terminé/)).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Partie suivante' })).toBeNull()
  })
  it('leçon déjà terminée : passe à la suite sans rien renvoyer au serveur', async () => {
    validees = { a: { validee: true } }
    const post = vi.spyOn(api, 'post').mockResolvedValue({})
    await ouvrir('a')
    await pause()
    fireEvent.click(screen.getByRole('button', { name: 'Leçon suivante' }))
    await waitFor(() => expect(adresse()).toBe('/classe/g/ch/b'))
    expect(post).not.toHaveBeenCalled()
  })
  it('test pas encore fait (409) : le dit, y mène, et laisse passer', async () => {
    vi.spyOn(api, 'post').mockRejectedValue(new ErreurApi(409, { detail: 'x', evaluations: [{ cle: 't1', titre: 'Mini-test' }] }))
    await ouvrir('a')
    await pause()
    fireEvent.click(screen.getByRole('button', { name: 'J’ai terminé, leçon suivante' }))
    expect(await screen.findByText(/Mini-test/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Passer sans terminer' }).getAttribute('href')).toBe('/classe/g/ch/b')
    fireEvent.click(screen.getByRole('button', { name: 'Aller au test' }))
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled())
  })
  it('« ?test= » descend jusqu’au test', async () => {
    await ouvrir('a', '?test=t1')
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled())
  })
  it('sans sommaire, on enchaîne quand même', () => {
    expect(apresLaLecon(undefined, 'a', 'b')).toBe('lecon')
  })
})
