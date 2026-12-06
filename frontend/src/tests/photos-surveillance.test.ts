import { describe, expect, it, vi } from 'vitest'
import { compresserImage, type OutilsImage } from '../utilitaires'
import { installerRemonteeErreurs } from '../surveillance'

/** Un faux encodeur : la taille dépend du nombre de pixels et de la qualité, comme un vrai JPEG. */
function faux(largeur: number, hauteur: number, octetsParPixel = 0.2): OutilsImage & { appels: number[][] } {
  const appels: number[][] = []
  return {
    appels,
    decoder: async () => ({ width: largeur, height: hauteur, close: () => {} }),
    encoder: async (_img, l, h, q) => {
      appels.push([l, h, q])
      return new Blob([new Uint8Array(Math.round(l * h * octetsParPixel * q))], { type: 'image/jpeg' })
    },
  }
}

const photo = (octets: number) => new File([new Uint8Array(octets)], 'IMG_0001.jpg', { type: 'image/jpeg' })

describe('lot 1h : photos légères', () => {
  it("ramène une photo de téléphone (4 Mo, 4000×3000) à environ 300 Ko", async () => {
    const outils = faux(4000, 3000)
    const r = await compresserImage(photo(4_000_000), { outils })
    expect(r.size).toBeLessThanOrEqual(300 * 1024)
    expect(r.type).toBe('image/jpeg')
    const [l, h] = outils.appels[0]
    expect(Math.max(l, h)).toBeLessThanOrEqual(1600)   // jamais plus de 1600 px de côté
    expect(l / h).toBeCloseTo(4 / 3, 1)                  // proportions gardées
  })

  it('baisse la qualité puis la taille, sans descendre trop bas', async () => {
    const outils = faux(4000, 3000, 1)  // photo très détaillée
    const r = await compresserImage(photo(4_000_000), { outils })
    expect(Math.min(...outils.appels.map((a) => a[2]))).toBeGreaterThanOrEqual(0.5)
    expect(Math.min(...outils.appels.map((a) => Math.max(a[0], a[1])))).toBeGreaterThanOrEqual(1024)
    expect(r.size).toBeLessThan(4_000_000)               // le plus petit essai, même au-dessus de la cible
  })

  it("garde l'original s'il est déjà léger, ou si le téléphone ne sait pas le décoder", async () => {
    const leger = photo(120_000)
    expect(await compresserImage(leger, { outils: faux(800, 600) })).toBe(leger)
    const heic = new File([new Uint8Array(2_000_000)], 'IMG.heic', { type: 'image/heic' })
    const casse: OutilsImage = { decoder: async () => { throw new Error('format inconnu') }, encoder: vi.fn() }
    expect(await compresserImage(heic, { outils: casse })).toBe(heic)
  })
})

describe('lot 1g : erreurs du navigateur', () => {
  it("envoie l'erreur sans l'adresse complète, cinq fois au plus par page", async () => {
    const envoyer = vi.fn(async () => new Response(null, { status: 204 }))
    const cible = new EventTarget()
    const retirer = installerRemonteeErreurs({ cible, envoyer, page: () => '/classe/1?code=SECRET' })
    for (let i = 0; i < 8; i++) {
      cible.dispatchEvent(Object.assign(new Event('error'), { message: `Erreur ${i}`, filename: '/assets/a.js?v=1', lineno: 3 }))
    }
    await Promise.resolve()
    expect(envoyer).toHaveBeenCalledTimes(5)
    const [url, init] = envoyer.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/erreurs-client/')
    const corps = JSON.parse(String(init.body))
    expect(corps).toEqual({ message: 'Erreur 0', source: '/assets/a.js', ligne: 3, page: '/classe/1' })
    retirer()
  })
})
