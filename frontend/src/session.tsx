import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, EVENEMENT_SESSION_EXPIREE } from './api/client'
import type { Destination, Session } from './api/types'

interface ContexteSession {
  chargement: boolean
  session: Session | null
  /** Lot 24 : la dernière session a été fermée par le serveur (inactivité ou durée maximale). */
  expiree: boolean
  rafraichir: () => Promise<Session | null>
  definir: (s: Session) => void
  deconnecter: () => Promise<void>
}

const Contexte = createContext<ContexteSession | null>(null)

export function FournisseurSession({ children }: { children: ReactNode }) {
  const [chargement, setChargement] = useState(true)
  const [session, setSession] = useState<Session | null>(null)
  const [expiree, setExpiree] = useState(false)

  const rafraichir = useCallback(async () => {
    try {
      const r = await api.get<Session | { utilisateur: null; destination: null; expiree?: boolean }>('auth/session/')
      const s = r.utilisateur ? (r as Session) : null
      setSession(s)
      if (!s && 'expiree' in r && r.expiree) setExpiree(true)
      return s
    } finally {
      setChargement(false)
    }
  }, [])

  useEffect(() => {
    rafraichir().catch(() => setChargement(false))
  }, [rafraichir])

  // Lot 24 : une requête a reçu « session expirée » (api/client.ts) : on oublie la session ; les pages
  // protégées renvoient alors vers la connexion, qui affiche le message.
  useEffect(() => {
    // Seulement si quelqu'un était connecté : une page publique qui reçoit « pas connecté » n'a rien perdu.
    const surExpiration = () => setSession((avant) => { if (avant) setExpiree(true); return null })
    window.addEventListener(EVENEMENT_SESSION_EXPIREE, surExpiration)
    return () => window.removeEventListener(EVENEMENT_SESSION_EXPIREE, surExpiration)
  }, [])

  const definir = useCallback((s: Session) => { setSession(s); setExpiree(false) }, [])

  const deconnecter = useCallback(async () => {
    try {
      await api.post('auth/deconnexion/')
    } finally {
      setSession(null)
    }
  }, [])

  return (
    <Contexte.Provider value={{ chargement, session, expiree, rafraichir, definir, deconnecter }}>
      {children}
    </Contexte.Provider>
  )
}

export function useSession(): ContexteSession {
  const c = useContext(Contexte)
  if (!c) throw new Error('useSession doit être utilisé dans <FournisseurSession>')
  return c
}

/** Traduit la destination renvoyée par l'API en adresse de l'application. */
export function routePour(destination: Destination): string {
  switch (destination.type) {
    case 'admin':
      return '/admin'
    case 'attente':
      return '/attente'
    case 'changer_mot_de_passe':
      return '/mot-de-passe'
    case 'double_authentification':
      return '/compte/securite'
    case 'prof':
      return '/prof'
    case 'groupe':
      return `/classe/${destination.groupe}/tableau`   // lot 40 : une seule page d'accueil
    case 'choix_groupe':
      return '/choisir'
    case 'aucun_groupe':
      return '/aucune-classe'
  }
}
