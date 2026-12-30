/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cibleInterne } from '../lecteur/liens'
import { lireBareme } from '../utilitaires'

describe('lot 9 : finitions', () => {
  it('un lien du cours vers une autre étape du parcours reste dans la plateforme', () => {
    const cles = ['m3-tri-fusion', 'm3-tas']
    expect(cibleInterne('https://alsenytech.github.io/complexite/module-3.html#m3-tas', cles)).toBe('m3-tas')
    expect(cibleInterne('module-3.html#m3-tri-fusion', cles)).toBe('m3-tri-fusion')
    expect(cibleInterne('#m3-tas', cles)).toBeNull()                       // ancre dans la même page
    expect(cibleInterne('https://exemple.com/#inconnue', cles)).toBeNull()
    expect(cibleInterne('javascript:alert(1)#m3-tas', cles)).toBeNull()
  })

  it('le barème se saisit ligne par ligne : « intitulé ; points »', () => {
    expect(lireBareme('Question 1 ; 4\nQuestion 2 — argument ; 2,5\n\n')).toEqual([
      { intitule: 'Question 1', points: 4 }, { intitule: 'Question 2 — argument', points: 2.5 }])
    expect(() => lireBareme('Question 1 ; quatre')).toThrow(/ligne 1/)
  })

  it('le service worker ne met jamais l’API en cache, garde le reste pour le hors-ligne', () => {
    const code = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8')
    const ecouteurs: Record<string, (e: unknown) => void> = {}
    const self = { addEventListener: (n: string, f: (e: unknown) => void) => { ecouteurs[n] = f }, location: { origin: 'https://app.mathnexus.net' } }
    new Function('self', 'caches', 'fetch', code)(self, {}, () => {})
    const strategie = (self as unknown as { strategie: (u: string, mode: string, methode: string) => string }).strategie
    expect(strategie('https://app.mathnexus.net/api/moi/', 'cors', 'GET')).toBe('reseau')
    expect(strategie('https://app.mathnexus.net/api/devoirs/x/rendu/', 'cors', 'POST')).toBe('reseau')
    expect(strategie('https://app.mathnexus.net/assets/index-abc.js', 'cors', 'GET')).toBe('cache-d-abord')
    expect(strategie('https://app.mathnexus.net/classe/1', 'navigate', 'GET')).toBe('page')
    expect(strategie('https://app.mathnexus.net/python/cadre.html', 'navigate', 'GET')).toBe('reseau')
    expect(strategie('https://autre.site/x.js', 'cors', 'GET')).toBe('reseau')
    expect(Object.keys(ecouteurs).sort()).toEqual(['activate', 'fetch', 'install'])
  })

  it('le manifeste rend l’application installable', () => {
    const m = JSON.parse(readFileSync(resolve(process.cwd(), 'public/manifest.webmanifest'), 'utf8'))
    expect(m.display).toBe('standalone')
    expect(m.start_url).toBe('/')
    expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']))
  })
})
