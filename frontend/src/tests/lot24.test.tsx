/** Lot 24 : corrections après le premier essai (sessions, invitation, niveaux, recherche des parcours). */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, EVENEMENT_SESSION_EXPIREE, requete } from '../api/client'
import type { ParcoursCatalogue, ResumeVersion, Session } from '../api/types'
import { libelleNiveau, NIVEAUX_CLASSE } from '../niveaux'
import { Connexion, DejaConnecte } from '../pages/Entree'
import { VueContenus } from '../pages/Admin'
import { AutresAppareils } from '../pages/Securite'
import { filtrer, FILTRES_VIDES, grouperParMatiere, normaliser, valeurs } from '../rechercheParcours'
import * as session from '../session'
import { FournisseurSession, useSession } from '../session'

afterEach(() => vi.restoreAllMocks())

const v = (x: Partial<ResumeVersion> = {}): ResumeVersion => ({ id: 'v', parcours: 'x', parcours_titre: 'X', numero: 1, statut: 'publiee',
  importee_le: '2026-12-01T00:00:00Z', publiee_le: null, nombre_etapes: 3, ...x })
const parcours = (slug: string, titre: string, matiere: string, x: Partial<ParcoursCatalogue> = {}): ParcoursCatalogue =>
  ({ slug, titre, matiere, cycle: 'lycee', groupes: [], versions: [v({ id: slug })], ...x })

const CATALOGUE = [
  parcours('nc', 'Nombres complexes', 'Mathématiques', { theme: 'Algèbre' }),
  parcours('p1', 'Cinématique', 'Physique', { niveau: 'Terminale' }),
  parcours('ef', 'Étude de fonction', 'Mathématiques', { theme: 'Analyse' }),
  parcours('al', 'Algèbre linéaire', 'Mathématiques', { cycle: 'prepa', versions: [v({ id: 'b', numero: 2, statut: 'brouillon' }), v({ id: 'al' })] }),
]

function mockSession(s: Partial<ReturnType<typeof session.useSession>>) {
  vi.spyOn(session, 'useSession').mockReturnValue({
    chargement: false, expiree: false, session: null, rafraichir: vi.fn(), definir: vi.fn(), deconnecter: vi.fn(async () => {}), ...s,
  } as ReturnType<typeof session.useSession>)
}

describe('recherche des parcours', () => {
  it('sans accents ni majuscules, mot par mot', () => {
    expect(normaliser('  Étude De Fonction ')).toBe('etude de fonction')
    expect(filtrer(CATALOGUE, { ...FILTRES_VIDES, texte: 'etude' }).map((p) => p.slug)).toEqual(['ef'])
    expect(filtrer(CATALOGUE, { ...FILTRES_VIDES, texte: 'algebre' }).map((p) => p.slug)).toEqual(['nc', 'al'])  // thème ou titre
    expect(filtrer(CATALOGUE, { ...FILTRES_VIDES, texte: 'algebre lineaire' }).map((p) => p.slug)).toEqual(['al'])
    expect(filtrer(CATALOGUE, { ...FILTRES_VIDES, texte: 'terminale' }).map((p) => p.slug)).toEqual(['p1'])        // niveau
  })

  it('filtres par matière, niveau et « à relire »', () => {
    expect(filtrer(CATALOGUE, { ...FILTRES_VIDES, matiere: 'Physique' }).map((p) => p.slug)).toEqual(['p1'])
    expect(filtrer(CATALOGUE, { ...FILTRES_VIDES, cycle: 'prepa' }).map((p) => p.slug)).toEqual(['al'])
    expect(filtrer(CATALOGUE, { ...FILTRES_VIDES, aRelire: true }).map((p) => p.slug)).toEqual(['al'])
    expect(filtrer(CATALOGUE, FILTRES_VIDES)).toHaveLength(4)
  })

  it('groupés par matière, dans l’ordre alphabétique', () => {
    const g = grouperParMatiere(CATALOGUE)
    expect(g.map(([m]) => m)).toEqual(['Mathématiques', 'Physique'])
    expect(g[0][1].map((p) => p.titre)).toEqual(['Algèbre linéaire', 'Étude de fonction', 'Nombres complexes'])
    expect(valeurs(CATALOGUE, 'cycle')).toEqual(['lycee', 'prepa'])
  })

  it('la page Parcours filtre au fil de la frappe', () => {
    render(<MemoryRouter><VueContenus catalogue={CATALOGUE} recharger={vi.fn()} /></MemoryRouter>)
    expect(screen.getByText('Mathématiques', { selector: '.groupe-matiere-nom' })).toBeTruthy()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Chercher un parcours' }), { target: { value: 'cinema' } })
    expect(screen.getByText('1 parcours sur 4')).toBeTruthy()
    expect(screen.queryByText('Nombres complexes')).toBeNull()
    expect(screen.getByText('Cinématique')).toBeTruthy()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Chercher un parcours' }), { target: { value: 'zzz' } })
    fireEvent.click(screen.getByRole('button', { name: 'Effacer la recherche' }))
    expect(screen.getByText('Nombres complexes')).toBeTruthy()
  })
})

describe('niveaux de classe', () => {
  it('huit niveaux, et une valeur inconnue s’affiche telle quelle', () => {
    expect(Object.keys(NIVEAUX_CLASSE)).toEqual(['elementaire', 'college', 'lycee', 'prepa', 'pro', 'universite', 'continue', 'autre'])
    expect(libelleNiveau('college')).toBe('Collège')
    expect(libelleNiveau('nouveau')).toBe('nouveau')
  })
})

const SESSION: Session = {
  utilisateur: { prenom: 'Alseny', nom: 'Diallo', telephone: '+221770000000' } as Session['utilisateur'],
  destination: { type: 'admin' },
}

describe('lien d’invitation ouvert par un compte connecté', () => {
  it('dit qui est connecté et propose de se déconnecter ou de revenir', async () => {
    const deconnecter = vi.fn(async () => {})
    mockSession({ session: SESSION, deconnecter })
    render(<MemoryRouter><DejaConnecte session={SESSION} code="TERM-2026-JQ9VD" /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Tu es déjà connecté' })).toBeTruthy()
    expect(screen.getByText('Alseny Diallo')).toBeTruthy()
    expect(screen.getByText('TERM-2026-JQ9VD')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Revenir à mon espace' }).getAttribute('href')).toBe('/admin')
    fireEvent.click(screen.getByRole('button', { name: 'Me déconnecter et créer le compte' }))
    await waitFor(() => expect(deconnecter).toHaveBeenCalled())
  })
})

describe('session expirée', () => {
  it('la connexion prévient quand la session a expiré', () => {
    mockSession({ expiree: true })
    render(<MemoryRouter><Connexion /></MemoryRouter>)
    expect(screen.getByRole('status').textContent).toMatch(/Ta session a expiré/)
  })

  it('une réponse 401 « session_expiree » prévient l’application', async () => {
    const ecoute = vi.fn()
    window.addEventListener(EVENEMENT_SESSION_EXPIREE, ecoute)
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ detail: 'Ta session a expiré : reconnecte-toi.', code: 'session_expiree' }), { status: 401 }))
    await expect(requete('GET', 'admin/tableau/')).rejects.toThrow('Ta session a expiré')
    expect(ecoute).toHaveBeenCalledTimes(1)
    window.removeEventListener(EVENEMENT_SESSION_EXPIREE, ecoute)
  })

  it('le fournisseur oublie la session à l’expiration', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(SESSION as never)
    function Sonde() {
      const s = useSession()
      return <p>{s.session ? 'connecté' : 'déconnecté'}{s.expiree ? ' (expirée)' : ''}</p>
    }
    render(<FournisseurSession><Sonde /></FournisseurSession>)
    await screen.findByText('connecté')
    act(() => { window.dispatchEvent(new Event(EVENEMENT_SESSION_EXPIREE)) })
    expect(screen.getByText('déconnecté (expirée)')).toBeTruthy()
  })
})

describe('« Déconnecter mes autres appareils »', () => {
  it('appelle le serveur et dit combien d’appareils ont été déconnectés', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ deconnectes: 1 } as never)
    render(<AutresAppareils />)
    const section = screen.getByRole('region', { name: 'Fermer mon compte ailleurs' })
    fireEvent.click(within(section).getByRole('button', { name: 'Déconnecter mes autres appareils' }))
    expect(await screen.findByText('1 autre appareil déconnecté.')).toBeTruthy()
    expect(post).toHaveBeenCalledWith('moi/deconnecter-autres/')
  })
})
