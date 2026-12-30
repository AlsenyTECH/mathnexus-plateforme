/// <reference types="node" />
/** Lot 23 : logo MathNexus redessiné, pages de connexion et d'inscription avec la constellation des sciences. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as session from '../session'
import { Connexion, Inscription } from '../pages/Entree'
import { logoEnTexte } from '../composants/logo-traces'
import { POSITIONS, SCIENCES } from '../composants/constellation'

const lire = (chemin: string) => readFileSync(resolve(process.cwd(), chemin), 'utf8')

beforeEach(() => {
  vi.spyOn(session, 'useSession').mockReturnValue({
    chargement: false, expiree: false, session: null, rafraichir: vi.fn(), definir: vi.fn(), deconnecter: vi.fn(async () => {}),
  } as unknown as ReturnType<typeof session.useSession>)
})
afterEach(() => vi.restoreAllMocks())

function page(element: React.ReactElement) {
  return render(<MemoryRouter>{element}</MemoryRouter>)
}

describe('lot 23 : pages de connexion et d’inscription', () => {
  it('la connexion porte le nom MathNexus et garde son formulaire', () => {
    const { container } = page(<Connexion />)
    expect(screen.getByRole('heading', { level: 1, name: 'Content de te revoir' })).toBeTruthy()
    // Lot 40 : le logo et le nom d'abord, avant le formulaire (le hibou ne prend plus leur place).
    const enseigne = container.querySelector('.nexus-enseigne')!
    expect(enseigne.textContent).toBe('MathNexus')
    expect(enseigne.querySelector('.symbole-mathnexus')).toBeTruthy()
    expect(enseigne.compareDocumentPosition(container.querySelector('form')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByLabelText('Téléphone ou identifiant')).toBeTruthy()
    expect(screen.getByLabelText('Mot de passe')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Entrer' })).toBeTruthy()
    expect(container.querySelector('main#contenu')).toBeTruthy()          // lien d'évitement et repère
  })

  it('l’inscription porte le nom MathNexus', () => {
    page(<Inscription />)
    expect(screen.getByRole('heading', { level: 1, name: 'Créer mon compte MathNexus' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Créer mon compte' })).toBeTruthy()
  })

  // Lot 35 : la connexion montre le hibou en grand ; la constellation reste la scène de l'inscription.
  it('la constellation relie les mathématiques aux huit sciences, et reste cachée aux lecteurs d’écran', () => {
    const { container } = page(<Inscription />)
    const dessin = container.querySelector('svg.constellation')!
    expect(dessin.getAttribute('aria-hidden')).toBe('true')
    const noms = [...dessin.querySelectorAll('.nexus-nom')].map((t) => t.textContent)
    expect(noms).toEqual(['Physique', 'Chimie', 'Biologie', 'Médecine', 'Économie', 'Informatique', 'Cryptographie', 'Astronomie'])
    expect(dessin.querySelectorAll('.nexus-impulsion')).toHaveLength(8)
    expect(dessin.querySelectorAll('.nexus-formule')).toHaveLength(8)
    expect(dessin.querySelector('.symbole-mathnexus')).toBeTruthy()   // le logo au centre
    // chaque science attend son tour : --i = 0…7
    const tours = [...dessin.querySelectorAll<SVGGElement>('.nexus-science')].map((g) => g.style.getPropertyValue('--i'))
    expect(tours).toEqual(['0', '1', '2', '3', '4', '5', '6', '7'])
  })

  it('les sciences restent dans le dessin (marge pour les noms)', () => {
    expect(SCIENCES).toHaveLength(8)
    for (const { x, y } of POSITIONS) {
      expect(x).toBeGreaterThanOrEqual(100); expect(x).toBeLessThanOrEqual(700)
      expect(y).toBeGreaterThanOrEqual(110); expect(y).toBeLessThanOrEqual(690)
    }
  })

  it('l’animation respecte « Réduire les animations » et dure une boucle de 8 × 3 s', () => {
    const css = lire('src/style/nexus.css')
    const animee = css.indexOf('@media (prefers-reduced-motion: no-preference)')
    expect(animee).toBeGreaterThan(-1)
    // aucune animation déclarée hors du bloc « no-preference » (les @keyframes seuls ne font rien)
    const avant = css.slice(0, animee)
    expect(avant).not.toMatch(/[{;]\s*animation(-name)?\s*:/)
    expect(css).toContain('animation-duration:24s')
    expect(css).toContain('calc(var(--i) * 3s)')
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
  })
})

describe('lot 23 : logo', () => {
  it('public/logo.svg et public/favicon.svg sont le logo du composant', () => {
    expect(lire('public/logo.svg')).toBe(logoEnTexte())
    expect(lire('public/favicon.svg')).toBe(logoEnTexte())
  })

  it('les fichiers du logo ne contiennent ni script ni lien externe', () => {
    for (const f of ['public/logo.svg', 'public/favicon.svg']) {
      const svg = lire(f)
      expect(svg).not.toMatch(/<script|on[a-z]+=|javascript:|href=/i)
    }
  })

  it('les icônes de l’application ont la bonne taille', () => {
    for (const t of [192, 512]) {
      const png = readFileSync(resolve(process.cwd(), `public/icone-${t}.png`))
      expect(png.subarray(1, 4).toString('latin1')).toBe('PNG')
      expect(png.readUInt32BE(16)).toBe(t)   // largeur (en-tête IHDR)
      expect(png.readUInt32BE(20)).toBe(t)   // hauteur
    }
  })
})
