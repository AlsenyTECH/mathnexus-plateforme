/// <reference types="node" />
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Utilisateur } from '../api/types'
import { HibouCoin } from '../composants/Hibou'
import { appliquerPreferences, lirePreferences, THEMES } from '../preferences'
import { contraste, jetonsDe, NOMS_JETONS, PALETTES } from '../themes'

/** Lot 39 : la galerie de thèmes, la page « Mon profil » et le panneau du hibou qui se ferme au clic ailleurs. */
const largeur = (px: number) => Object.defineProperty(window, 'innerWidth', { value: px, configurable: true })
afterEach(() => { largeur(1024); localStorage.clear(); document.documentElement.removeAttribute('style') })

// Chaque texte contre le fond où il est posé (WCAG AA : 4,5:1 ; le texte courant vise 7:1).
const PAIRES: [string, string, number][] = [
  ['ink', 'paper', 7], ['ink', 'surface', 7], ['muted', 'paper', 4.5], ['muted', 'surface', 4.5],
  ['pen', 'surface', 4.5], ['pen', 'paper', 4.5], ['pen-fonce', 'pen-bg', 4.5], ['btn-fg', 'pen', 4.5],
  ['prof', 'surface', 4.5], ['prof', 'prof-bg', 4.5], ['rouge', 'surface', 4.5], ['rouge', 'rouge-bg', 4.5],
  ['accent', 'surface', 4.5], ['accent', 'accent-bg', 4.5],
  ['lateral-texte', 'lateral-fond', 4.5], ['lateral-discret', 'lateral-fond', 4.5], ['lateral-actif-texte', 'lateral-actif', 4.5],
  ['etape-texte-0', 'surface', 4.5], ['etape-texte-1', 'surface', 4.5], ['etape-texte-2', 'surface', 4.5], ['etape-texte-3', 'surface', 4.5],
]

describe('lot 39 : galerie de thèmes', () => {
  it('au moins dix thèmes, presque tous sombres, dont un vrai noir', () => {
    expect(PALETTES.length).toBeGreaterThanOrEqual(10)
    expect(PALETTES.filter((p) => p.base === 'sombre').length).toBeGreaterThanOrEqual(10)
    expect(PALETTES.find((p) => p.id === 'noir')!.fiche.fond).toBe('#000000')
    expect(new Set(PALETTES.map((p) => p.id)).size).toBe(PALETTES.length)
    // Le menu propose Auto, Jour, Nuit du Sahel, puis chaque thème de la galerie.
    expect(THEMES.map((t) => t.id)).toEqual(['auto', 'clair', 'sombre', ...PALETTES.map((p) => p.id)])
  })

  for (const p of PALETTES) {
    it(`« ${p.nom} » : chaque texte est lisible sur son fond`, () => {
      const t = jetonsDe(p)
      for (const [texte, fond, seuil] of PAIRES) {
        expect(contraste(t[texte], t[fond]), `${p.id} : --${texte} sur --${fond}`).toBeGreaterThanOrEqual(seuil)
      }
      for (const ciel of [t['ciel-1'], t['ciel-2']]) {
        expect(contraste('#f1f4fa', ciel), `${p.id} : texte des bandeaux sur ${ciel}`).toBeGreaterThanOrEqual(4.5)
        expect(contraste('#ffd27a', ciel), `${p.id} : formule dorée des bandeaux sur ${ciel}`).toBeGreaterThanOrEqual(4.5)
      }
    })
  }

  it('choisir un thème pose sa base et ses couleurs ; revenir à « Jour » les retire toutes', () => {
    const racine = document.documentElement
    appliquerPreferences({ theme: 'moka', taille: 'normal' })
    expect(racine.dataset.theme).toBe('dark')
    expect(racine.dataset.palette).toBe('moka')
    expect(racine.style.getPropertyValue('--paper')).toBe('#181825')
    appliquerPreferences({ theme: 'aube', taille: 'normal' })
    expect(racine.dataset.theme).toBe('light')
    appliquerPreferences({ theme: 'clair', taille: 'normal' })
    expect(racine.dataset.palette).toBeUndefined()
    for (const n of NOMS_JETONS) expect(racine.style.getPropertyValue(`--${n}`), n).toBe('')
  })

  it('un thème enregistré revient à la visite suivante ; un nom inconnu retombe sur « Auto »', () => {
    localStorage.setItem('mathnexus:affichage', JSON.stringify({ theme: 'tokyo', taille: 'grand' }))
    expect(lirePreferences()).toEqual({ theme: 'tokyo', taille: 'grand' })
    localStorage.setItem('mathnexus:affichage', JSON.stringify({ theme: 'inconnu', taille: 'normal' }))
    expect(lirePreferences().theme).toBe('auto')
  })
})

describe('lot 39 : le hibou du coin', () => {
  it('son panneau se ferme par un clic ou un toucher ailleurs sur l’écran', () => {
    largeur(1366)
    render(<MemoryRouter><p>ailleurs</p><HibouCoin liens={[{ vers: '/classe/g1', libelle: 'Accueil' }]} /></MemoryRouter>)
    const bouton = screen.getByRole('button', { name: /hibou/i })
    fireEvent.click(bouton)
    expect(screen.getByRole('link', { name: 'Accueil' })).toBeTruthy()
    fireEvent.pointerDown(screen.getByRole('link', { name: 'Accueil' }))   // dans le panneau : il reste ouvert
    expect(bouton.getAttribute('aria-expanded')).toBe('true')
    fireEvent.pointerDown(screen.getByText('ailleurs'))
    expect(bouton.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('link', { name: 'Accueil' })).toBeNull()
  })
})

describe('lot 39 : « Mon profil »', () => {
  it('montre le compte en lecture seule, renvoie vers l’admin et change le mot de passe', async () => {
    const { Profil } = await import('../pages/Profil')
    const envoi = vi.fn().mockResolvedValue({ utilisateur: {}, destination: { type: 'groupe', groupe: 'g1' } })
    const client = await import('../api/client')
    vi.spyOn(client.api, 'post').mockImplementation(envoi)
    const u = { id: '1', prenom: 'Élève', nom: 'Essai', telephone: '+221770000000', email: '', statut: 'actif' as const, doit_changer_mot_de_passe: false,
      est_admin: false, classes_eleve: [{ id: 'g1', nom: 'Terminale S2' }], enseigne: false, totp_active: false, totp_requis: false } satisfies Utilisateur
    render(<MemoryRouter><Profil utilisateur={u} /></MemoryRouter>)
    expect(screen.getByText('Élève Essai')).toBeTruthy()
    expect(screen.getByText('+221 77 000 00 00')).toBeTruthy()
    expect(screen.getByText(/Terminale S2/)).toBeTruthy()
    expect(screen.getByText(/demande à l’administration/i)).toBeTruthy()
    expect(screen.queryByRole('textbox', { name: /nom/i })).toBeNull()      // rien d'autre ne se modifie ici

    fireEvent.change(screen.getByLabelText('Mot de passe actuel'), { target: { value: 'ancien-mot-2026' } })
    fireEvent.change(screen.getByLabelText('Nouveau mot de passe'), { target: { value: 'nouveau-mot-2027' } })
    fireEvent.change(screen.getByLabelText('Nouveau mot de passe, encore'), { target: { value: 'autre-chose-2027' } })
    fireEvent.click(screen.getByRole('button', { name: 'Changer mon mot de passe' }))
    expect(await screen.findByText(/ne sont pas les mêmes/)).toBeTruthy()
    expect(envoi).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Nouveau mot de passe, encore'), { target: { value: 'nouveau-mot-2027' } })
    fireEvent.click(screen.getByRole('button', { name: 'Changer mon mot de passe' }))
    await waitFor(() => expect(envoi).toHaveBeenCalledWith('moi/mot-de-passe/', { actuel: 'ancien-mot-2026', nouveau: 'nouveau-mot-2027' }))
    expect(await screen.findByText(/Mot de passe changé/)).toBeTruthy()
  })
})
