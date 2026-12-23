import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ErreurApi } from '../api/client'
import { monterComposants } from '../lecteur/composants'
import { envoyerTus } from '../tus'

afterEach(() => vi.restoreAllMocks())

const envoi = { endpoint: 'https://video.bunnycdn.com/tusupload', bibliotheque: '12345', video_id: 'guid-1', expire: 1999999999, signature: 'abc' }

describe('lot 7 : vidéos', () => {
  it('envoi TUS écrit à la main : création signée, puis morceaux à la bonne position', async () => {
    const appels: { url: string; init: RequestInit }[] = []
    const faux = vi.fn(async (url: string, init: RequestInit) => {
      appels.push({ url, init })
      if (init.method === 'POST') return new Response(null, { status: 201, headers: { Location: '/tusupload/xyz' } })
      const h = init.headers as Record<string, string>
      const fin = Number(h['Upload-Offset']) + (init.body as Blob).size
      return new Response(null, { status: 204, headers: { 'Upload-Offset': String(fin) } })
    })
    const progres = vi.fn()
    const fichier = new File([new Uint8Array(25)], 'intro é.mp4', { type: 'video/mp4' })
    await envoyerTus(fichier, envoi, progres, faux as unknown as typeof fetch, 10)
    const creation = appels[0].init.headers as Record<string, string>
    expect(appels[0].url).toBe(envoi.endpoint)
    expect(creation.AuthorizationSignature).toBe('abc')
    expect(creation.VideoId).toBe('guid-1')
    expect(creation['Upload-Length']).toBe('25')
    expect(appels.slice(1).map((a) => [a.url, (a.init.headers as Record<string, string>)['Upload-Offset']])).toEqual([
      ['https://video.bunnycdn.com/tusupload/xyz', '0'], ['https://video.bunnycdn.com/tusupload/xyz', '10'], ['https://video.bunnycdn.com/tusupload/xyz', '20']])
    expect(progres).toHaveBeenLastCalledWith(1)
  })

  it('envoi TUS : Bunny contrôle la signature à chaque requête, reprise après coupure comprise', async () => {
    const appels: RequestInit[] = []
    let coupures = 1
    const faux = vi.fn(async (_url: string, init: RequestInit) => {
      appels.push(init)
      if (init.method === 'POST') return new Response(null, { status: 201, headers: { Location: '/tusupload/xyz' } })
      if (init.method === 'HEAD') return new Response(null, { status: 200, headers: { 'Upload-Offset': '0' } })
      if (coupures-- > 0) throw new TypeError('coupure')
      return new Response(null, { status: 204, headers: { 'Upload-Offset': '5' } })
    })
    await envoyerTus(new File([new Uint8Array(5)], 'a.mp4'), envoi, undefined, faux as unknown as typeof fetch, 10)
    expect(appels.map((a) => a.method)).toEqual(['POST', 'PATCH', 'HEAD', 'PATCH'])
    for (const a of appels) {
      expect(a.headers).toMatchObject({ AuthorizationSignature: 'abc', AuthorizationExpire: '1999999999', VideoId: 'guid-1', LibraryId: '12345' })
    }
  })

  it('le composant vidéo demande une adresse signée et monte le lecteur Bunny', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ url: 'https://player.mediadelivery.net/embed/12345/guid-1?token=t&expires=1', titre: 'Introduction' })
    const { container } = render(<div><div data-composant="video" data-video="guid-1" /></div>)
    monterComposants(container.firstChild as HTMLElement, { groupe: 'g1', slug: 'algebre' }, () => {})
    const cadre = await waitFor(() => { const c = container.querySelector('iframe'); expect(c).not.toBeNull(); return c as HTMLIFrameElement })
    expect(api.get).toHaveBeenCalledWith('groupes/g1/parcours/algebre/videos/guid-1/')
    expect(cadre.src).toMatch(/^https:\/\/player\.mediadelivery\.net\/embed\/12345\/guid-1\?token=/)
    expect(cadre.title).toBe('Introduction')
    // Le site envoie « Referrer-Policy: same-origin » (Caddyfile) : sans cet attribut, Bunny ne saurait pas quel site
    // affiche le lecteur et refuserait la lecture (« Allowed referrers »). Seul le domaine part, jamais l'adresse complète.
    expect(cadre.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin')
  })

  it('vidéo pas encore disponible : un message, pas d’erreur', async () => {
    vi.spyOn(api, 'get').mockRejectedValue(new ErreurApi(404, { detail: 'Introuvable' }))
    const { container } = render(<div><div data-composant="video" data-video="guid-2" /></div>)
    monterComposants(container.firstChild as HTMLElement, { groupe: 'g1', slug: 'algebre' }, () => {})
    expect(await screen.findByText(/Vidéo bientôt disponible/)).toBeTruthy()
  })
})
