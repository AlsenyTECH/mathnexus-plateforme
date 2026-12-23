import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { EvaluationChapitre, Serie, Sommaire } from '../api/types'
import { VueChapitre } from '../pages/Chapitre'

const etape = (cle: string, titre: string, o: Partial<Sommaire['parties'][0]['etapes'][0]> = {}) => ({
  cle, titre, duree_min: 20, acces: 'inscrit' as const, ouverte: true, accessible: true, raison: null, validee: false,
  ouverte_eleves: true, ...o,
})
const s: Sommaire = {
  slug: 'nombres-complexes', titre: 'Nombres complexes', matiere: 'Mathématiques', description: 'Forme algébrique, module…',
  ouverture: 'progressive', version: 1, avancement: { validees: 1, total: 3 }, theme: 'Nombres complexes et géométrie',
  niveau: 'Terminale', couverture: { symbole: 'z = a + ib', couleur: '#0f6e78' }, nb_parties: 2, nb_etapes: 3, duree_min: 60,
  reprendre: { cle: 'calcul', titre: 'Calculer', partie: 'Forme algébrique' }, derniere_activite: null,
  parties: [
    { cle: 'p1', titre: 'Forme algébrique', etapes: [etape('carte', 'La carte', { validee: true }), etape('calcul', 'Calculer')] },
    { cle: 'p2', titre: 'Géométrie', etapes: [etape('geo', 'Distances', { accessible: false, raison: 'pas_encore_ouverte' })] },
  ],
}
const series: Serie[] = [
  { id: 's1', titre: 'Série 1', description: '12 exercices', cree_le: '2026-11-18T10:00:00Z', enonce: '/api/series/s1/enonce/',
    corrige: '/api/series/s1/corrige/', corrige_disponible: true, devoir: null },
  { id: 's2', titre: 'Série 2', description: '', cree_le: '2026-11-25T10:00:00Z', enonce: '/api/series/s2/enonce/',
    corrige: null, corrige_disponible: false, devoir: { id: 'd1', date_limite: '2026-12-10T18:00:00Z' } },
]
const evaluations: EvaluationChapitre[] = [
  { cle: 'carte-sortie', titre: 'Test de sortie', role: 'sortie', duree_min: null, cle_etape: 'carte', etape_titre: 'La carte',
    accessible: true, tentatives: 2, meilleur: { score: 3, total: 4, reussie: true } },
  { cle: 'geo-eval', titre: 'Évaluation chronométrée', role: 'evaluation', duree_min: 20, cle_etape: 'geo', etape_titre: 'Distances',
    accessible: false, tentatives: 0, meilleur: null },
]

function afficher() {
  render(<MemoryRouter><VueChapitre groupe="g1" s={s} series={series} evaluations={evaluations} devoirs={[]} /></MemoryRouter>)
}

describe('lots 10 et 40 : page chapitre', () => {
  it('en-tête, progression et un seul grand bouton', () => {
    afficher()
    expect(screen.getByRole('heading', { level: 1, name: 'Nombres complexes' })).toBeTruthy()
    expect(screen.getByText('Terminale. 1 leçon faite sur 3')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Continuer ma leçon\s*:\s*Calculer/ }).getAttribute('href')).toBe('/classe/g1/nombres-complexes/calcul')
  })

  it('les leçons : état écrit en toutes lettres, leçon fermée sans lien, seule la partie en cours est ouverte', () => {
    afficher()
    expect(screen.getByRole('link', { name: /La carte.*terminée/ })).toBeTruthy()
    expect(screen.getByRole('link', { name: /Calculer.*c’est ici/ })).toBeTruthy()
    expect(screen.getByText(/pas encore ouverte/)).toBeTruthy()
    expect(screen.queryByRole('link', { name: /Distances/ })).toBeNull()
    const ouvertes = Array.from(document.querySelectorAll<HTMLDetailsElement>('.partie-repliee')).map((d) => d.open)
    expect(ouvertes).toEqual([true, false])
  })

  it('exercices à imprimer : énoncé, corrigé publié ou en attente, devoir', () => {
    afficher()
    const s1 = document.querySelector<HTMLElement>('[aria-labelledby="serie-s1"]')!
    expect(within(s1).getByText('Énoncé').getAttribute('href')).toBe('/api/series/s1/enonce/')
    expect(within(s1).getByText('Corrigé').getAttribute('href')).toBe('/api/series/s1/corrige/')
    const s2 = document.querySelector<HTMLElement>('[aria-labelledby="serie-s2"]')!
    expect(within(s2).queryByText('Corrigé')).toBeNull()
    expect(within(s2).getByText(/Corrigé pas encore publié/)).toBeTruthy()
    expect(within(s2).getByText(/Donnée en devoir/)).toBeTruthy()
  })

  it('m’évaluer : meilleur résultat, et le lien ouvre l’écran du test', () => {
    afficher()
    const e1 = document.querySelector<HTMLElement>('[aria-labelledby="ev-carte-sortie"]')!
    expect(within(e1).getByText('3 / 4')).toBeTruthy()
    expect(within(e1).getByText('Refaire').getAttribute('href')).toBe('/classe/g1/nombres-complexes/carte?test=carte-sortie')
    const e2 = document.querySelector<HTMLElement>('[aria-labelledby="ev-geo-eval"]')!
    expect(within(e2).getByText('Pas encore ouvert')).toBeTruthy()
    expect(e2.querySelector('a')).toBeNull()
  })

  it('rien à imprimer, aucun test : la rubrique n’apparaît pas', () => {
    render(<MemoryRouter><VueChapitre groupe="g1" s={s} series={[]} evaluations={[]} devoirs={[]} /></MemoryRouter>)
    expect(screen.queryByText('Pour t’entraîner')).toBeNull()
  })
})
