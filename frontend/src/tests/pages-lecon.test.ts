/// <reference types="node" />
/** Lot 42 : la découpe d'une leçon en écrans. Les règles une par une, puis tous les paquets préchargés. */
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { decouper, montrerPage, pageDe } from '../lecteur/pages'

const long = 'Une phrase de cours assez longue pour compter. '.repeat(12)
const pagesDe = (html: string) => {
  const r = decouper(html)
  const racine = document.createElement('div')
  racine.innerHTML = r.html
  return { ...r, racine, contenu: r.pages.map((_, i) => Array.from(racine.children).filter((b) => (b as HTMLElement).dataset.page === String(i)).map((b) => b.tagName + (b.className ? `.${b.className}` : ''))) }
}

describe('lot 42 : découper une leçon', () => {
  it('un titre ouvre un écran ; un exercice garde son titre avec lui', () => {
    const r = pagesDe(`<p>${long}</p><h3>L’idée</h3><p>${long}</p><h3 class="exos-h">À toi de jouer</h3><article class="exo">1</article><article class="exo">2</article>`)
    expect(r.contenu).toEqual([['P'], ['H3', 'P'], ['H3.exos-h', 'ARTICLE.exo'], ['ARTICLE.exo']])
    expect(r.pages.map((p) => p.type)).toEqual(['comprendre', 'comprendre', 'à toi', 'à toi'])
  })
  it('ne coupe jamais après une phrase qui annonce', () => {
    const r = pagesDe(`<h3>A</h3><p>${long}${long}</p><p>${long} On retient donc :</p><div class="retenir">x</div>`)
    const i = r.contenu.findIndex((p) => p.includes('DIV.retenir'))
    expect(r.contenu[i].length).toBeGreaterThan(1)
  })
  it('une phrase qui annonce un exercice part avec lui', () => {
    const r = pagesDe(`<h3>A</h3><p>${long}</p><p>Essaie :</p><div class="exo">1</div>`)
    expect(r.contenu).toEqual([['H3', 'P'], ['P', 'DIV.exo']])
  })
  it('un petit reste rejoint son voisin ; une leçon courte tient en un écran', () => {
    expect(pagesDe('<p class="objectif">Savoir faire.</p><p>Court.</p>').pages).toHaveLength(1)
    expect(pagesDe(`<div class="exo">${long}</div><p class="note">Petit mot.</p>`).pages).toHaveLength(1)
  })
  it('repère les tests, montre un écran à la fois et retrouve l’écran d’une ancre', () => {
    const r = pagesDe(`<h3>A</h3><p id="ici">${long}</p><h3>B</h3><div data-composant="evaluation" data-cle="t1"></div>`)
    expect(r.pages[1]).toEqual({ type: 'le test', tests: ['t1'] })
    montrerPage(r.racine, 1)
    expect(r.racine.querySelectorAll('[data-hors-ecran]')).toHaveLength(2)
    // Un composant qui réécrit sa classe (exercice, évaluation) reste caché.
    ;(r.racine.children[0] as HTMLElement).className = 'exercice'
    expect(r.racine.querySelectorAll('[data-hors-ecran]')).toHaveLength(2)
    expect(pageDe(r.racine, r.racine.querySelector('#ici')!)).toBe(0)
    montrerPage(r.racine, null)
    expect(r.racine.querySelector('[data-hors-ecran]')).toBeNull()
  })
})

/** Lit un ZIP sans dépendance (entrées stockées ou compressées), assez pour nos paquets. */
function lireZip(chemin: string): Map<string, string> {
  const z = readFileSync(chemin)
  const fin = z.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]))
  let p = z.readUInt32LE(fin + 16)
  const fichiers = new Map<string, string>()
  for (let i = 0; i < z.readUInt16LE(fin + 10); i++) {
    const [methode, taille, n, e, c, local] = [z.readUInt16LE(p + 10), z.readUInt32LE(p + 20), z.readUInt16LE(p + 28), z.readUInt16LE(p + 30), z.readUInt16LE(p + 32), z.readUInt32LE(p + 42)]
    const nom = z.toString('utf8', p + 46, p + 46 + n)
    const debut = local + 30 + z.readUInt16LE(local + 26) + z.readUInt16LE(local + 28)
    const brut = z.subarray(debut, debut + taille)
    if (nom.endsWith('.html')) fichiers.set(nom, (methode ? inflateRawSync(brut) : brut).toString('utf8'))
    p += 46 + n + e + c
  }
  return fichiers
}

describe('lot 42 : toutes les leçons préchargées', () => {
  const dossier = resolve(process.cwd(), '../backend/contenus_initiaux')
  const nus = (h: string) => new DOMParser().parseFromString(h, 'text/html').body.textContent!.replace(/\s+/g, '')
  for (const f of readdirSync(dossier).filter((x) => x.endsWith('.zip'))) {
    it(f, () => {
      for (const [nom, html] of lireZip(resolve(dossier, f))) {
        const r = decouper(html)
        const racine = document.createElement('div')
        racine.innerHTML = r.html
        expect(nus(r.html), `${nom} : aucun texte perdu`).toBe(nus(html))
        const numeros = Array.from(racine.children).map((b) => Number((b as HTMLElement).dataset.page))
        expect(numeros.every(Number.isInteger), nom).toBe(true)
        expect(numeros, `${nom} : dans l'ordre`).toEqual([...numeros].sort((a, b) => a - b))
        expect(new Set(numeros).size, nom).toBe(r.pages.length)
        // Jamais un titre seul en bas d'écran.
        r.pages.forEach((_, i) => {
          const dernier = Array.from(racine.children).filter((b) => (b as HTMLElement).dataset.page === String(i)).at(-1)!
          expect(/^H[1-6]$/.test(dernier.tagName), `${nom}, écran ${i + 1} : finit par un titre « ${dernier.textContent} »`).toBe(false)
        })
      }
    })
  }
})
