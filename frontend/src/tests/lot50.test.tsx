/** Lots 50 et 51 : la question part de la leçon avec son endroit ; la conversation se relit ; le hibou dit qu'il est une IA. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ErreurApi } from '../api/client'
import type { LeconQuestions, QuestionComplete } from '../api/types'
import { nettoyer } from '../lecteur/nettoyage'
import { marquerReperes, monterBoutonsExercices, repereVisible, SELECTEUR } from '../lecteur/reperes'
import { LecteurEtape } from '../pages/Eleve'
import { Conversation, enFormulaire, minutes, PanneauQuestion } from '../pages/Questions'
import { VueAujourdhui } from '../pages/Tableaux'
import * as session from '../session'
import { choisirFormat, raisonMicro } from '../vocal'

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); document.body.innerHTML = '' })

const question = (o: Partial<QuestionComplete> = {}): QuestionComplete => ({
  id: 'q1', groupe: 'g', classe: 'T', parcours: 'ch', parcours_titre: 'Étude de fonction', cle_etape: 'a', etape_titre: 'Dérivabilité', cible: 'section',
  cible_titre: 'En un point', texte: 'Pourquoi ?', etat: 'attente', pour_prof: true, cree_le: '2026-12-30T10:00:00Z', active_le: '2026-12-30T10:00:00Z', non_lus: 0,
  extrait: '<h3>En un point</h3><p>Le cours.</p><img src=x onerror="alert(1)">', repere: 2, lecon_disponible: true, reponse_exercice: null,
  hibou: { reflechit: false, conseille_prof: false, erreur: false },
  messages: [{ id: 'm1', auteur: 'eleve', texte: 'Pourquoi <b>ça</b> ?', cree_le: '2026-12-30T10:00:00Z', fausse: false, pieces: [] }], ...o,
})
const reponse = (auteur: 'prof' | 'hibou', o = {}) => ({ id: `r-${auteur}`, auteur, texte: 'Regarde le signe.', cree_le: '2026-12-30T10:05:00Z', fausse: false, pieces: [], ...o })
const LECON: LeconQuestions = {
  reperes: [{ n: 1, type: 'section', titre: 'L’idée' }, { n: 2, type: 'section', titre: 'En un point' }, { n: 3, type: 'exercice', titre: 'Exercice 1' }],
  questions: [], hibou: { visible: false, raison: null, reste: 0 },
}
const envoye = (f: unknown) => Object.fromEntries((f as FormData).entries())

describe('repères : le navigateur et le serveur comptent pareil', () => {
  it('numérote titres et exercices dans l’ordre, une seule fois, avant les composants', () => {
    const d = document.createElement('div')
    d.innerHTML = '<h3>A</h3><article class="exo"><p class="exo-n">Exercice 1</p></article><div data-composant="exercice" data-cle="x"></div><h2>B</h2><div class="exo-q"></div>'
    marquerReperes(d)
    d.querySelector('[data-composant]')!.innerHTML = '<h3>titre ajouté par le composant</h3>'
    marquerReperes(d)
    expect(Array.from(d.querySelectorAll('[data-repere]')).map((e) => (e as HTMLElement).dataset.repere)).toEqual(['1', '2', '3', '4'])
  })

  it('sur toutes les vraies leçons, le nettoyage ne retire aucun repère', () => {
    const dossier = join(__dirname, '../../../backend/contenus_initiaux')
    let total = 0
    for (const zip of readdirSync(dossier).filter((f) => f.endsWith('.zip'))) {
      for (const html of lecons(readFileSync(join(dossier, zip)))) {
        const brut = new DOMParser().parseFromString(html, 'text/html').querySelectorAll(SELECTEUR).length
        const propre = new DOMParser().parseFromString(nettoyer(html), 'text/html').querySelectorAll(SELECTEUR).length
        expect(propre).toBe(brut)
        total += brut
      }
    }
    expect(total).toBeGreaterThan(300)
  }, 60_000)

  it('retient ce que l’élève est en train de lire', () => {
    document.body.innerHTML = '<div class="lbody"><h3 data-repere="1"></h3><h3 data-repere="2"></h3><h3 data-repere="3"></h3></div>'
    const hauts = [-400, 200, 900]
    document.querySelectorAll('h3').forEach((h, i) => { h.getBoundingClientRect = () => ({ top: hauts[i] }) as DOMRect })
    expect(repereVisible(document, 400)).toBe(2)
    expect(repereVisible(document, -500)).toBe(0)
  })

  it('un bouton par exercice, retiré proprement', () => {
    const d = document.createElement('div')
    d.innerHTML = '<h3>A</h3><article class="exo"></article><div data-composant="exercice" data-cle="x"></div>'
    marquerReperes(d)
    const demander = vi.fn()
    const retirer = monterBoutonsExercices(d, demander)
    d.querySelectorAll('button').forEach((b) => b.click())
    expect(demander.mock.calls).toEqual([[2], [3]])
    retirer()
    expect(d.querySelectorAll('button')).toHaveLength(0)
  })
})

/** Lit les leçons d'un paquet (ZIP), sans dépendance : répertoire central, puis chaque fichier. */
function* lecons(z: Buffer): Generator<string> {
  let p = z.readUInt32LE(z.length - 22 + 16)
  while (z.readUInt32LE(p) === 0x02014b50) {
    const [methode, taille, nom, extra, note, debut] = [z.readUInt16LE(p + 10), z.readUInt32LE(p + 20), z.readUInt16LE(p + 28), z.readUInt16LE(p + 30), z.readUInt16LE(p + 32), z.readUInt32LE(p + 42)]
    const chemin = z.toString('utf8', p + 46, p + 46 + nom)
    if (chemin.startsWith('etapes/')) {
      const d = debut + 30 + z.readUInt16LE(debut + 26) + z.readUInt16LE(debut + 28)
      const octets = z.subarray(d, d + taille)
      yield (methode === 8 ? inflateRawSync(octets) : octets).toString('utf8')
    }
    p += 46 + nom + extra + note
  }
}

describe('dans la leçon', () => {
  const ouvrir = (utilisateur: object, suite = '') => {
    window.scrollTo = vi.fn() as never
    vi.spyOn(session, 'useSession').mockReturnValue({ session: { utilisateur: { id: 'u', est_admin: false, enseigne: false, classes_eleve: [{ id: 'g', nom: 'T' }], ...utilisateur } } } as never)
    vi.spyOn(api, 'get').mockImplementation((async (u: string) => (u.endsWith('/questions/') ? LECON : u.includes('/etapes/')
      ? { cle: 'a', titre: 'Dérivabilité', partie: 'P', html: '<h3>L’idée</h3><h3>En un point</h3><article class="exo"><p class="exo-n">Exercice 1</p></article>', precedente: null, suivante: null }
      : { slug: 'ch', titre: 'Étude', matiere: 'M', avancement: { validees: 0, total: 1 }, parties: [] })) as never)
    return render(<MemoryRouter initialEntries={[`/classe/g/ch/a${suite}`]}><Routes><Route path="/classe/:groupe/:slug/:cle" element={<LecteurEtape />} /></Routes></MemoryRouter>)
  }

  it('« Une question sur cet exercice » ouvre le panneau, déjà réglé sur l’exercice', async () => {
    ouvrir({})
    fireEvent.click(await screen.findByRole('button', { name: 'Une question sur cet exercice' }))
    const panneau = await screen.findByRole('dialog', { name: 'Une question ?' })
    expect(await within(panneau).findByText('Exercice 1')).toBeTruthy()
    expect(within(panneau).getByText('Dérivabilité')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Une question ?' })).toBeTruthy()
  })

  it('un prof qui relit n’a pas le bouton ; dans « Mes études », il l’a', async () => {
    const { unmount } = ouvrir({ est_admin: true, classes_eleve: [] })
    await screen.findByRole('heading', { level: 1, name: 'Dérivabilité' })
    expect(screen.queryByRole('button', { name: /question/ })).toBeNull()
    unmount()
    ouvrir({ est_admin: true })
    expect(await screen.findByRole('button', { name: 'Une question ?' })).toBeTruthy()
  })
})

describe('le panneau', () => {
  const afficher = (d: LeconQuestions, repere = 2) => {
    vi.spyOn(api, 'get').mockImplementation((async (u: string) => (u.startsWith('questions/') ? question() : d)) as never)
    return render(<PanneauQuestion groupe="g" slug="ch" cle="a" titre="Dérivabilité" repere={repere} fermer={() => {}} />)
  }

  it('envoie le texte et le numéro du repère, puis montre la conversation', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue(question())
    afficher(LECON)
    expect(await screen.findByText('En un point')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /hibou/ })).toBeNull()   // éteint : le bouton n'existe pas
    fireEvent.click(screen.getByRole('button', { name: 'Changer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Exercice 1' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' Pourquoi ? ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Demander à mon prof' }))
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
    expect(post.mock.calls[0][0]).toBe('groupes/g/parcours/ch/etapes/a/questions/')
    expect(envoye(post.mock.calls[0][1])).toEqual({ texte: 'Pourquoi ?', vers: 'prof', repere: '3' })
    expect(await screen.findByText(/C’est chez ton prof/)).toBeTruthy()
  })

  it('le hibou se présente comme une IA ; fermé, il dit pourquoi et le prof reste joignable', async () => {
    const { unmount } = afficher({ ...LECON, hibou: { visible: true, raison: null, reste: 5 } })
    expect((await screen.findByRole('button', { name: 'Demander au hibou (IA)' }) as HTMLButtonElement).disabled).toBe(false)
    expect(screen.getByText(/est une intelligence artificielle. Il peut se tromper/)).toBeTruthy()
    unmount()
    afficher({ ...LECON, hibou: { visible: true, raison: 'Tu es en plein test : le hibou se tait jusqu’à la fin.', reste: 5 } })
    expect((await screen.findByRole('button', { name: 'Demander au hibou (IA)' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/en plein test/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Demander à mon prof' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('une panne garde le texte tapé', async () => {
    vi.spyOn(api, 'post').mockRejectedValue(new ErreurApi(0, { detail: 'Pas de connexion internet.' }))
    afficher(LECON)
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'Ma longue question' } })
    fireEvent.click(screen.getByRole('button', { name: 'Demander à mon prof' }))
    expect(await screen.findByText('Pas de connexion internet.')).toBeTruthy()
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Ma longue question')
  })
})

describe('la conversation', () => {
  const montrer = (q: QuestionComplete, role: 'eleve' | 'prof', hibouOuvert = false) => {
    vi.spyOn(api, 'get').mockResolvedValue(q)
    return render(<Conversation id="q1" role={role} depart={q} hibouOuvert={hibouOuvert} />)
  }

  it('un message est du texte, jamais du HTML ; le passage est nettoyé', async () => {
    montrer(question(), 'prof')
    expect(await screen.findByText('Pourquoi <b>ça</b> ?')).toBeTruthy()
    expect(document.querySelector('.passage img')?.hasAttribute('onerror')).toBe(false)
    expect((document.querySelector('.passage-bloc') as HTMLDetailsElement).open).toBe(true)   // le prof voit le passage tout de suite
  })

  it('l’élève dit qu’il a compris ; le prof répond et classe', async () => {
    const patch = vi.spyOn(api, 'patch').mockResolvedValue(question({ etat: 'compris' }))
    const { unmount } = montrer(question({ etat: 'repondu', messages: [...question().messages, reponse('prof')] }), 'eleve')
    fireEvent.click(screen.getByRole('button', { name: 'J’ai compris' }))
    expect(await screen.findByText(/c’est compris/)).toBeTruthy()
    expect(patch).toHaveBeenCalledWith('questions/q1/', { comprise: true })
    unmount()
    const post = vi.spyOn(api, 'post').mockResolvedValue(question({ etat: 'repondu' }))
    montrer(question(), 'prof')
    expect((screen.getByRole('button', { name: 'Répondre' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Voilà' } })
    fireEvent.click(screen.getByRole('button', { name: 'Répondre' }))
    await waitFor(() => expect(post.mock.calls[0][0]).toBe('questions/q1/messages/?comme=prof'))
    await waitFor(() => expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(''))
  })

  it('avec le hibou : attendre, réessayer, passer au prof, voir une réponse signalée', async () => {
    vi.useFakeTimers()
    const attente = question({ etat: 'hibou', pour_prof: false, hibou: { reflechit: true, conseille_prof: false, erreur: false } })
    const get = vi.spyOn(api, 'get').mockResolvedValue(attente)
    const { unmount } = render(<Conversation id="q1" role="eleve" depart={attente} hibouOuvert />)
    expect(screen.getByText(/lit ta question/)).toBeTruthy()
    get.mockResolvedValue({ ...attente, etat: 'repondu', hibou: { reflechit: false, conseille_prof: true, erreur: false }, messages: [...attente.messages, reponse('hibou', { fausse: true })] })
    await act(async () => { await vi.advanceTimersByTimeAsync(2100) })
    expect(screen.getByText('Regarde le signe.')).toBeTruthy()
    expect(screen.getByText('Le hibou (IA)')).toBeTruthy()
    expect(screen.getByText(/ton prof a vérifié, cette réponse est fausse/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Envoyer tout l’échange à mon prof' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Envoyer au hibou' })).toBeTruthy()
    get.mockResolvedValue({ ...attente, etat: 'repondu', pour_prof: true, hibou: { reflechit: false, conseille_prof: false, erreur: false }, messages: [...attente.messages, reponse('hibou'), reponse('prof')] })
    await act(async () => { await vi.advanceTimersByTimeAsync(20_100) })
    expect(screen.getByRole('button', { name: 'Envoyer au prof' })).toBeTruthy()   // le prof a pris la parole
    expect(screen.queryByRole('button', { name: /tout l’échange/ })).toBeNull()
    unmount()
    vi.useRealTimers()
    montrer({ ...attente, hibou: { reflechit: false, conseille_prof: false, erreur: true } }, 'eleve', true)
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeTruthy()
  })
})

describe('petits outils', () => {
  it('formulaire, durée, format et refus du micro', () => {
    const f = enFormulaire({ texte: ' a ', photos: [{ blob: new Blob(['x']), apercu: '' }], vocal: { fichier: new Blob(['y']), duree: 12.5 } }, { vers: 'prof' })
    expect([...f.keys()]).toEqual(['texte', 'photos', 'vocal', 'duree', 'vers'])
    expect([minutes(5.9), minutes(60)]).toEqual(['0:05', '1:00'])
    expect(choisirFormat((x) => x.includes('webm'))).toBe('audio/webm;codecs=opus')
    expect(choisirFormat(() => true)).toContain('mp4')
    expect(raisonMicro({ name: 'NotAllowedError' })).toMatch(/Autorise-le/)
  })

  it('Caddy ouvre le micro à l’application seulement, jamais au cadre de l’atelier Python', () => {
    const c = readFileSync(join(__dirname, '../../Caddyfile'), 'utf8')
    expect(c.match(/microphone=\([^)]*\)/g)).toEqual(['microphone=(self)', 'microphone=()'])
    expect(c).toContain("media-src 'self' blob: https:")
  })

  it('« Aujourd’hui » mène à la question', () => {
    render(<MemoryRouter><VueAujourdhui a={{ copies: 0, classes: [], decroches: [], questions: [{ ...question(), eleve: 'Élève Un' }] }} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: /Élève Un/ }).getAttribute('href')).toBe('/prof/questions/q1')
  })
})
