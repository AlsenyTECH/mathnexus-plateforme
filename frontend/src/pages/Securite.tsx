/**
 * Lot 5 : la page « Sécurité » du compte : activer la double authentification (TOTP), renouveler les codes de
 * secours, la désactiver quand elle n'est pas obligatoire.
 *
 * Pas de QR code (il faudrait une bibliothèque) : sur le téléphone, le lien « Ouvrir dans l'application » ouvre
 * directement l'application d'authentification ; sur un ordinateur, on tape la clé dans l'application.
 */
import { useState, type FormEvent } from 'react'
import { api, ErreurApi } from '../api/client'
import { Cadre, Chargement, MessageErreur, Retour, useDonnees } from '../composants/communs'
import { useSession } from '../session'

interface EtatTotp { active: boolean; concerne: boolean; obligatoire: boolean; codes_secours_restants: number }

export function formaterSecret(secret: string): string {
  return secret.replace(/(.{4})(?=.)/g, '$1 ')
}

function erreurLisible(err: unknown): Error {
  return err instanceof ErreurApi ? new Error(Object.values(err.champs()).join(' ') || err.message) : (err as Error)
}

function CodesSecours({ codes, fini }: { codes: string[]; fini: () => void }) {
  return (
    <div className="encart">
      <h2>Tes codes de secours</h2>
      <p>Note-les sur papier et garde-les à part : chacun remplace une fois le code du téléphone si tu le perds. Ils ne seront plus jamais affichés.</p>
      <ul className="codes-secours">{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
      <button type="button" className="btn" onClick={fini}>J’ai noté mes codes</button>
    </div>
  )
}

export function EnrolementTotp({ fini }: { fini: () => void }) {
  const [cle, setCle] = useState<{ secret: string; uri: string } | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)
  const [erreur, setErreur] = useState<Error | null>(null)

  async function commencer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErreur(null)
    try { setCle(await api.post('moi/totp/enrolement/', { mot_de_passe: new FormData(e.currentTarget).get('mot_de_passe') })) }
    catch (err) { setErreur(erreurLisible(err)) }
  }
  async function activer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErreur(null)
    try {
      const r = await api.post<{ codes_secours: string[] }>('moi/totp/activer/', { code: String(new FormData(e.currentTarget).get('code')).trim() })
      setCodes(r.codes_secours)
    } catch (err) { setErreur(erreurLisible(err)) }
  }

  if (codes) return <CodesSecours codes={codes} fini={fini} />
  if (!cle) {
    return (
      <form className="carte formulaire" onSubmit={(e) => void commencer(e)}>
        <h2>Activer la double authentification</h2>
        <p>Il te faut une application d’authentification sur ton téléphone (Google Authenticator, Microsoft Authenticator, Aegis…).</p>
        <label className="champ">Mot de passe<input type="password" name="mot_de_passe" autoComplete="current-password" required /></label>
        <MessageErreur erreur={erreur} />
        <button className="btn" type="submit">Continuer</button>
      </form>
    )
  }
  return (
    <form className="carte formulaire" onSubmit={(e) => void activer(e)}>
      <h2>Ajoute MathNexus à ton application</h2>
      <ol>
        <li>Sur ce téléphone : <a className="btn ghost petit" href={cle.uri}>Ouvrir dans l’application</a></li>
        <li>Sinon, dans l’application : « Saisir une clé », compte « MathNexus », clé : <code className="code-classe">{formaterSecret(cle.secret)}</code></li>
        <li>Tape le code à 6 chiffres qu’elle affiche.</li>
      </ol>
      <label className="champ">Code à 6 chiffres
        <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required />
      </label>
      <MessageErreur erreur={erreur} />
      <button className="btn" type="submit">Activer</button>
    </form>
  )
}

function GererTotp({ etat, change }: { etat: EtatTotp; change: () => void }) {
  const [codes, setCodes] = useState<string[] | null>(null)
  const [erreur, setErreur] = useState<Error | null>(null)
  async function renouveler(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    try { setCodes((await api.post<{ codes_secours: string[] }>('moi/totp/codes-secours/', { code: new FormData(e.currentTarget).get('code') })).codes_secours) }
    catch (err) { setErreur(erreurLisible(err)) }
  }
  async function desactiver(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    try { await api.post('moi/totp/desactiver/', { mot_de_passe: f.get('mot_de_passe'), code: f.get('code') }); change() }
    catch (err) { setErreur(erreurLisible(err)) }
  }
  if (codes) return <CodesSecours codes={codes} fini={() => { setCodes(null); change() }} />
  return (
    <>
      <p className="succes">La double authentification est active. Codes de secours restants : {etat.codes_secours_restants}.</p>
      <MessageErreur erreur={erreur} />
      <form className="ligne-formulaire" onSubmit={(e) => void renouveler(e)}>
        <input name="code" aria-label="Code actuel pour renouveler les codes de secours" inputMode="numeric" placeholder="Code à 6 chiffres" required />
        <button className="btn ghost" type="submit">Nouveaux codes de secours</button>
      </form>
      {!etat.obligatoire && (
        <form className="ligne-formulaire" onSubmit={(e) => void desactiver(e)}>
          <input type="password" name="mot_de_passe" aria-label="Mot de passe" placeholder="Mot de passe" required />
          <input name="code" aria-label="Code à 6 chiffres pour désactiver" inputMode="numeric" placeholder="Code" required />
          <button className="btn ghost" type="submit">Désactiver</button>
        </form>
      )}
    </>
  )
}

/** Lot 24 : téléphone perdu ou prêté. Cet appareil reste connecté. */
export function AutresAppareils() {
  const [resultat, setResultat] = useState<number | null>(null)
  const [erreur, setErreur] = useState<Error | null>(null)
  const [envoi, setEnvoi] = useState(false)
  return (
    <section className="carte" aria-labelledby="titre-appareils">
      <h2 id="titre-appareils">Fermer mon compte ailleurs</h2>
      <p className="discret">
        Ton compte peut rester ouvert sur deux appareils. Un téléphone perdu ou prêté ? Ferme ton compte partout ailleurs
        qu’ici. Sans activité, MathNexus te déconnecte de lui-même : après 30 minutes pour les profs et l’admin, après
        7 jours pour les élèves.
      </p>
      <button type="button" className="btn ghost" disabled={envoi} onClick={async () => {
        setEnvoi(true); setErreur(null)
        try {
          const r = await api.post<{ deconnectes: number }>('moi/deconnecter-autres/')
          setResultat(r.deconnectes)
        } catch (e) {
          setErreur(e as Error)
        } finally {
          setEnvoi(false)
        }
      }}>{envoi ? 'Déconnexion…' : 'Déconnecter mes autres appareils'}</button>
      {resultat !== null && (
        <p className="done-note" role="status">
          {resultat === 0 ? 'Aucun autre appareil n’était connecté.' : `${resultat} autre${resultat > 1 ? 's' : ''} appareil${resultat > 1 ? 's' : ''} déconnecté${resultat > 1 ? 's' : ''}.`}
        </p>
      )}
      <MessageErreur erreur={erreur} />
    </section>
  )
}

export function Securite() {
  const etat = useDonnees(() => api.get<EtatTotp>('moi/totp/'), [])
  const { session, rafraichir } = useSession()
  const eleve = Boolean(session && !session.utilisateur.est_admin && !session.utilisateur.enseigne)
  const change = () => { etat.recharger(); void rafraichir() }
  return (
    <Cadre titre={eleve ? 'Mes appareils' : 'Sécurité du compte'}>
      {!session?.utilisateur.totp_requis && <Retour vers="/compte/profil" libelle="Retour" />}
      {session?.utilisateur.totp_requis && (
        <p className="encart" role="alert">Pour ton compte, la double authentification est obligatoire : active-la pour continuer.</p>
      )}
      {etat.chargement && <Chargement />}
      <MessageErreur erreur={etat.erreur} onReessayer={etat.recharger} />
      {etat.donnees && (etat.donnees.concerne || etat.donnees.active) && (
        etat.donnees.active ? <GererTotp etat={etat.donnees} change={change} /> : <EnrolementTotp fini={change} />
      )}
      <AutresAppareils />
    </Cadre>
  )
}
