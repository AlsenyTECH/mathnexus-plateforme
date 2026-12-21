/// <reference types="node" />
import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { Vide } from '../composants/communs'
import { HibouCoin, HibouFond } from '../composants/Hibou'
import { CadreNexus } from '../composants/Nexus'
import { choisirClip, coinPermis } from '../hibou'
import { Felicitations } from '../pages/Tableaux'

/** Lot 35 : le hibou en grand (fond de la connexion et des bandeaux), le hibou du coin, le ciel animé partout. */
const lire = (chemin: string) => readFileSync(resolve(process.cwd(), chemin), 'utf8')
const largeur = (px: number) => Object.defineProperty(window, 'innerWidth', { value: px, configurable: true })

afterEach(() => largeur(1024))

describe('lot 35 : le hibou en grand', () => {
  it('le grand clip va aux écrans larges, le petit au téléphone et à la 3G', () => {
    expect(choisirClip({ largeur: 1366 })).toBe('grand')
    expect(choisirClip({ largeur: 1366, reseau: '4g' })).toBe('grand')
    expect(choisirClip({ largeur: 1366, reseau: '3g' })).toBe('petit')
    expect(choisirClip({ largeur: 760 })).toBe('petit')
    expect(choisirClip({ largeur: 390, reseau: '4g' })).toBe('petit')
  })

  it('en fond, l’image fixe est toujours là et tout le fond est décoratif', () => {
    largeur(1366)
    const { container } = render(<HibouFond />)
    const fond = container.querySelector('.hibou-fond')!
    expect(fond.getAttribute('aria-hidden')).toBe('true')
    const image = fond.querySelector('img')!
    expect(image.getAttribute('src')).toBe('/hibou/hibou-fond.jpg')
    expect(image.getAttribute('alt')).toBe('')
    const video = fond.querySelector('video')
    if (video) expect(video.muted || video.hasAttribute('muted')).toBe(true)
  })

  it('sur téléphone, le fond prend les petits fichiers', () => {
    largeur(390)
    const { container } = render(<HibouFond />)
    expect(container.querySelector('.hibou-fond img')!.getAttribute('src')).toBe('/hibou/hibou-fond-petit.jpg')
  })

  it('les fichiers du grand hibou restent légers et le service worker garde ses images', () => {
    const limites = [
      ['hibou-fond.webm', 250_000], ['hibou-fond.mp4', 300_000], ['hibou-fond.jpg', 80_000],
      ['hibou-fond-petit.webm', 100_000], ['hibou-fond-petit.mp4', 100_000], ['hibou-fond-petit.jpg', 40_000],
    ] as const
    for (const [fichier, max] of limites) {
      const chemin = resolve(process.cwd(), 'public/hibou', fichier)
      expect(existsSync(chemin), fichier).toBe(true)
      expect(statSync(chemin).size, fichier).toBeLessThan(max)
    }
    expect(lire('src/composants/Hibou.tsx')).not.toMatch(/https?:\/\//)
    expect(lire('public/sw.js')).toContain('/hibou/hibou-fond.jpg')
  })

  it('à la connexion, le hibou est le fond de toute la page et le formulaire est au centre ; l’inscription garde la constellation', () => {
    const connexion = render(<MemoryRouter><CadreNexus scene="hibou" parole="Content de te revoir."><p>formulaire</p></CadreNexus></MemoryRouter>)
    const page = connexion.container.querySelector('.nexus.nexus-plein')!
    expect(page.querySelector(':scope > .hibou-fond')).toBeTruthy()            // le fond est celui de la page, pas d'un panneau
    expect(page.querySelector('.nexus-scene')).toBeNull()                      // plus de moitié d'écran réservée à la scène
    expect(page.querySelector(':scope > main#contenu .nexus-formulaire')!.textContent).toBe('formulaire')
    const css = lire('src/style/refonte.css')
    expect(css).toMatch(/\.nexus-plein > \.nexus-cote\{[^}]*place-items:center/)   // la carte au milieu de l'écran
    expect(connexion.container.querySelector('.constellation')).toBeNull()
    expect(screen.getByText('Content de te revoir.')).toBeTruthy()
    connexion.unmount()
    const inscription = render(<MemoryRouter><CadreNexus><p>formulaire</p></CadreNexus></MemoryRouter>)
    expect(inscription.container.querySelector('.constellation')).toBeTruthy()
    expect(inscription.container.querySelector('.hibou-fond')).toBeNull()
  })
})

describe('lot 35 : le hibou du coin (ordinateur)', () => {
  const liens = [{ vers: '/classe/g1', libelle: 'Accueil' }, { vers: '/classe/g1/carnet', libelle: "Carnet d'erreurs" }]

  it('n’existe que sur un écran large', () => {
    expect(coinPermis(1101)).toBe(true)
    expect(coinPermis(1100)).toBe(false)
    largeur(390)
    const { container } = render(<MemoryRouter><HibouCoin liens={liens} /></MemoryRouter>)
    expect(container.querySelector('.hibou-coin')).toBeNull()
  })

  it('s’ouvre au clic sur les raccourcis de l’espace et se ferme avec Échap', () => {
    largeur(1366)
    render(<MemoryRouter><HibouCoin liens={liens} /></MemoryRouter>)
    const bouton = screen.getByRole('button', { name: /hibou/i })
    expect(bouton.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('link', { name: 'Accueil' })).toBeNull()
    fireEvent.click(bouton)
    expect(bouton.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('link', { name: 'Accueil' }).getAttribute('href')).toBe('/classe/g1')
    expect(screen.getByRole('link', { name: "Carnet d'erreurs" })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(bouton.getAttribute('aria-expanded')).toBe('false')
  })
})

describe('lot 35 : écrans vides, félicitations, ciel animé', () => {
  it('un écran vide peut montrer le hibou, en image décorative', () => {
    const { container } = render(<Vide titre="Rien à revoir aujourd'hui" hibou />)
    const image = container.querySelector('.vide img')!
    expect(image.getAttribute('src')).toBe('/hibou/hibou.jpg')
    expect(image.getAttribute('alt')).toBe('')
    expect(render(<Vide titre="Aucun élève" />).container.querySelector('img')).toBeNull()
  })

  it('les félicitations restent annoncées et montrent le hibou', () => {
    const { container } = render(<Felicitations liste={[{ type: 'objectif', texte: 'Objectif de la semaine atteint.' }]} />)
    const encart = container.querySelector('[role="status"]')!
    expect(encart.textContent).toContain('Objectif de la semaine atteint.')
    expect(encart.querySelector('.hibou-fond')).toBeTruthy()
    expect(render(<Felicitations liste={[]} />).container.querySelector('[role="status"]')).toBeNull()
  })

  it('rien ne bouge avec « Réduire les animations » : chaque animation du lot est dans no-preference', () => {
    const css = lire('src/style/refonte.css')
    const lot = css.slice(css.indexOf('lot 35'))
    expect(lot).toContain('@keyframes ciel-derive')
    const hors = lot.replace(/@media \(prefers-reduced-motion: no-preference\)\{[\s\S]*?\n\}/g, '')
    expect(hors).not.toMatch(/animation\s*:/)
  })
})

describe('lot 35 : relecture des pages prof et admin', () => {
  // Contraste WCAG entre deux couleurs « #rrggbb ».
  const lum = (h: string) => {
    const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
  }
  const contraste = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)

  it('le texte coloré des étapes de publication est lisible le jour et le soir (AA, 4,5)', () => {
    const css = lire('src/style/refonte.css')
    const jour = css.match(/:root\{(--etape-texte-0:[^}]+)\}/)![1]
    const soir = css.match(/:root\[data-theme="dark"\]\{(--etape-texte-0:[^}]+)\}/)![1]
    const couleurs = (bloc: string) => [...bloc.matchAll(/#[0-9a-f]{6}/g)].map((m) => m[0])
    expect(couleurs(jour)).toHaveLength(4)
    expect(couleurs(soir)).toHaveLength(4)
    for (const c of couleurs(jour)) expect(contraste(c, '#ffffff'), `jour ${c}`).toBeGreaterThanOrEqual(4.5)
    for (const c of couleurs(soir)) expect(contraste(c, '#1d2540'), `soir ${c}`).toBeGreaterThanOrEqual(4.5)
    // le même bloc sert au réglage « Soir » et au thème automatique du téléphone
    expect(css).toContain(`:root:not([data-theme="light"]){${soir}}`)
    // plus de couleur écrite en dur sur ces textes
    expect(lire('src/pages/Admin.tsx')).not.toMatch(/etat-publication" style=\{\{ color: COULEURS/)
  })

  it('le bouton WhatsApp prend un vert du thème (l’ancien #128c45 n’atteignait pas 4,5)', () => {
    expect(contraste('#128c45', '#ffffff')).toBeLessThan(4.5)
    const css = lire('src/index.css')
    expect(css).toMatch(/\.btn\.whatsapp[^{]*\{[^}]*color: var\(--prof\)/)
    const theme = lire('src/style/theme.css')
    const [jour, soir] = [...theme.matchAll(/--prof:(#[0-9a-f]{6})/g)].map((m) => m[1])
    expect(contraste(jour, '#ffffff')).toBeGreaterThanOrEqual(4.5)
    expect(contraste(soir, '#1d2540')).toBeGreaterThanOrEqual(4.5)
  })

  it('sur téléphone, un tableau large défile dans son cadre sans élargir la page', () => {
    expect(lire('src/style/refonte.css')).toMatch(/\.pile > \*\{min-width:0\}/)
  })
})

describe('lot 35 : le retour en arrière est un vrai bouton', () => {
  it('le bouton porte son libellé ; en version compacte, il garde un nom pour les lecteurs d’écran', async () => {
    const { Retour } = await import('../composants/communs')
    render(<MemoryRouter><Retour vers="/classe/g1/etude-de-fonction" libelle="Retour au chapitre" /></MemoryRouter>)
    const lien = screen.getByRole('link', { name: 'Retour au chapitre' })
    expect(lien.getAttribute('href')).toBe('/classe/g1/etude-de-fonction')
    expect(lien.className).toBe('retour')
    const compact = render(<MemoryRouter><Retour compact vers="/classe/g1" libelle="Retour à ma classe" /></MemoryRouter>)
    expect(compact.getByRole('link', { name: 'Retour à ma classe' }).textContent).toBe('')
  })

  it('le lecteur ramène au chapitre, et plus aucune page n’utilise la ligne « ← Ma classe »', () => {
    const lecteur = lire('src/pages/Eleve.tsx')
    expect(lecteur).toContain('<Retour vers={`/classe/${groupe}/${slug}${q}`} libelle="Retour au chapitre" />')
    for (const page of ['src/pages/Eleve.tsx', 'src/pages/Devoirs.tsx', 'src/pages/Suivi.tsx']) expect(lire(page), page).not.toContain('← Ma classe')
    expect(lire('src/style/refonte.css')).toMatch(/\.retour\{[^}]*min-height:44px/)
  })
})

describe('lot 35 : se repérer dans un parcours', () => {
  it('le lecteur offre les trois liens du menu (accueil, cours, carnet), sauf en vue élève du prof', async () => {
    const { liensPour } = await import('../navigation')
    const liens = liensPour('eleve', '/classe/g1')
    expect(liens.map((l) => l.vers)).toEqual(['/classe/g1/tableau', '/classe/g1', '/classe/g1/carnet'])
    const lecteur = lire('src/pages/Eleve.tsx')
    expect(lecteur).toContain('className="side-raccourcis" aria-label="Aller ailleurs"')
    expect(lecteur).toMatch(/\{!vue\.eleve && \(\s*<nav className="side-raccourcis"/)
  })

  it('le premier lien de chaque fil d’Ariane est un bouton de 44 px, pas une petite ligne', () => {
    const css = lire('src/style/refonte.css')
    expect(css).toMatch(/\.fil > a:first-child\{[^}]*min-height:44px/)
    expect(css).toMatch(/\.side-raccourcis a\{[^}]*min-height:56px/)
  })
})
