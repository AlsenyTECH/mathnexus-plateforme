/// <reference types="node" />
import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { Hibou } from '../composants/Hibou'
import { videoPermise } from '../hibou'
import { choisirIllustration, Illustration, LigneLien, LIENS, NOMS_ILLUSTRATIONS } from '../illustrations'
import { choisirDuTour, compteurVisite } from '../lienDuJour'

/** Refonte visuelle (lots 31 à 34) : le hibou, les scènes animées, le lien maths-sciences, les tailles d'écran. */
const lire = (chemin: string) => readFileSync(resolve(process.cwd(), chemin), 'utf8')

describe('lot 34 : le hibou', () => {
  it('le clip ne joue ni avec « Réduire les animations », ni en économie de données, ni en 2G', () => {
    expect(videoPermise({ animationsReduites: false, economie: false })).toBe(true)
    expect(videoPermise({ animationsReduites: false, economie: false, reseau: '3g' })).toBe(true)
    expect(videoPermise({ animationsReduites: true, economie: false, reseau: '4g' })).toBe(false)
    expect(videoPermise({ animationsReduites: false, economie: true, reseau: '4g' })).toBe(false)
    expect(videoPermise({ animationsReduites: false, economie: false, reseau: '2g' })).toBe(false)
    expect(videoPermise({ animationsReduites: false, economie: false, reseau: 'slow-2g' })).toBe(false)
  })

  it('l’image fixe est toujours là, décorative, et la phrase est du vrai texte', () => {
    const { container } = render(<Hibou parole="Content de te revoir." />)
    const image = container.querySelector('img')!
    expect(image.getAttribute('src')).toBe('/hibou/hibou.jpg')
    expect(image.getAttribute('alt')).toBe('')
    expect(screen.getByText('Content de te revoir.')).toBeTruthy()
    const video = container.querySelector('video')
    if (video) {
      expect(video.muted || video.hasAttribute('muted')).toBe(true)
      expect(video.getAttribute('aria-hidden')).toBe('true')
    }
  })

  it('les fichiers du hibou restent légers pour la 3G (clip < 150 Ko, image < 60 Ko) et sans adresse externe', () => {
    for (const [fichier, max] of [['hibou.webm', 150_000], ['hibou.mp4', 150_000], ['hibou.jpg', 60_000]] as const) {
      const chemin = resolve(process.cwd(), 'public/hibou', fichier)
      expect(existsSync(chemin), fichier).toBe(true)
      expect(statSync(chemin).size, fichier).toBeLessThan(max)
    }
    expect(lire('src/composants/Hibou.tsx')).not.toMatch(/https?:\/\//)
  })
})

describe('lot 33 : scènes animées et lien maths-sciences', () => {
  it('un chapitre de sciences trouve sa scène, avant les dessins généraux', () => {
    expect(choisirIllustration({ slug: 'p-1', titre: 'Gravitation universelle' })).toBe('gravitation')
    expect(choisirIllustration({ slug: 'p-2', titre: "Mouvement d'un satellite" })).toBe('gravitation')
    expect(choisirIllustration({ slug: 'p-3', titre: 'Oscillations mécaniques' })).toBe('oscillations')
    expect(choisirIllustration({ slug: 'p-4', titre: 'La division cellulaire' })).toBe('division')
    expect(choisirIllustration({ slug: 'p-5', titre: 'Décroissance radioactive' })).toBe('radioactivite')
    expect(choisirIllustration({ slug: 'p-6', titre: 'Cinématique du point' })).toBe('cinematique')
  })

  it('chaque dessin a son lien : une phrase et une formule', () => {
    for (const nom of NOMS_ILLUSTRATIONS) {
      const l = LIENS[nom]
      expect(l, nom).toBeTruthy()
      expect(l.phrase.length, nom).toBeGreaterThan(5)
      expect(l.formule.length, nom).toBeGreaterThan(2)
      if (l.sens === 'sert') expect(l.domaine, nom).toBeTruthy()
    }
  })

  it('la ligne du lien dit dans quel sens va le lien', () => {
    const { unmount } = render(<LigneLien nom="gravitation" />)
    expect(screen.getByText(/Les maths derrière : une force en inverse du carré de la distance/)).toBeTruthy()
    expect(screen.getByText('F = G·m₁m₂ / r²')).toBeTruthy()
    unmount()
    render(<LigneLien nom="complexes" />)
    expect(screen.getByText(/Ça sert en électricité/)).toBeTruthy()
  })

  it('les scènes se dessinent et portent leurs classes d’animation', () => {
    const classes = { gravitation: 'sc-orbite', oscillations: 'sc-balance', division: 'sc-pulse', radioactivite: 'sc-fuite' } as const
    for (const [nom, classe] of Object.entries(classes)) {
      const { container, unmount } = render(<Illustration nom={nom as keyof typeof classes} couleur="#2a4a86" />)
      expect(container.querySelector(`.${classe}`), nom).toBeTruthy()
      unmount()
    }
  })

  it('les animations des scènes ne tournent que si le système les permet', () => {
    const css = lire('src/style/refonte.css')
    const dehors = css.replace(/@media \(prefers-reduced-motion: no-preference\)\{[\s\S]*?\n\}/, '')
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\)\{\s*\.sc-orbite\{animation/)
    expect(dehors).not.toMatch(/\.sc-[a-z]+\{animation:/)
  })
})

describe('lot 33 : le lien du jour change à chaque visite', () => {
  beforeEach(() => localStorage.clear())

  it('le compteur avance d’une visite à l’autre et la liste est parcourue en rond', () => {
    const a = compteurVisite()
    const b = compteurVisite()
    expect(b).toBe(a + 1)
    const liste = ['maths', 'physique', 'svt']
    expect(choisirDuTour(liste, 0)).toBe('maths')
    expect(choisirDuTour(liste, 4)).toBe('physique')
    expect(choisirDuTour(liste, a)).not.toBe(choisirDuTour(liste, b))
    expect(choisirDuTour([], 3)).toBeUndefined()
  })
})

describe('lot 32 : trois seuils d’écran', () => {
  const coquille = lire('src/style/coquille.css')
  const refonte = lire('src/style/refonte.css')

  it('le tiroir et les onglets du bas sont réservés au téléphone (760 px)', () => {
    expect(coquille).toMatch(/@media \(max-width: 760px\)\{\s*\.lateral\{position:fixed/)
    expect(coquille).not.toContain('max-width: 960px')
  })

  it('la tablette a sa colonne d’icônes et le grand écran son contenu élargi', () => {
    expect(refonte).toMatch(/@media \(min-width: 761px\) and \(max-width: 1100px\)\{\s*\.lateral\{flex-basis:var\(--rail\)/)
    expect(refonte).toMatch(/@media \(min-width: 1500px\)\{\s*\.coquille-contenu\{max-width:1480px\}/)
  })

  it('sur téléphone, un tableau trop large défile dans son cadre', () => {
    expect(refonte).toMatch(/@media \(max-width: 760px\)\{\s*\.coquille-contenu table\{display:block;max-width:100%;overflow-x:auto/)
  })
})

describe('lot 31 : la barre latérale suit le jour et le soir', () => {
  it('le soir, le texte de la barre reste lisible sur son fond', () => {
    const css = lire('src/style/coquille.css')
    const soir = /:root\[data-theme="dark"\]\{([^}]*)\}/.exec(css)![1]
    const v = (nom: string) => new RegExp(`--${nom}:(#[0-9a-fA-F]{6})`).exec(soir)![1]
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const contraste = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
    for (const fond of ['lateral-fond', 'lateral-fond-2']) {
      expect(contraste(v('lateral-texte'), v(fond))).toBeGreaterThanOrEqual(7)
      expect(contraste(v('lateral-discret'), v(fond))).toBeGreaterThanOrEqual(4.5)
    }
    expect(contraste(v('lateral-actif-texte'), v('lateral-actif'))).toBeGreaterThanOrEqual(4.5)
  })
})
