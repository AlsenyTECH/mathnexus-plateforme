import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { MatiereBibliotheque, RessourceDoc } from '../api/types'
import { titreDepuisFichier, VueBibliotheque } from '../pages/Bibliotheque'
import { Catalogue } from '../pages/Catalogue'

afterEach(() => vi.restoreAllMocks())

const matieres: MatiereBibliotheque[] = [{
  id: 1, nom: 'Mathématiques', classes: [{ id: 'g1', nom: 'Terminale S2' }],
  chapitres: [{ slug: 'nombres-complexes', titre: 'Nombres complexes', theme: 'Analyse', documents: 1 }], sans_chapitre: 0,
}]
const doc = (x: Partial<RessourceDoc> = {}): RessourceDoc => ({
  id: 'r1', type: 'serie', titre: 'Série 1', description: '', examen: '', annee: null, matiere: 'Mathématiques', matiere_id: 1,
  parcours: 'nombres-complexes', parcours_titre: 'Nombres complexes', enonce: '/api/ressources/r1/enonce/', corrige: null,
  corrige_disponible: false, cree_le: '2026-12-10T08:00:00Z', publiee: true, a_corrige: true, modifiable: true, masquee_pour: [], ...x,
})

describe('lot 20 : bibliothèque', () => {
  it('titre proposé à partir du nom du fichier', () => {
    expect(titreDepuisFichier('serie-3_complexes.pdf')).toBe('Serie 3 complexes')
    expect(titreDepuisFichier('.pdf')).toBe('')
  })

  it('déposer un PDF : glisser, compléter, envoyer en multipart', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue([] as never)
    const post = vi.spyOn(api, 'post').mockResolvedValue(doc() as never)
    render(<MemoryRouter><VueBibliotheque matieres={matieres} /></MemoryRouter>)
    await waitFor(() => expect(get).toHaveBeenCalledWith('bibliotheque/ressources/?matiere=1&parcours=nombres-complexes'))
    const fichier = new File(['%PDF-1.4'], 'serie-4.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByLabelText('Fichier PDF à déposer'), { target: { files: [fichier] } })
    expect((screen.getByLabelText('Titre') as HTMLInputElement).value).toBe('Serie 4')
    fireEvent.click(screen.getByRole('button', { name: 'Déposer' }))
    await waitFor(() => expect(post).toHaveBeenCalled())
    const [chemin, corps] = post.mock.calls[0] as [string, FormData]
    expect(chemin).toBe('bibliotheque/ressources/')
    expect(corps.get('matiere')).toBe('1')
    expect(corps.get('parcours')).toBe('nombres-complexes')
    expect(corps.get('type')).toBe('serie')
    expect(corps.get('publier')).toBe('true')
    expect((corps.get('enonce') as File).name).toBe('serie-4.pdf')
  })

  it('« Examens et concours » propose le type sujet ; actions sur un document', async () => {
    vi.spyOn(api, 'get').mockResolvedValue([doc()] as never)
    const patch = vi.spyOn(api, 'patch').mockResolvedValue(doc() as never)
    render(<MemoryRouter><VueBibliotheque matieres={matieres} /></MemoryRouter>)
    const article = await screen.findByRole('article', { name: 'Série 1' })
    fireEvent.click(within(article).getByRole('button', { name: 'Masquer pour Terminale S2' }))
    await waitFor(() => expect(patch).toHaveBeenCalledWith('bibliotheque/ressources/r1/', { masquer_pour: 'g1', masque: true }))
    fireEvent.click(within(article).getByRole('button', { name: 'Publier le corrigé' }))
    await waitFor(() => expect(patch).toHaveBeenCalledWith('bibliotheque/ressources/r1/', { publier_corrige: true }))
    fireEvent.click(screen.getByRole('button', { name: /Examens et concours/ }))
    fireEvent.change(screen.getByLabelText('Fichier PDF à déposer'), { target: { files: [new File(['%PDF'], 'bac.pdf', { type: 'application/pdf' })] } })
    expect((screen.getByLabelText('Type') as HTMLSelectElement).value).toBe('sujet')
    expect(screen.getByLabelText('Examen')).toBeTruthy()
  })

  it('« Mes cours » : les sujets d’examen de la matière choisie', () => {
    const p = { slug: 'nc', titre: 'Nombres complexes', matiere: 'Mathématiques', description: '', ouverture: 'tout', version: 1,
      avancement: { validees: 0, total: 3 }, theme: 'Analyse', niveau: '', couverture: { symbole: 'z', couleur: '#0f6e78' },
      nb_parties: 1, nb_etapes: 3, duree_min: 0, reprendre: null, derniere_activite: null } as const
    render(<MemoryRouter><Catalogue groupe="g1" parcours={[p]} sujets={[doc({ id: 's1', type: 'sujet', titre: 'Bac S 2025', parcours: null, examen: 'Bac', annee: 2025 }), doc({ id: 's2', type: 'sujet', titre: 'Physique 2024', matiere: 'Sciences physiques' })]} /></MemoryRouter>)
    const section = screen.getByRole('region', { name: 'Examens et concours' })
    expect(within(section).getByText('Bac S 2025')).toBeTruthy()
    expect(within(section).queryByText('Physique 2024')).toBeNull()
  })
})
