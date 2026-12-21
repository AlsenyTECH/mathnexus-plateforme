import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { SuiviParcoursDonnees } from '../api/types'
import { SuiviParcours } from '../pages/SuiviParcours'

const DONNEES: SuiviParcoursDonnees = {
  maintenant: '2026-12-21T15:00:00Z',
  etapes: [
    { cle: 'domaine', titre: 'Le domaine', partie: 'Domaine et limites', rattrapage: false, evaluations: [{ cle: 'domaine-sortie', titre: 'Test de sortie', role: 'sortie' }], validees: 1, moyenne: 13.33 },
    { cle: 'limites', titre: 'Les limites', partie: 'Domaine et limites', rattrapage: false, evaluations: [], validees: 0, moyenne: null },
  ],
  eleves: [
    {
      id: 'e1', prenom: 'Élève', nom: 'Un', derniere_activite: '2026-12-21T14:58:00Z', en_ligne: true, validees: 1,
      cases: {
        domaine: { etat: 'validee', notes: [{ cle: 'domaine-sortie', titre: 'Test de sortie', role: 'sortie', sur_20: 13.33, reussie: true, tentatives: 1, le: '2026-12-21T14:58:00Z' }] },
        limites: { etat: 'en_cours', notes: [] },
      },
      moyenne_tests: 13.33, moyenne_devoirs: 14, maitrise: { acquis: 1, en_cours: 1, fragile: 0, pas_commence: 1 },
      courbe: [{ le: '2026-12-11T10:00:00Z', sur_20: 14, source: 'Devoir 1' }, { le: '2026-12-21T14:58:00Z', sur_20: 13.33, source: 'Test de sortie' }],
    },
    {
      id: 'e2', prenom: 'Élève', nom: 'Deux', derniere_activite: null, en_ligne: false, validees: 0,
      cases: { domaine: { etat: 'pas_commencee', notes: [] }, limites: { etat: 'pas_commencee', notes: [] } },
      moyenne_tests: null, moyenne_devoirs: null, maitrise: {}, courbe: [],
    },
  ],
  classe: { semaines: Array.from({ length: 8 }, (_, i) => ({ debut: `2026-11-${String(2 + 7 * i).padStart(2, '0')}`, moyenne: i === 7 ? 13.33 : null, etapes_validees: i === 7 ? 0.5 : 0 })), moyenne: 13.67 },
  en_ce_moment: [{ quand: '2026-12-21T14:58:00Z', eleve: 'Élève Un', type: 'test', texte: 'a fini « Test de sortie » : 13,3/20' }],
}

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

function monter() {
  return render(<MemoryRouter><SuiviParcours groupe="g1" slug="etude-de-fonction" /></MemoryRouter>)
}

describe('lot 38 : suivi d’un parcours', () => {
  it('montre la grille élèves × étapes avec les états et les notes', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(DONNEES)
    monter()
    expect(await screen.findByRole('link', { name: /Élève Un/ })).toHaveAttribute('href', '/prof/g1/eleves/e1')
    expect(screen.getByLabelText('Élève Un · Le domaine : validée, Test de sortie 13,3/20 (réussi)')).toBeInTheDocument()
    expect(screen.getByLabelText('Élève Un · Les limites : en cours')).toBeInTheDocument()
    expect(screen.getByLabelText('Élève Deux · Le domaine : pas commencée')).toBeInTheDocument()
    expect(screen.getByText('En ligne')).toBeInTheDocument()
    expect(screen.getByText(/a fini « Test de sortie » : 13,3\/20/)).toBeInTheDocument()
    expect(screen.getByText('1/2')).toBeInTheDocument()                      // validées sur l'étape 1
  })

  it('ouvre le détail d’un élève avec la courbe de ses notes', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(DONNEES)
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Courbe de Élève Un' }))
    expect(screen.getByRole('img', { name: /Notes de Élève Un : de 14 à 13,3 sur 20/ })).toBeInTheDocument()
  })

  it('se met à jour toute seule toutes les 15 secondes', async () => {
    vi.useFakeTimers()
    const get = vi.spyOn(api, 'get').mockResolvedValue(DONNEES)
    monter()
    await act(async () => { await Promise.resolve() })
    expect(get).toHaveBeenCalledTimes(1)
    expect(get).toHaveBeenCalledWith('groupes/g1/parcours/etude-de-fonction/suivi/')
    await act(async () => { vi.advanceTimersByTime(15000); await Promise.resolve() })
    expect(get).toHaveBeenCalledTimes(2)
  })
})
