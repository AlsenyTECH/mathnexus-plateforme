/// <reference types="node" />
import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HibouFond, HibouHumeur } from '../composants/Hibou'
import { creerHibou } from '../hibou'

/** Lot 45 : le hibou bouge sans qu'on le touche, même quand le téléphone refuse de lancer une vidéo (iPhone en mode économie d'énergie). */
const lecture = (reponse: () => Promise<void>) =>
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(reponse)
const refus = (nom: string) => () => Promise.reject(new DOMException('refus', nom))
const attendre = () => act(async () => { await Promise.resolve() })

afterEach(() => vi.restoreAllMocks())

describe('lot 45 : le hibou démarre seul', () => {
  it('la lecture est demandée dès l’affichage, son coupé', async () => {
    const play = lecture(() => Promise.resolve())
    const { container } = render(<HibouFond />)
    await attendre()
    expect(play).toHaveBeenCalled()
    expect(container.querySelector('video')!.muted).toBe(true)
  })

  it('si le téléphone refuse la vidéo, une image animée la remplace', async () => {
    lecture(refus('NotAllowedError'))
    const { container } = render(<><HibouFond /><HibouHumeur humeur="attentif" /></>)
    await attendre()
    expect(container.querySelector('video')).toBeNull()
    const images = [...container.querySelectorAll('img')].map((i) => i.getAttribute('src'))
    expect(images).toContain('/hibou/hibou-fond-anime.webp')
    expect(images).toContain('/hibou/humeur-attentif-anime.webp')
  })

  it('une lecture seulement interrompue garde la vidéo', async () => {
    lecture(refus('AbortError'))
    const { container } = render(<HibouFond />)
    await attendre()
    expect(container.querySelector('video')).not.toBeNull()
  })

  it('dans les exercices aussi, l’image animée remplace la vidéo refusée', async () => {
    lecture(refus('NotAllowedError'))
    const rond = creerHibou('jubile')
    await attendre()
    expect(rond.querySelector('video')).toBeNull()
    // L'image fixe reste dessous : le hibou ne disparaît pas si l'image animée ne se charge pas.
    expect([...rond.querySelectorAll('img')].map((i) => i.getAttribute('src')))
      .toEqual(['/hibou/humeur-jubile.jpg', '/hibou/humeur-jubile-anime.webp'])
  })

  it('les images animées existent et restent légères', () => {
    for (const f of ['hibou/hibou', 'hibou/hibou-fond', 'hibou/humeur-attentif', 'hibou/humeur-jubile', 'hibou/humeur-encourage', 'fonds/sciences-physiques']) {
      const chemin = resolve(process.cwd(), 'public', `${f}-anime.webp`)
      expect(existsSync(chemin), f).toBe(true)
      expect(statSync(chemin).size, f).toBeLessThan(600_000)
    }
  })
})
