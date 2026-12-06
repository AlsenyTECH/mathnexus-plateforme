import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { QuestionEclairVue } from '../api/types'
import { Histogramme, QuestionEleve, useSondage } from '../pages/Direct'

const q: QuestionEclairVue = { id: 'q1', enonce: 'Forme exponentielle de 1 + i ?', choix: ['√2 e^{iπ/4}', '2 e^{iπ/4}'], ouverte: true, correction_montree: false, ma_reponse: null }

describe('lot 15 : séance en direct', () => {
  it('l’élève choisit, envoie, puis attend la correction', () => {
    const repondre = vi.fn()
    const { rerender } = render(<QuestionEleve q={q} repondre={repondre} />)
    const envoyer = screen.getByRole('button', { name: 'Envoyer ma réponse' }) as HTMLButtonElement
    expect(envoyer.disabled).toBe(true)
    fireEvent.click(screen.getAllByRole('radio')[1])
    fireEvent.click(envoyer)
    expect(repondre).toHaveBeenCalledWith(1)
    rerender(<QuestionEleve q={{ ...q, ma_reponse: 1 }} repondre={repondre} />)
    expect(screen.getByText(/Attends que le prof montre la correction/)).toBeTruthy()
    rerender(<QuestionEleve q={{ ...q, ouverte: false, ma_reponse: 1, correction_montree: true, bonne: 0, histogramme: [3, 1] }} repondre={repondre} />)
    expect(screen.getByText(/La bonne réponse : A/)).toBeTruthy()
  })

  it('histogramme lisible au lecteur d’écran', () => {
    render(<Histogramme choix={['A', 'B']} valeurs={[3, 1]} bonne={0} />)
    expect(screen.getByRole('img', { name: /A : 3 réponses \(bonne réponse\), B : 1 réponse/ })).toBeTruthy()
  })

  it('interroge le serveur régulièrement, et s’arrête au démontage', async () => {
    vi.useFakeTimers()
    const charger = vi.fn(async () => ({ active: true }))
    function Essai() { useSondage(charger, 2500, true); return null }
    const { unmount } = render(<Essai />)
    await act(async () => { await vi.advanceTimersByTimeAsync(7600) })
    expect(charger.mock.calls.length).toBe(4)       // tout de suite, puis toutes les 2,5 s
    unmount()
    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(charger.mock.calls.length).toBe(4)
    vi.useRealTimers()
  })
})
