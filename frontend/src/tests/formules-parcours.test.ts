/// <reference types="node" />
/**
 * Lot 24 : chaque formule des parcours préchargés (backend/contenus_initiaux/*.zip) passe dans KaTeX avec les
 * macros de la plateforme (lecteur/maths.ts). Les sites des parcours utilisaient MathJax et leurs propres macros
 * (\U{s} pour les unités, par exemple) : une macro oubliée s'affichait en rouge chez les élèves.
 *
 * Les paquets sont lus sans dépendance : un ZIP se lit par son répertoire central (fin du fichier), chaque fichier
 * est stocké tel quel ou compressé par « deflate » (node:zlib).
 */
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import katex from 'katex'
import { describe, expect, it } from 'vitest'
import { MACROS } from '../lecteur/maths'

const DOSSIER = resolve(process.cwd(), '../backend/contenus_initiaux')

/** Les fichiers d'une archive ZIP : nom → contenu. */
export function lireZip(octets: Buffer): Map<string, Buffer> {
  let fin = octets.length - 22
  while (fin >= 0 && octets.readUInt32LE(fin) !== 0x06054b50) fin--
  if (fin < 0) throw new Error('pas une archive ZIP')
  const nombre = octets.readUInt16LE(fin + 10)
  let p = octets.readUInt32LE(fin + 16)
  const fichiers = new Map<string, Buffer>()
  for (let i = 0; i < nombre; i++) {
    const methode = octets.readUInt16LE(p + 10)
    const taille = octets.readUInt32LE(p + 20)
    const lNom = octets.readUInt16LE(p + 28), lExtra = octets.readUInt16LE(p + 30), lCommentaire = octets.readUInt16LE(p + 32)
    const local = octets.readUInt32LE(p + 42)
    const nom = octets.subarray(p + 46, p + 46 + lNom).toString('utf8')
    const debut = local + 30 + octets.readUInt16LE(local + 26) + octets.readUInt16LE(local + 28)
    const brut = octets.subarray(debut, debut + taille)
    fichiers.set(nom, methode === 8 ? inflateRawSync(brut) : brut)
    p += 46 + lNom + lExtra + lCommentaire
  }
  return fichiers
}

const ENTITES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' }
const decoder = (t: string) => t.replace(/&(lt|gt|amp|quot|#39|nbsp);/g, (e) => ENTITES[e])

/** Les textes d'un fichier du paquet : le HTML tel quel (entités décodées), toutes les chaînes d'un JSON. */
function textes(nom: string, contenu: Buffer): string[] {
  const texte = contenu.toString('utf8')
  if (nom.endsWith('.html')) return [decoder(texte.replace(/<[^>]+>/g, ' '))]
  if (nom.endsWith('.json')) {
    const sortie: string[] = []
    const parcourir = (v: unknown): void => {
      if (typeof v === 'string') sortie.push(decoder(v.replace(/<[^>]+>/g, ' ')))
      else if (Array.isArray(v)) v.forEach(parcourir)
      else if (v && typeof v === 'object') Object.values(v).forEach(parcourir)
    }
    parcourir(JSON.parse(texte))
    return sortie
  }
  return []
}

export function formules(texte: string): { source: string; display: boolean }[] {
  const sortie: { source: string; display: boolean }[] = []
  for (const m of texte.matchAll(/\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g)) {
    sortie.push(m[1] !== undefined ? { source: m[1], display: true } : { source: m[2], display: false })
  }
  return sortie
}

const paquets = readdirSync(DOSSIER).filter((f) => f.endsWith('.zip')).sort()
let totalGeneral = 0

describe('lot 24 : les formules des parcours préchargés passent dans KaTeX', () => {
  it('il y a bien des paquets à lire', () => {
    expect(paquets.length).toBeGreaterThanOrEqual(13)
  })

  it.each(paquets)('%s', (paquet) => {
    const echecs: string[] = []
    let total = 0
    for (const [nom, contenu] of lireZip(readFileSync(resolve(DOSSIER, paquet)))) {
      for (const t of textes(nom, contenu)) {
        for (const { source, display } of formules(t)) {
          total++
          try {
            katex.renderToString(source, { macros: { ...MACROS }, throwOnError: true, displayMode: display, strict: 'ignore' })
          } catch (e) {
            echecs.push(`${nom} : ${source.trim().slice(0, 80)} → ${(e as Error).message.slice(0, 120)}`)
          }
        }
      }
    }
    totalGeneral += total            // certains parcours (réseaux, par exemple) n'ont aucune formule
    expect(echecs).toEqual([])
  })

  it('le test a bien lu des formules', () => {
    expect(totalGeneral).toBeGreaterThan(1000)
  })
})
