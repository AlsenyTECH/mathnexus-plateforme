import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Session } from '../api/types'
import { Protege } from '../composants/communs'
import * as session from '../session'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

/** Ouvre `adresse` avec ce compte et dit sur quelle page on arrive. */
function ouvrir(adresse: string, u: Partial<Session['utilisateur']>) {
  vi.spyOn(session, 'useSession').mockReturnValue({
    chargement: false, expiree: false, rafraichir: vi.fn(), definir: vi.fn(), deconnecter: vi.fn(async () => {}),
    session: {
      utilisateur: { id: 'u', prenom: 'Élève', nom: 'Essai', telephone: '', identifiant: null, email: '', statut: 'actif', est_admin: false,
        classes_eleve: [], enseigne: false, doit_changer_mot_de_passe: false, totp_active: false, totp_requis: false, ...u },
      destination: { type: 'changer_mot_de_passe' },
    },
  })
  const page = (nom: string) => <Protege><p>{nom}</p></Protege>
  render(
    <MemoryRouter initialEntries={[adresse]}>
      <Routes>
        <Route path="/mot-de-passe" element={page('page mot de passe')} />
        <Route path="/compte/securite" element={page('page sécurité')} />
        <Route path="/admin" element={<Protege role="admin"><p>page admin</p></Protege>} />
        <Route path="*" element={page('autre page')} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('lot 41a : mot de passe provisoire', () => {
  it('toute page protégée mène au changement de mot de passe (le serveur refuse le reste)', () => {
    ouvrir('/classe/g1/tableau', { doit_changer_mot_de_passe: true })
    expect(screen.getByText('page mot de passe')).toBeTruthy()
  })

  it('un admin aussi', () => {
    ouvrir('/admin', { doit_changer_mot_de_passe: true, est_admin: true })
    expect(screen.getByText('page mot de passe')).toBeTruthy()
  })

  it('le mot de passe d’abord, la double authentification ensuite', () => {
    ouvrir('/mot-de-passe', { doit_changer_mot_de_passe: true, totp_requis: true, est_admin: true })
    expect(screen.getByText('page mot de passe')).toBeTruthy()
    cleanup()
    ouvrir('/admin', { totp_requis: true, est_admin: true })
    expect(screen.getByText('page sécurité')).toBeTruthy()
  })

  it('un compte ordinaire va où il veut', () => {
    ouvrir('/classe/g1/tableau', {})
    expect(screen.getByText('autre page')).toBeTruthy()
  })
})
