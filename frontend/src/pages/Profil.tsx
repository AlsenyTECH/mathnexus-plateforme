/**
 * Lot 39 : « Mon profil ». Demande d'Alseny : chacun peut changer son mot de passe ; pour changer autre chose (nom,
 * numéro, classe), il s'adresse à l'admin. La page montre donc le compte en lecture seule, le changement de mot de
 * passe (route `moi/mot-de-passe/`, qui existe depuis la V1 : le serveur vérifie l'ancien mot de passe, refuse un
 * mot de passe trop court ou trop courant, limite les essais, note le changement au journal et déconnecte les
 * autres appareils), puis l'apparence : thème et taille du texte, gardés sur cet appareil.
 *
 * `Profil` est le contenu seul (testé sans coquille) ; `PageProfil` le pose dans la coquille avec la session.
 */
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { api, ErreurApi } from '../api/client'
import type { Session, Utilisateur } from '../api/types'
import { Cadre } from '../composants/communs'
import { ChoixTheme } from '../composants/Themes'
import { enregistrerPreferences, lirePreferences, TAILLES, type Preferences } from '../preferences'
import { useSession } from '../session'
import { telephoneLisible } from '../utilitaires'

function role(u: Utilisateur): string {
  if (u.est_admin) return 'Administrateur'
  if (u.enseigne) return u.classes_eleve.length ? 'Prof (et élève)' : 'Prof'
  return 'Élève'
}

function MotDePasse({ apres }: { apres?: (s: Session) => void }) {
  const [erreur, setErreur] = useState('')
  const [fait, setFait] = useState(false)
  const [envoi, setEnvoi] = useState(false)

  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formulaire = e.currentTarget
    const f = new FormData(formulaire)
    const [actuel, nouveau, encore] = ['actuel', 'nouveau', 'encore'].map((n) => String(f.get(n) ?? ''))
    setFait(false)
    if (nouveau !== encore) { setErreur('Les deux nouveaux mots de passe ne sont pas les mêmes.'); return }
    setErreur('')
    setEnvoi(true)
    try {
      const s = await api.post<Session>('moi/mot-de-passe/', { actuel, nouveau })
      formulaire.reset()
      setFait(true)
      apres?.(s)
    } catch (err) {
      setErreur(err instanceof ErreurApi ? (Object.values(err.champs()).join(' ') || err.message) : 'Le changement n’a pas abouti. Réessaie.')
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <form className="pile" onSubmit={(e) => void envoyer(e)} noValidate>
      <label className="champ">Mot de passe actuel
        <input type="password" name="actuel" autoComplete="current-password" required />
      </label>
      <label className="champ">Nouveau mot de passe
        <input type="password" name="nouveau" autoComplete="new-password" minLength={8} required aria-describedby="aide-mdp" />
      </label>
      <label className="champ">Nouveau mot de passe, encore
        <input type="password" name="encore" autoComplete="new-password" minLength={8} required />
      </label>
      <p id="aide-mdp" className="aide">8 caractères au moins. Une petite phrase se retient mieux qu’un mot compliqué.</p>
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      {fait && <p className="succes" role="status">Mot de passe changé. Tes autres appareils ont été déconnectés.</p>}
      <div><button type="submit" className="btn" disabled={envoi}>Changer mon mot de passe</button></div>
    </form>
  )
}

function Apparence() {
  const [prefs, setPrefs] = useState<Preferences>(lirePreferences)
  const choisir = (p: Preferences) => { setPrefs(p); enregistrerPreferences(p) }
  return (
    <>
      <ChoixTheme valeur={prefs.theme} choisir={(theme) => choisir({ ...prefs, theme })} />
      <fieldset className="profil-taille">
        <legend>Taille du texte</legend>
        <div className="segments">
          {TAILLES.map((t) => (
            <button key={t.id} type="button" aria-pressed={prefs.taille === t.id} aria-label={`Taille ${t.nom}`} onClick={() => choisir({ ...prefs, taille: t.id })}>{t.nom}</button>
          ))}
        </div>
      </fieldset>
    </>
  )
}

export function Profil({ utilisateur: u, apres }: { utilisateur: Utilisateur; apres?: (s: Session) => void }) {
  return (
    <div className="profil-page pile">
      <section className="encart profil-identite" aria-labelledby="titre-identite">
        <span className="avatar grand" aria-hidden="true">{((u.prenom[0] ?? '') + (u.nom[0] ?? '')).toUpperCase()}</span>
        <div>
          <h2 id="titre-identite">{u.prenom} {u.nom}</h2>
          <dl className="profil-infos">
            <div><dt>Téléphone</dt><dd>{telephoneLisible(u.telephone)}</dd></div>
            <div><dt>Compte</dt><dd>{role(u)}</dd></div>
            {u.classes_eleve.length > 0 && <div><dt>{u.classes_eleve.length > 1 ? 'Classes' : 'Classe'}</dt><dd>{u.classes_eleve.map((c) => c.nom).join(', ')}</dd></div>}
          </dl>
          <p className="aide">Pour changer ton nom, ton numéro de téléphone ou ta classe, demande à l’administration de MathNexus.</p>
        </div>
      </section>

      <section className="encart" aria-labelledby="titre-mdp">
        <h2 id="titre-mdp">Mot de passe</h2>
        <MotDePasse apres={apres} />
      </section>

      <section className="encart" aria-labelledby="titre-apparence">
        <h2 id="titre-apparence">Apparence</h2>
        <p className="aide">Ton choix reste sur cet appareil.</p>
        <Apparence />
      </section>

      <p className="aide"><Link to="/compte/securite">Sécurité du compte</Link> : déconnecter tes autres appareils{u.est_admin || u.enseigne ? ', double authentification' : ''}.</p>
    </div>
  )
}

export function PageProfil() {
  const { session, definir } = useSession()
  if (!session) return null
  return (
    <Cadre titre="Mon profil">
      <Profil utilisateur={session.utilisateur} apres={definir} />
    </Cadre>
  )
}
