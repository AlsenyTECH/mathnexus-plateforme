/// <reference types="node" />
import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { FondMatiere } from '../composants/FondMatiere'
import { fondVideo, FONDS_VIDEO } from '../fonds'

/** Lot 36 : de vraies vidéos en fond des bandeaux, par matière ; une matière sans vidéo garde son dessin animé. */
const lire = (chemin: string) => readFileSync(resolve(process.cwd(), chemin), 'utf8')
const largeur = (px: number) => Object.defineProperty(window, 'innerWidth', { value: px, configurable: true })
afterEach(() => largeur(1024))

describe('lot 36 : fonds vidéo par matière', () => {
  it('une matière trouve sa vidéo par son nom, sans accents ni majuscules ; les autres n’en ont pas', () => {
    expect(fondVideo('Sciences physiques')).toBe('sciences-physiques')
    expect(fondVideo('Physique-Chimie')).toBe('sciences-physiques')
    expect(fondVideo('PHYSIQUE')).toBe('sciences-physiques')
    expect(fondVideo('Mathématiques')).toBe('mathematiques')
    expect(fondVideo('Maths')).toBe('mathematiques')
    expect(fondVideo('Informatique')).toBe('informatique')
    expect(fondVideo('Réseaux et sécurité')).toBe('reseaux-securite')
    expect(fondVideo('Réseau et sécurité')).toBe('reseaux-securite')
    expect(fondVideo('Histoire')).toBeNull()
    expect(fondVideo('')).toBeNull()
  })

  it('chaque vidéo déclarée a ses six fichiers, légers pour la 3G', () => {
    const limites = [['.webm', 400_000], ['.mp4', 500_000], ['.jpg', 110_000], ['-petit.webm', 130_000], ['-petit.mp4', 150_000], ['-petit.jpg', 45_000]] as const
    for (const nom of new Set(FONDS_VIDEO.map((f) => f.fichier))) for (const [fin, max] of limites) {
      const chemin = resolve(process.cwd(), 'public/fonds', nom + fin)
      expect(existsSync(chemin), nom + fin).toBe(true)
      expect(statSync(chemin).size, nom + fin).toBeLessThan(max)
    }
  })

  it('les quatre matières de la plateforme ont leur vidéo (suite du lot 36, 29/12)', () => {
    expect(FONDS_VIDEO.map((f) => f.fichier).sort()).toEqual(['informatique', 'mathematiques', 'reseaux-securite', 'sciences-physiques'])
  })

  it('chaque vidéo déclarée a son image animée (lot 45), quand le téléphone refuse la vidéo', () => {
    for (const { fichier } of FONDS_VIDEO) {
      const chemin = resolve(process.cwd(), 'public/fonds', `${fichier}-anime.webp`)
      expect(existsSync(chemin), fichier).toBe(true)
      expect(statSync(chemin).size, fichier).toBeLessThan(600_000)
    }
  })

  it('le bandeau montre la vidéo de la matière (image fixe toujours là, décorative), sinon le dessin', () => {
    largeur(1366)
    const avec = render(<FondMatiere matiere="Sciences physiques"><svg className="illustration" /></FondMatiere>)
    const fond = avec.container.querySelector('.banniere-dessin.banniere-video')!
    expect(fond.getAttribute('aria-hidden')).toBe('true')
    expect(fond.querySelector('img')!.getAttribute('src')).toBe('/fonds/sciences-physiques.jpg')
    expect(fond.querySelector('img')!.getAttribute('alt')).toBe('')
    expect(avec.container.querySelector('.illustration')).toBeNull()
    const sans = render(<FondMatiere matiere="Histoire"><svg className="illustration" /></FondMatiere>)
    expect(sans.container.querySelector('.banniere-video')).toBeNull()
    expect(sans.container.querySelector('.banniere-dessin .illustration')).toBeTruthy()
  })

  it('sur téléphone, le bandeau prend les petits fichiers', () => {
    largeur(390)
    const { container } = render(<FondMatiere matiere="Sciences physiques"><svg /></FondMatiere>)
    expect(container.querySelector('.banniere-video img')!.getAttribute('src')).toBe('/fonds/sciences-physiques-petit.jpg')
  })

  it('aucune adresse externe, et le service worker garde les images des fonds', () => {
    expect(lire('src/composants/FondMatiere.tsx')).not.toMatch(/https?:\/\//)
    expect(lire('src/fonds.ts')).not.toMatch(/https?:\/\//)
    expect(lire('public/sw.js')).toContain("/fonds/")
  })
})
