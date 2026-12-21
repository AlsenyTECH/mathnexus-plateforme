import { afterEach, describe, expect, it, vi } from 'vitest'
import { appliquerPreferences, enregistrerPreferences, lirePreferences } from '../preferences'

describe('lot 12 : préférences d’affichage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
    document.documentElement.removeAttribute('data-taille')
  })

  it('par défaut : thème du système, taille normale, rien posé', () => {
    expect(lirePreferences()).toEqual({ theme: 'auto', taille: 'normal' })
    appliquerPreferences(lirePreferences())
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
    expect(document.documentElement.hasAttribute('data-taille')).toBe(false)
  })

  it('garde le choix et le pose sur la page', () => {
    enregistrerPreferences({ theme: 'sombre', taille: 'grand' })
    expect(lirePreferences()).toEqual({ theme: 'sombre', taille: 'grand' })
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.dataset.taille).toBe('grand')
    enregistrerPreferences({ theme: 'clair', taille: 'normal' })
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(document.documentElement.hasAttribute('data-taille')).toBe(false)
  })

  it('ignore une valeur inconnue et un stockage indisponible', () => {
    localStorage.setItem('mathnexus:affichage', '{"theme":"violet-fluo","taille":"<script>"}')
    expect(lirePreferences()).toEqual({ theme: 'auto', taille: 'normal' })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqué') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqué') })
    expect(lirePreferences()).toEqual({ theme: 'auto', taille: 'normal' })
    expect(() => enregistrerPreferences({ theme: 'sombre', taille: 'petit' })).not.toThrow()
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
})
