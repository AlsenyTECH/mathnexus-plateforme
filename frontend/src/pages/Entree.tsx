import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { api, ErreurApi } from '../api/client'
import type { Groupe, Session } from '../api/types'
import { Cadre, Chargement, MessageErreur, useDonnees, Vide } from '../composants/communs'
import { CadreNexus } from '../composants/Nexus'
import { ChampMotDePasse, CompteDuNavigateur, ReglesMotDePasse } from '../composants/ChampMotDePasse'
import { retenirSaisie } from '../identifiant'
import { routePour, useSession } from '../session'

function Champ({
  id, label, erreur, aide, children,
}: { id: string; label: string; erreur?: string; aide?: string; children: ReactNode }) {
  return (
    <div className="champ">
      <label htmlFor={id}>{label}</label>
      {children}
      {aide && !erreur && <p className="champ-aide">{aide}</p>}
      {erreur && (
        <p className="champ-erreur" id={`${id}-erreur`} role="alert">
          {erreur}
        </p>
      )}
    </div>
  )
}

function useEnvoi() {
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<ErreurApi | Error | null>(null)
  const [champs, setChamps] = useState<Record<string, string>>({})
  async function lancer(action: () => Promise<void>) {
    setEnvoi(true)
    setErreur(null)
    setChamps({})
    try {
      await action()
    } catch (e) {
      if (e instanceof ErreurApi) {
        setChamps(e.champs())
        if (!Object.keys(e.champs()).length || e.donnees.detail) setErreur(e)
      } else setErreur(e as Error)
    } finally {
      setEnvoi(false)
    }
  }
  return { envoi, erreur, champs, lancer }
}

export function Connexion() {
  const { session, definir, expiree } = useSession()
  const naviguer = useNavigate()
  const [identifiant, setIdentifiant] = useState('')
  const [motDePasse, setMotDePasse] = useState('')
  const [etapeCode, setEtapeCode] = useState(false)
  const [code, setCode] = useState('')
  const { envoi, erreur, lancer } = useEnvoi()

  if (session) return <Navigate to={routePour(session.destination)} replace />

  function soumettre(e: FormEvent) {
    e.preventDefault()
    void lancer(async () => {
      const s = await api.post<Session | { totp: true }>('auth/connexion/', { identifiant, mot_de_passe: motDePasse })
      retenirSaisie(identifiant)
      if ('totp' in s) { setEtapeCode(true); return }   // lot 5 : le code de l'application d'authentification
      definir(s)
      naviguer(routePour(s.destination), { replace: true })
    })
  }

  function soumettreCode(e: FormEvent) {
    e.preventDefault()
    void lancer(async () => {
      try {
        const s = await api.post<Session>('auth/totp/', { code })
        definir(s)
        naviguer(routePour(s.destination), { replace: true })
      } catch (err) {
        if (err instanceof ErreurApi && /Reconnecte/.test(err.message)) { setEtapeCode(false); setCode('') }
        throw err
      }
    })
  }

  if (etapeCode) {
    return (
      <CadreNexus scene="hibou" parole="Encore un pas, et tu y es.">
        <form className="carte-formulaire" onSubmit={soumettreCode} noValidate>
          <h1>Code de vérification</h1>
          <p className="discret">Ouvre ton application d’authentification et tape le code à 6 chiffres de MathNexus (ou un code de secours).</p>
          <Champ id="code-totp" label="Code">
            <input id="code-totp" inputMode="numeric" autoComplete="one-time-code" required autoFocus maxLength={20}
              value={code} onChange={(e) => setCode(e.target.value)} />
          </Champ>
          <MessageErreur erreur={erreur} />
          <button className="btn" type="submit" disabled={envoi}>{envoi ? 'Vérification…' : 'Valider'}</button>
        </form>
      </CadreNexus>
    )
  }

  return (
    <CadreNexus scene="hibou">
      <form className="carte-formulaire" onSubmit={soumettre} noValidate>
        <h1>Content de te revoir</h1>
        {expiree && (
          <p className="encart" role="status">
            Ta session a expiré : par sécurité, MathNexus te déconnecte après un moment sans activité. Reconnecte-toi.
          </p>
        )}
        {/* Lot 41b : clavier complet (le clavier des numéros n'a pas de lettres), sans majuscule ni correction. */}
        <Champ id="identifiant" label="Téléphone ou identifiant">
          <input id="identifiant" type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required
            value={identifiant} onChange={(e) => setIdentifiant(e.target.value)} placeholder="77 123 45 67 ou awa-k7m4" />
        </Champ>
        <Champ id="mdp" label="Mot de passe">
          <ChampMotDePasse id="mdp" autoComplete="current-password" required
            value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} />
        </Champ>
        <MessageErreur erreur={erreur} />
        {erreur instanceof ErreurApi && erreur.statut === 400 && (
          <p className="discret">Si tu as déjà choisi ton mot de passe, le provisoire ne marche plus : efface le champ et écris le tien.</p>
        )}
        <button className="btn btn-grand" type="submit" disabled={envoi}>
          {envoi ? 'Un instant…' : 'Entrer'}
        </button>
        <nav className="entree-liens" aria-label="Autres accès">
          <Link to="/mot-de-passe-oublie">Mot de passe oublié</Link>
          <Link to="/inscription">Première fois ici</Link>
        </nav>
      </form>
    </CadreNexus>
  )
}

/** Lot 24 : la page d'inscription ouverte par un compte déjà connecté. */
export function DejaConnecte({ session, code }: { session: Session; code: string | null }) {
  const { deconnecter } = useSession()
  const [envoi, setEnvoi] = useState(false)
  const u = session.utilisateur
  return (
    <CadreNexus scene="hibou" parole="Tu es déjà chez toi.">
      <div className="carte-formulaire">
        <h1>Tu es déjà connecté</h1>
        <p>
          Ce téléphone est connecté au compte de <strong>{u.prenom} {u.nom}</strong> ({u.telephone ?? u.identifiant}).
          {code ? <> Ce lien sert à créer un <strong>nouveau compte</strong> avec le code de classe <code>{code}</code>.</> : ' Cette page sert à créer un nouveau compte.'}
        </p>
        <button type="button" className="btn" disabled={envoi} onClick={async () => {
          setEnvoi(true)
          try { await deconnecter() } finally { setEnvoi(false) }
        }}>{envoi ? 'Déconnexion…' : 'Me déconnecter et créer le compte'}</button>
        <Link className="btn ghost" to={routePour(session.destination)}>Revenir à mon espace</Link>
      </div>
    </CadreNexus>
  )
}

export function Inscription() {
  const { session, definir } = useSession()
  const naviguer = useNavigate()
  const [params] = useSearchParams()
  const [f, setF] = useState({
    prenom: '', nom: '', telephone: '', email: '', mot_de_passe: '', niveau_declare: '',
    etablissement_frequente: '', est_mineur: true, telephone_parent: '', code_classe: params.get('code') ?? '',
    accepte_conditions: false,
  })
  const { envoi, erreur, champs, lancer } = useEnvoi()
  // Lot 24 : déjà connecté (le lien d'invitation est souvent ouvert sur un téléphone déjà connecté) : on dit qui,
  // au lieu de renvoyer sans rien dire vers son espace.
  if (session) return <DejaConnecte session={session} code={params.get('code')} />

  const estProf = f.code_classe.trim().toUpperCase().startsWith('PROF-')
  const maj = (cle: keyof typeof f) => (e: { target: HTMLInputElement }) =>
    setF({ ...f, [cle]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  function soumettre(e: FormEvent) {
    e.preventDefault()
    void lancer(async () => {
      // Lot 19 : avec un code d'invitation de prof, le compte est celui d'un adulte.
      const s = await api.post<Session>('auth/inscription/', estProf ? { ...f, est_mineur: false, telephone_parent: '' } : f)
      definir(s)
      naviguer(routePour(s.destination), { replace: true })
    })
  }

  return (
    <CadreNexus>
      <form className="carte-formulaire large" onSubmit={soumettre} noValidate>
        <h1>Créer mon compte MathNexus</h1>
        <p className="lead">Ton prof valide ton compte, puis tu arrives directement dans ta classe.</p>
        <div className="grille-2">
          <Champ id="prenom" label="Prénom" erreur={champs.prenom}>
            <input id="prenom" autoComplete="given-name" value={f.prenom} onChange={maj('prenom')} required />
          </Champ>
          <Champ id="nom" label="Nom" erreur={champs.nom}>
            <input id="nom" autoComplete="family-name" value={f.nom} onChange={maj('nom')} required />
          </Champ>
        </div>
        <Champ id="telephone" label="Numéro de téléphone" erreur={champs.telephone} aide="Il te servira d'identifiant.">
          <input id="telephone" type="tel" autoComplete="tel" inputMode="tel" value={f.telephone} onChange={maj('telephone')} required />
        </Champ>
        <Champ id="email" label="E-mail (facultatif)" erreur={champs.email}>
          <input id="email" type="email" autoComplete="email" value={f.email} onChange={maj('email')} />
        </Champ>
        <Champ id="mdp" label="Mot de passe" erreur={champs.mot_de_passe}>
          <ChampMotDePasse id="mdp" autoComplete="new-password" aria-describedby="regles-inscription" value={f.mot_de_passe} onChange={maj('mot_de_passe')} required />
          <ReglesMotDePasse mdp={f.mot_de_passe} id="regles-inscription" />
        </Champ>
        <Champ id="code" label="Code de classe ou code d'invitation de prof (si on t'en a donné un)" erreur={champs.code_classe}>
          <input id="code" value={f.code_classe} onChange={maj('code_classe')} placeholder="TERM-2026-K7Q4P" autoCapitalize="characters" />
        </Champ>
        {estProf && <p className="encart" role="status">Code d'invitation de prof : ton compte sera prof de la classe, pour la matière prévue, dès sa création.</p>}
        {!estProf && <><div className="grille-2">
          <Champ id="niveau" label="Classe ou niveau" erreur={champs.niveau_declare}>
            <input id="niveau" value={f.niveau_declare} onChange={maj('niveau_declare')} placeholder="Terminale S2" />
          </Champ>
          <Champ id="etab" label="Établissement fréquenté" erreur={champs.etablissement_frequente}>
            <input id="etab" value={f.etablissement_frequente} onChange={maj('etablissement_frequente')} />
          </Champ>
        </div>
        <label className="case-ligne">
          <input type="checkbox" checked={f.est_mineur} onChange={maj('est_mineur')} /> J'ai moins de 18 ans
        </label>
        {f.est_mineur && (
          <Champ id="parent" label="Téléphone d'un parent" erreur={champs.telephone_parent}>
            <input id="parent" type="tel" inputMode="tel" value={f.telephone_parent} onChange={maj('telephone_parent')} />
          </Champ>
        )}</>}
        <label className="case-ligne">
          <input type="checkbox" checked={f.accepte_conditions} onChange={maj('accepte_conditions')} />
          <span>J’accepte les <Link to="/conditions" target="_blank">règles de MathNexus</Link> (ce que nous gardons sur toi, et qui le voit)</span>
        </label>
        {champs.accepte_conditions && <p className="champ-erreur" role="alert">{champs.accepte_conditions}</p>}
        <MessageErreur erreur={erreur} />
        <button className="btn" type="submit" disabled={envoi}>
          {envoi ? 'Création…' : 'Créer mon compte'}
        </button>
        <p className="formulaire-pied">
          Déjà inscrit ? <Link to="/connexion">Connecte-toi</Link>
        </p>
      </form>
    </CadreNexus>
  )
}

export function Attente() {
  const { session, rafraichir } = useSession()
  const naviguer = useNavigate()
  const [verif, setVerif] = useState(false)
  if (session && session.destination.type !== 'attente') return <Navigate to={routePour(session.destination)} replace />
  return (
    <Cadre titre="Ton compte est en attente">
      <div className="encart">
        <p>
          Merci {session?.utilisateur.prenom} ! Ton prof doit valider ton compte. Dès que c'est fait, tu arriveras
          directement dans ta classe.
        </p>
        <button className="btn" type="button" disabled={verif}
          onClick={async () => {
            setVerif(true)
            const s = await rafraichir().finally(() => setVerif(false))
            if (s && s.destination.type !== 'attente') naviguer(routePour(s.destination), { replace: true })
          }}>
          {verif ? 'Vérification…' : 'Vérifier maintenant'}
        </button>
      </div>
    </Cadre>
  )
}

export function MotDePasse() {
  const { session, definir } = useSession()
  const naviguer = useNavigate()
  const [actuel, setActuel] = useState('')
  const [nouveau, setNouveau] = useState('')
  const { envoi, erreur, champs, lancer } = useEnvoi()
  return (
    <Cadre>
      <form className="carte-formulaire" noValidate onSubmit={(e) => {
        e.preventDefault()
        void lancer(async () => {
          const s = await api.post<Session>('moi/mot-de-passe/', { actuel, nouveau })
          definir(s)
          naviguer(routePour(s.destination), { replace: true })
        })
      }}>
        <CompteDuNavigateur compte={session?.utilisateur} />
        <h1>Choisis ton mot de passe</h1>
        <p className="lead">Choisis un mot de passe que toi seul connais, et retiens-le : ensuite, le provisoire ne marchera plus.</p>
        <Champ id="actuel" label="Mot de passe actuel" erreur={champs.actuel}>
          <ChampMotDePasse id="actuel" autoComplete="current-password" value={actuel} onChange={(e) => setActuel(e.target.value)} />
        </Champ>
        <Champ id="nouveau" label="Nouveau mot de passe" erreur={champs.nouveau}>
          <ChampMotDePasse id="nouveau" autoComplete="new-password" aria-describedby="regles-nouveau" value={nouveau} onChange={(e) => setNouveau(e.target.value)} />
          <ReglesMotDePasse mdp={nouveau} id="regles-nouveau" />
        </Champ>
        <MessageErreur erreur={erreur} />
        <button className="btn" type="submit" disabled={envoi}>Enregistrer</button>
      </form>
    </Cadre>
  )
}

export function ChoisirClasse() {
  const { definir } = useSession()
  const naviguer = useNavigate()
  const { donnees, erreur, chargement } = useDonnees(() => api.get<Groupe[]>('groupes/'), [])
  return (
    <Cadre titre="Dans quelle classe veux-tu travailler ?">
      {chargement && <Chargement />}
      <MessageErreur erreur={erreur} />
      <ul className="liste-cartes">
        {donnees?.map((g) => (
          <li key={g.id}>
            <button type="button" className="carte-choix" onClick={async () => {
              const s = await api.post<Session>('moi/groupe-courant/', { groupe: g.id })
              definir(s)
              naviguer(`/classe/${g.id}/tableau`)
            }}>
              <strong>{g.nom}</strong>
              <span>{g.organisation_nom} · {g.annee_libelle}</span>
            </button>
          </li>
        ))}
      </ul>
    </Cadre>
  )
}

export function AucuneClasse() {
  return (
    <Cadre titre="Aucune classe pour l'instant">
      <Vide hibou titre="Pas encore de classe" texte="Ton compte est actif mais n'est rattaché à aucune classe. Demande à ton prof de t'y ajouter." />
    </Cadre>
  )
}
