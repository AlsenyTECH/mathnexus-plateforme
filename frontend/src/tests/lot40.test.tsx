/// <reference types="node" />
/** Lot 40 : simple pour tous au téléphone : une chose à faire, « Moi », le hibou et ses humeurs, la fin d'une leçon. */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { choisirActions, echeanceEnMots } from '../accueil'
import { api, ErreurApi } from '../api/client'
import type { SeanceDuJour, Utilisateur } from '../api/types'
import { creerHibou, hibouAnime, HUMEURS } from '../hibou'
import { verdictVivant } from '../lecteur/exercice'
import { FinDeLecon } from '../pages/Eleve'
import { FormulaireMotDePasse, Moi, ReglagesComplets } from '../pages/Profil'
import { VueAccueil } from '../pages/Tableaux'
import { lirePreferences } from '../preferences'

afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); document.documentElement.removeAttribute('style'); document.documentElement.removeAttribute('data-theme') })
const lire = (c: string) => readFileSync(resolve(process.cwd(), c), 'utf8')

const MAINTENANT = new Date(2027, 0, 6, 10, 0)   // mercredi 6 janvier, 10 h
const dans = (heures: number) => new Date(MAINTENANT.getTime() + heures * 3_600_000).toISOString()
const devoir = (o: Partial<SeanceDuJour['devoirs'][0]> = {}): SeanceDuJour['devoirs'][0] =>
  ({ id: 'd1', titre: 'Série 2', type: 'libre', date_limite: dans(30), duree_min: null, statut: 'a_faire', commence_le: null, pour_aujourd_hui: false, sujet_masque: false, ...o })
const lecon = { parcours: 'nc', parcours_titre: 'Nombres complexes', cle: 'module', titre: 'Le module', duree_min: 12, partie: 'P', commencee: false }
const seance = (o: Partial<SeanceDuJour> = {}): SeanceDuJour => ({ date: '2027-01-06', devoirs: [], etapes: [], autres_parcours: 0, revisions: 0, ...o })

describe('accueil : quelle chose faire maintenant', () => {
  const premiere = (s: SeanceDuJour) => choisirActions(s, 'g1', MAINTENANT).principale
  it('un devoir en retard ou à rendre dans les 48 h passe avant la leçon', () => {
    expect(premiere(seance({ devoirs: [devoir()], etapes: [lecon] }))?.genre).toBe('devoir')
    expect(premiere(seance({ devoirs: [devoir({ statut: 'en_retard', date_limite: dans(-50) })], etapes: [lecon] }))?.quand).toBe('En retard')
  })
  it('un devoir lointain ou sans date attend après la leçon', () => {
    for (const date_limite of [dans(100), null]) {
      const r = choisirActions(seance({ devoirs: [devoir({ date_limite })], etapes: [lecon], revisions: 2, exercices_a_revoir: 1 }), 'g1', MAINTENANT)
      expect([r.principale, ...r.ensuite].map((a) => a!.genre)).toEqual(['lecon', 'devoir', 'reviser'])
    }
  })
  it('les erreurs à refaire comptent les questions et les exercices ; rien à faire : rien', () => {
    expect(premiere(seance({ revisions: 2, exercices_a_revoir: 1 }))?.detail).toBe('3 questions, 5 minutes')
    expect(premiere(seance())).toBeNull()
  })
  it('chaque action mène droit au but', () => {
    const r = choisirActions(seance({ devoirs: [devoir()], etapes: [lecon], revisions: 1 }), 'g1', MAINTENANT)
    expect([r.principale!, ...r.ensuite].map((a) => a.lien)).toEqual(['/classe/g1/devoirs/d1', '/classe/g1/nc/module', '/classe/g1/carnet'])
  })
  it('l’échéance se dit avec des mots', () => {
    expect(echeanceEnMots(new Date(2027, 0, 6, 18, 0).toISOString(), MAINTENANT)).toBe("aujourd'hui avant 18 h")
    expect(echeanceEnMots(new Date(2027, 0, 7, 8, 30).toISOString(), MAINTENANT)).toBe('demain avant 8 h 30')
    expect(echeanceEnMots(new Date(2027, 0, 7, 23, 59).toISOString(), MAINTENANT)).toBe('demain')
    expect(echeanceEnMots(new Date(2027, 0, 15, 18, 0).toISOString(), MAINTENANT)).toBe('vendredi 15 janvier')
  })
})

describe('accueil : ce que voit l’élève', () => {
  const afficher = (s: SeanceDuJour, felicitations: Parameters<typeof VueAccueil>[0]['felicitations'] = []) =>
    render(<MemoryRouter><VueAccueil groupe="g1" prenom="Élève" seance={s} parcours={[]} felicitations={felicitations} maintenant={MAINTENANT} /></MemoryRouter>)
  it('un seul grand bouton, la suite en dessous', () => {
    const { container } = afficher(seance({ devoirs: [devoir()], etapes: [lecon] }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/Bonjour Élève/)
    expect(container.querySelectorAll('.btn-grand')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Faire mon devoir' }).getAttribute('href')).toBe('/classe/g1/devoirs/d1')
    expect(within(screen.getByRole('region', { name: 'Ensuite' })).getAllByRole('link')).toHaveLength(1)
  })
  it('beaucoup de travail : trois lignes, et tout reste accessible', () => {
    afficher(seance({ devoirs: [1, 2, 3, 4, 5, 6].map((i) => devoir({ id: `d${i}`, titre: `Devoir ${i}` })) }))
    const suite = screen.getByRole('region', { name: 'Ensuite' })
    expect(within(suite).getAllByRole('link')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Voir les 2 autres' }))
    expect(within(suite).getAllByRole('link')).toHaveLength(5)
  })
  it('le hibou suit la situation, et la phrase le dit aussi', () => {
    const tete = (c: HTMLElement) => c.querySelector('.bulle-hibou .hibou-humeur')!.className
    expect(tete(afficher(seance()).container)).toContain('humeur-dort')
    expect(tete(afficher(seance({ devoirs: [devoir({ statut: 'en_retard' })] })).container)).toContain('humeur-encourage')
    expect(tete(afficher(seance({ etapes: [lecon] }), [{ type: 'note', texte: 'Ta meilleure note !' }]).container)).toContain('humeur-jubile')
    expect(screen.getByText(/Ta meilleure note/).getAttribute('role')).toBe('status')
  })
})

describe('le hibou et ses humeurs', () => {
  it('ses fichiers existent et restent légers (moins de 45 Ko chacun), et le service worker garde ses images', () => {
    for (const h of HUMEURS) {
      for (const ext of h === 'dort' ? ['jpg'] : ['jpg', 'webm', 'mp4']) {
        const f = resolve(process.cwd(), `public/hibou/humeur-${h}.${ext}`)
        expect(existsSync(f), f).toBe(true)
        expect(statSync(f).size, f).toBeLessThan(45_000)
      }
    }
    expect(lire('public/sw.js')).toContain("startsWith('/hibou/humeur-')")
  })
  it('éteint dans les réglages : image seule, pas de confettis', () => {
    expect(verdictVivant(true, 1, false, false).querySelector('.confettis')).toBeTruthy()
    render(<ReglagesComplets />)
    const bouton = screen.getByRole('switch', { name: /Il bouge/ })
    fireEvent.click(bouton)
    expect(bouton.getAttribute('aria-checked')).toBe('false')
    expect(lirePreferences().hibou).toBe(false)
    expect(hibouAnime()).toBe(false)
    expect(creerHibou('jubile').querySelector('video')).toBeNull()
    expect(verdictVivant(true, 1, false, false).querySelector('.confettis')).toBeNull()
  })
  it('trois justes de suite : il le dit ; une erreur ne gronde jamais', () => {
    expect(verdictVivant(true, 3, false, false).textContent).toContain('3 de suite, bravo !')
    expect(verdictVivant(false, 0, false, false).textContent).toBe('Presque !Lis la correction. Tu le referas demain.')
  })
})

describe('« Moi »', () => {
  const u = { id: '1', prenom: 'Élève', nom: 'Essai', telephone: '+221770000000', identifiant: null, email: '', statut: 'actif', doit_changer_mot_de_passe: false,
    est_admin: false, classes_eleve: [{ id: 'g1', nom: 'Terminale S2' }], enseigne: false, totp_active: false, totp_requis: false } satisfies Utilisateur
  it('montre le compte en lecture seule, chaque réglage sur sa page, et la sortie', () => {
    const sortir = vi.fn()
    render(<MemoryRouter><Moi utilisateur={u} deconnecter={sortir} /></MemoryRouter>)
    expect(screen.getByText('Élève Essai')).toBeTruthy()
    expect(screen.getByText('+221 77 000 00 00')).toBeTruthy()
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/compte/mot-de-passe', '/compte/affichage', '/compte/securite', '/guide'])
    expect(screen.getByText(/Demande à l’administration/)).toBeTruthy()
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Me déconnecter' }))
    expect(sortir).toHaveBeenCalled()
  })
  it('mot de passe : on peut le relire, les règles se cochent, le serveur n’est appelé que s’il est complet', async () => {
    const envoi = vi.spyOn(api, 'post').mockResolvedValue({ utilisateur: u, destination: { type: 'groupe', groupe: 'g1' } })
    render(<FormulaireMotDePasse />)
    const nouveau = screen.getByLabelText('Nouveau mot de passe') as HTMLInputElement
    expect(nouveau.type).toBe('password')
    fireEvent.click(screen.getAllByRole('button', { name: 'Afficher le mot de passe' })[1])
    expect(nouveau.type).toBe('text')
    fireEvent.change(screen.getByLabelText('Mot de passe actuel'), { target: { value: 'ancien-mot-2026' } })
    fireEvent.change(nouveau, { target: { value: '12345678' } })
    fireEvent.click(screen.getByRole('button', { name: 'Changer mon mot de passe' }))
    expect(screen.getByRole('alert').textContent).toBe('Il manque : au moins une lettre.')
    expect(envoi).not.toHaveBeenCalled()
    fireEvent.change(nouveau, { target: { value: 'nouveau-mot-2027' } })
    expect(screen.getAllByText(/c’est bon/)).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Changer mon mot de passe' }))
    await waitFor(() => expect(envoi).toHaveBeenCalledWith('moi/mot-de-passe/', { actuel: 'ancien-mot-2026', nouveau: 'nouveau-mot-2027' }))
    expect(await screen.findByText(/C’est changé/)).toBeTruthy()
  })
  it('l’erreur du serveur est montrée', async () => {
    vi.spyOn(api, 'post').mockRejectedValue(new ErreurApi(400, { actuel: ['Mot de passe actuel incorrect.'] }))
    render(<FormulaireMotDePasse />)
    fireEvent.change(screen.getByLabelText('Mot de passe actuel'), { target: { value: 'faux' } })
    fireEvent.change(screen.getByLabelText('Nouveau mot de passe'), { target: { value: 'nouveau-mot-2027' } })
    fireEvent.click(screen.getByRole('button', { name: 'Changer mon mot de passe' }))
    expect((await screen.findByRole('alert')).textContent).toContain('incorrect')
  })
  it('affichage : les quatre thèmes d’un coup, rien à déplier', () => {
    render(<ReglagesComplets />)
    const couleurs = screen.getByRole('group', { name: 'Couleurs' })
    expect(within(couleurs).getAllByRole('button').map((b) => b.textContent)).toEqual(['Auto', 'Clair', 'Sombre', 'Noir'])
    fireEvent.click(within(couleurs).getByRole('button', { name: 'Sombre' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    fireEvent.click(within(couleurs).getByRole('button', { name: 'Noir' }))
    expect(document.documentElement.dataset.palette).toBe('noir')
    expect(screen.queryByRole('button', { name: /couleurs/ })).toBeNull()
  })
})

describe('fin d’une partie', () => {
  it('terminée : la suite ou la pause', () => {
    render(<MemoryRouter><FinDeLecon fin={{ etat: 'partie', titre: 'Domaine' }} suivante="/classe/g/p/b" accueil="/classe/g/tableau" auTest={() => {}} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: 'Partie suivante' }).getAttribute('href')).toBe('/classe/g/p/b')
    expect(screen.getByRole('link', { name: /J’ai fini/ }).getAttribute('href')).toBe('/classe/g/tableau')
  })
  it('un test manque : on y mène, sans bloquer', () => {
    const aller = vi.fn()
    render(<MemoryRouter><FinDeLecon fin={{ etat: 'test', test: 't1', titre: 'Test de sortie' }} suivante="/s" accueil="/a" auTest={aller} /></MemoryRouter>)
    expect(screen.getByRole('status').textContent).toContain('Test de sortie')
    fireEvent.click(screen.getByRole('button', { name: 'Aller au test' }))
    expect(aller).toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Passer sans terminer' }).getAttribute('href')).toBe('/s')
  })
})
