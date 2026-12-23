import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { ParcoursCatalogue, ResumeVersion, TableauAdmin } from '../api/types'
import { PanneauRelecture, VueAccueilAdmin, VueContenus } from '../pages/Admin'
import { etatPublication } from '../publication'

const v = (x: Partial<ResumeVersion>): ResumeVersion => ({ id: 'v', parcours: 'nc', parcours_titre: 'Nombres complexes', numero: 1, statut: 'publiee', importee_le: '2026-12-01T00:00:00Z', publiee_le: null, nombre_etapes: 10, ...x })

describe('lot 21 : publication en quatre étapes', () => {
  it('l’étape se déduit des versions', () => {
    expect(etatPublication([]).etape).toBe(0)
    expect(etatPublication([v({})]).etape).toBe(3)
    expect(etatPublication([v({ id: 'b', numero: 2, statut: 'brouillon' }), v({})]).etape).toBe(1)
    const r = etatPublication([v({ id: 'b', numero: 2, statut: 'brouillon', relecture_le: '2026-12-10T00:00:00Z' }), v({})])
    expect(r.etape).toBe(2)
    expect(r.aRelire?.id).toBe('b')
    // Un vieux brouillon plus ancien que la version publiée ne compte pas.
    expect(etatPublication([v({ id: 'p', numero: 3 }), v({ id: 'b', numero: 2, statut: 'brouillon' })]).etape).toBe(3)
  })

  it('la liste propose « Relire » pour un brouillon et cache l’import sous « Avancé »', () => {
    const catalogue: ParcoursCatalogue[] = [
      { slug: 'nc', titre: 'Nombres complexes', matiere: 'Mathématiques', cycle: 'lycee', groupes: ['g1'], versions: [v({ id: 'b', numero: 2, statut: 'brouillon' }), v({})] },
      { slug: 'ef', titre: 'Étude de fonction', matiere: 'Mathématiques', cycle: 'lycee', groupes: [], versions: [v({ id: 'e' })] },
    ]
    render(<MemoryRouter><VueContenus catalogue={catalogue} recharger={vi.fn()} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: /Relire\s*:\s*Nombres complexes/ }).getAttribute('href')).toBe('/admin/contenus/versions/b')
    expect(screen.getByRole('link', { name: /Voir\s*:\s*Étude de fonction/ }).getAttribute('href')).toBe('/admin/contenus/versions/e')
    expect(screen.getByRole('img', { name: 'Étape : Brouillon' })).toBeTruthy()
    expect(screen.getByText(/Avancé : importer un paquet/).closest('details')).toBeTruthy()
  })

  it('« Publier » attend les cases de relecture', async () => {
    const publier = vi.fn(async () => {})
    const detail = { ...v({ id: 'b', numero: 2, statut: 'brouillon' }), parties: [],
      changements: { depuis: 1, ajoutees: [{ cle: 'n', titre: 'Nouvelle étape' }], retirees: [], modifiees: [], evaluations_ajoutees: ['ev'], evaluations_retirees: [] } }
    render(<MemoryRouter><PanneauRelecture v={detail} publier={publier} /></MemoryRouter>)
    const section = screen.getByRole('region', { name: 'Avant de publier' })
    expect(within(section).getByText('Nouvelle étape')).toBeTruthy()
    const bouton = screen.getByRole('button', { name: 'Publier la version 2' }) as HTMLButtonElement
    expect(bouton.disabled).toBe(true)
    fireEvent.click(screen.getByLabelText(/J’ai relu/))
    expect(bouton.disabled).toBe(true)
    fireEvent.click(screen.getByLabelText(/J’ai fait les évaluations/))
    expect(bouton.disabled).toBe(false)
    fireEvent.click(bouton)
    await waitFor(() => expect(publier).toHaveBeenCalled())
  })

  it('accueil admin : les chiffres, avec une alerte s’il y a des comptes à valider', () => {
    const t: TableauAdmin = { comptes_en_attente: 2, eleves: 30, eleves_actifs_7j: 21, profs: 1, classes: 3, parcours_publies: 14, versions_a_relire: 1, taches: [] }
    render(<MemoryRouter><VueAccueilAdmin t={t} /></MemoryRouter>)
    expect(screen.getByText('21 / 30')).toBeTruthy()
    expect(screen.getByText('1 version à relire')).toBeTruthy()
    expect(screen.getByText('Comptes en attente').closest('.indicateur')?.className).toContain('alerte')
  })
})
