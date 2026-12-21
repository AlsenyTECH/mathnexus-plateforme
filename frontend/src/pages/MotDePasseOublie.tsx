/**
 * Lot 25 : « Mot de passe oublié ? ». L'élève laisse son numéro ; la demande arrive chez l'admin (Administration ›
 * Élèves), qui lui donne un mot de passe provisoire par WhatsApp ou en classe. Le serveur répond la même chose que
 * le numéro ait un compte ou non : la page ne révèle pas qui est inscrit.
 */
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { api, ErreurApi } from '../api/client'
import { MessageErreur } from '../composants/communs'
import { CadreNexus } from '../composants/Nexus'

export function PageMotDePasseOublie() {
  const [telephone, setTelephone] = useState('')
  const [reponse, setReponse] = useState<string | null>(null)
  const [erreur, setErreur] = useState<Error | null>(null)
  const [envoi, setEnvoi] = useState(false)

  async function envoyer(e: FormEvent) {
    e.preventDefault()
    setEnvoi(true); setErreur(null)
    try {
      setReponse((await api.post<{ detail: string }>('auth/mot-de-passe-oublie/', { telephone })).detail)
    } catch (err) {
      setErreur(err instanceof ErreurApi && err.statut === 429
        ? new Error('Trop de demandes depuis ce téléphone. Réessaie dans une heure, ou préviens ton prof.')
        : err as Error)
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <CadreNexus scene="hibou" parole="Ça arrive. On va arranger ça.">
      <form className="carte-formulaire" onSubmit={envoyer}>
        <h1>Mot de passe oublié</h1>
        {reponse ? (
          <>
            <p className="encart succes" role="status">{reponse}</p>
            <Link className="btn" to="/connexion">Revenir à la connexion</Link>
          </>
        ) : (
          <>
            <p>Donne le numéro de téléphone de ton compte. L’administration de MathNexus te donnera un mot de passe
              provisoire, que tu changeras à ta prochaine connexion.</p>
            <label htmlFor="tel-oubli">Numéro de téléphone</label>
            <input id="tel-oubli" inputMode="tel" autoComplete="tel" required placeholder="77 123 45 67"
              value={telephone} onChange={(e) => setTelephone(e.target.value)} />
            <MessageErreur erreur={erreur} />
            <button className="btn" type="submit" disabled={envoi}>{envoi ? 'Envoi…' : 'Envoyer la demande'}</button>
            <Link className="btn ghost" to="/connexion">Revenir à la connexion</Link>
          </>
        )}
      </form>
    </CadreNexus>
  )
}
