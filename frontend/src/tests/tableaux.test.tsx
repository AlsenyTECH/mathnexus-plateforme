import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { AujourdhuiDonnees, TableauEleveDonnees, TableauProfDonnees } from '../api/types'
import { CourbeNotes, VueAujourdhui, VueTableauEleve, VueTableauProf } from '../pages/Tableaux'

const eleve: TableauEleveDonnees = {
  indicateurs: [{ nom: 'Étapes validées', valeur: '23 / 64', note: '+5 cette semaine' }],
  travail: [{ id: 'd1', titre: 'Série 3', type: 'serie', duree_min: null, date_limite: '2026-12-10T18:00:00Z', statut: 'a_faire', chapitre: 'Nombres complexes' }],
  notes: [
    { devoir: 'a', titre: 'Éval 1', chapitre: '', date: '2026-11-01T10:00:00Z', note: 11 },
    { devoir: 'b', titre: 'Éval 2', chapitre: '', date: '2026-11-15T10:00:00Z', note: 16 },
  ],
  moyenne_classe: 12.4,
  chapitres: [{ slug: 'nc', titre: 'Nombres complexes', pct: 45 }],
  points_faibles: [{ id: 'p1', notion: 'Module d’un produit', source: 'Test de sortie', revisions: 1, a_revoir_le: '2026-12-06T00:00:00Z' }],
}

describe('lot 14 : tableaux de bord', () => {
  it('élève : indicateurs, travail, chapitres, points faibles', () => {
    render(<MemoryRouter><VueTableauEleve groupe="g1" prenom="Awa" t={eleve} /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: 'Bonjour Awa' })).toBeTruthy()
    expect(screen.getByText('23 / 64')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Série 3/ }).getAttribute('href')).toBe('/classe/g1/devoirs/d1')
    expect(screen.getByRole('progressbar', { name: /Nombres complexes/ }).getAttribute('aria-valuenow')).toBe('45')
    expect(screen.getByRole('link', { name: /Réviser maintenant/ }).getAttribute('href')).toBe('/classe/g1/carnet')
  })

  it('courbe des notes lisible sans la voir (tableau caché)', () => {
    render(<CourbeNotes notes={eleve.notes} moyenne={12.4} />)
    expect(screen.getByRole('img', { name: /de 11 à 16 sur 20/ })).toBeTruthy()
    expect(screen.getByRole('table', { name: /Notes/ })).toBeTruthy()
  })

  it('prof : copies à corriger, résultats, questions ratées, élèves à suivre', () => {
    const t: TableauProfDonnees = {
      indicateurs: [{ nom: 'Copies à corriger', valeur: '1', note: '' }],
      a_corriger: [{ devoir_id: 'd3', devoir: 'Devoir 3', eleve_id: 'e2', eleve: 'Élève Deux', initiales: 'ED', rendu_le: '2026-12-06T08:00:00Z' }],
      resultats: [{ devoir: 'd1', titre: 'Devoir 1', chapitre: 'NC', date: '2026-12-01T00:00:00Z', rendus: '2/2', moyenne: 10, min: 8, max: 12 }],
      questions: [{ texte: 'Module de 3+4i', source: 'Test', pct: 60, reponses: 5 }],
      eleves_a_suivre: [{ eleve: 'e2', nom: 'Élève Deux', initiales: 'ED', raisons: ['1 devoir non rendu'] }],
    }
    render(<MemoryRouter><VueTableauProf groupe="g1" t={t} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: /Corriger/ }).getAttribute('href')).toBe('/prof/g1/devoirs/d3/e2')
    const table = screen.getByRole('table', { name: 'Résultats par devoir' })
    expect(within(table).getByText('10/20')).toBeTruthy()
    expect(screen.getByText('Module de 3+4i')).toBeTruthy()
    const fiche = screen.getAllByRole('link').find((a) => a.textContent === 'Fiche de Élève Deux')
    expect(fiche?.getAttribute('href')).toBe('/prof/g1/eleves/e2')
  })

  it('aujourd’hui : rien à faire, c’est dit', () => {
    const vide: AujourdhuiDonnees = { copies: 0, classes: [{ id: 'g1', nom: 'Terminale S2', copies: 0, eleves: 3 }], decroches: [], questions: [] }
    render(<MemoryRouter><VueAujourdhui a={vide} /></MemoryRouter>)
    expect(screen.getByText(/Aucune copie à corriger/)).toBeTruthy()
    expect(screen.getByText(/Aucune question d’élève/)).toBeTruthy()
  })
})
