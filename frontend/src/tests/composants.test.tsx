import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BarreProgression, Chargement, MessageErreur, Onglets, Vide } from '../composants/communs'
import { requete } from '../api/client'

describe('lot 12 : composants définis une fois', () => {
  it('barre de progression lisible par un lecteur d’écran', () => {
    render(<BarreProgression valeur={7} total={16} libelle="Progression du chapitre" />)
    const barre = screen.getByRole('progressbar', { name: 'Progression du chapitre' })
    expect(barre.getAttribute('aria-valuenow')).toBe('44')
    expect(screen.getByText('7 sur 16')).toBeTruthy()
  })

  it('écran vide avec une action', () => {
    const agir = vi.fn()
    render(<Vide titre="Aucun devoir" texte="Ton prof n’a encore rien donné." action={{ libelle: 'Actualiser', agir }} />)
    expect(screen.getByRole('heading', { name: 'Aucun devoir' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Actualiser' }))
    expect(agir).toHaveBeenCalled()
  })

  it('squelette de chargement annoncé', () => {
    render(<Chargement />)
    expect(screen.getByRole('status').textContent).toContain('Chargement')
  })

  it('erreur claire, avec « Réessayer »', () => {
    const r = vi.fn()
    render(<MessageErreur erreur={new Error('Le serveur rencontre un problème.')} onReessayer={r} />)
    expect(screen.getByRole('alert').textContent).toContain('Le serveur rencontre un problème.')
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(r).toHaveBeenCalled()
  })

  it('onglets au clavier (flèches)', () => {
    const changer = vi.fn()
    render(<Onglets libelle="Sections" actif="parcours" changer={changer}
      onglets={[{ id: 'parcours', nom: 'Parcours' }, { id: 'series', nom: 'Séries' }, { id: 'evaluations', nom: 'Évaluations' }]} />)
    const premier = screen.getByRole('tab', { name: 'Parcours' })
    expect(premier.getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tab', { name: 'Séries' }).getAttribute('tabindex')).toBe('-1')
    fireEvent.keyDown(premier, { key: 'ArrowRight' })
    expect(changer).toHaveBeenCalledWith('series')
    fireEvent.keyDown(premier, { key: 'ArrowLeft' })
    expect(changer).toHaveBeenCalledWith('evaluations')
  })

  it('sans réseau, un message compréhensible', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    await expect(requete('GET', 'moi/')).rejects.toThrow('Pas de connexion')
    vi.unstubAllGlobals()
  })
})
