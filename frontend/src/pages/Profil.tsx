/**
 * « Moi » (lot 39, refait au lot 40) : qui je suis, puis de grandes lignes vers une page chacune : mot de passe,
 * affichage, appareils, aide. Une page = une chose à faire. Pour changer son nom, son numéro ou sa classe, on
 * s'adresse à l'administration (décision d'Alseny).
 *
 * `Moi`, `FormulaireMotDePasse` et `ReglagesComplets` sont testés sans coquille ; les `Page…` les posent dedans.
 */
import { useState, type FormEvent } from 'react'
import { api, ErreurApi } from '../api/client'
import type { Session, Utilisateur } from '../api/types'
import { ChampMotDePasse, CompteDuNavigateur, ReglesMotDePasse, reglesMotDePasse } from '../composants/ChampMotDePasse'
import { Cadre, Retour } from '../composants/communs'
import { HibouHumeur } from '../composants/Hibou'
import { LigneAction } from './Tableaux'
import { ChoixTheme } from '../composants/Themes'
import { enregistrerPreferences, lirePreferences, type Preferences, type Taille } from '../preferences'
import { surveillerRappels } from '../pwa'
import { useSession } from '../session'
import type { NomsDuCompte } from '../identifiant'
import { telephoneLisible } from '../utilitaires'

function role(u: Utilisateur): string {
  if (u.est_admin) return 'Administrateur'
  if (u.enseigne) return u.classes_eleve.length ? 'Prof (et élève)' : 'Prof'
  return 'Élève'
}

export function Moi({ utilisateur: u, deconnecter }: { utilisateur: Utilisateur; deconnecter: () => void }) {
  const eleve = !u.est_admin && !u.enseigne
  return (
    <div className="moi">
      <section className="moi-identite" aria-labelledby="titre-identite">
        <span className="avatar grand" aria-hidden="true">{((u.prenom[0] ?? '') + (u.nom[0] ?? '')).toUpperCase()}</span>
        <div>
          <h2 id="titre-identite">{u.prenom} {u.nom}</h2>
          <p>{u.classes_eleve.length > 0 ? u.classes_eleve.map((c) => c.nom).join(', ') : role(u)}</p>
          <p className="discret">{u.telephone ? telephoneLisible(u.telephone) : u.identifiant}{!eleve && ` · ${role(u)}`}</p>
        </div>
      </section>
      <LigneAction vers="/compte/mot-de-passe" icone="cle" titre="Mon mot de passe" detail="Le changer" />
      <LigneAction vers="/compte/affichage" icone="affichage" titre="Affichage" detail="Clair ou sombre, taille du texte, hibou" />
      <LigneAction vers="/compte/securite" icone="securite" titre="Mes appareils" detail={eleve ? 'Fermer mon compte ailleurs' : 'Double authentification, autres appareils'} />
      {eleve && u.classes_eleve.length > 1 && <LigneAction vers="/choisir" icone="echanger" titre="Changer de classe" detail={`${u.classes_eleve.length} classes`} />}
      <LigneAction vers="/guide" icone="guide" titre="Aide" detail="Comment ça marche" />
      <button type="button" className="btn ghost btn-grand" onClick={deconnecter}>Me déconnecter</button>
      <p className="discret">Ton nom, ton numéro ou ta classe à corriger ? Demande à l’administration de MathNexus.</p>
    </div>
  )
}

export function FormulaireMotDePasse({ compte, apres }: { compte?: NomsDuCompte; apres?: (s: Session) => void }) {
  const [erreur, setErreur] = useState('')
  const [fait, setFait] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [actuel, setActuel] = useState('')
  const [nouveau, setNouveau] = useState('')

  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFait(false)
    const manque = reglesMotDePasse(nouveau).filter((r) => !r.ok)
    if (!actuel) { setErreur('Écris ton mot de passe actuel.'); return }
    if (manque.length) { setErreur(`Il manque : ${manque.map((r) => r.texte.toLowerCase()).join(', ')}.`); return }
    setErreur('')
    setEnvoi(true)
    try {
      const s = await api.post<Session>('moi/mot-de-passe/', { actuel, nouveau })
      setActuel('')
      setNouveau('')
      setFait(true)
      apres?.(s)
    } catch (err) {
      setErreur(err instanceof ErreurApi ? (Object.values(err.champs()).join(' ') || err.message) : 'Le changement n’a pas abouti. Réessaie.')
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <form className="pile page-etroite" onSubmit={(e) => void envoyer(e)} noValidate>
      <CompteDuNavigateur compte={compte} />
      <div className="champ">
        <label htmlFor="mdp-actuel">Mot de passe actuel</label>
        <ChampMotDePasse id="mdp-actuel" autoComplete="current-password" required value={actuel} onChange={(e) => setActuel(e.target.value)} />
      </div>
      <div className="champ">
        <label htmlFor="mdp-nouveau">Nouveau mot de passe</label>
        <ChampMotDePasse id="mdp-nouveau" autoComplete="new-password" required aria-describedby="regles-mdp" value={nouveau} onChange={(e) => setNouveau(e.target.value)} />
        <ReglesMotDePasse mdp={nouveau} id="regles-mdp" />
      </div>
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      {fait && <p className="succes" role="status">C’est changé. Tes autres appareils ont été déconnectés.</p>}
      <button type="submit" className="btn btn-grand" disabled={envoi}>{envoi ? 'Changement…' : 'Changer mon mot de passe'}</button>
    </form>
  )
}

const SIMPLES = [
  { id: 'auto', nom: 'Auto', texte: 'Clair le jour, sombre la nuit, comme ton téléphone.' },
  { id: 'clair', nom: 'Clair', texte: 'Fond clair, bien lisible en plein jour.' },
  { id: 'sombre', nom: 'Sombre', texte: 'Fond sombre, plus doux pour les yeux le soir.' },
]
const TAILLES_SIMPLES: { id: Taille; nom: string }[] = [
  { id: 'petit', nom: 'Petit' }, { id: 'normal', nom: 'Normal' }, { id: 'grand', nom: 'Grand' }, { id: 'tres-grand', nom: 'Très grand' },
]

function Notifications() {
  const [etat, setEtat] = useState(typeof Notification === 'undefined' ? 'impossible' : Notification.permission)
  if (etat === 'impossible') return null
  return (
    <section aria-labelledby="titre-rappels">
      <h2 id="titre-rappels">Rappels</h2>
      {etat === 'granted' && <p>Tu reçois un rappel pour tes devoirs quand MathNexus est ouvert.</p>}
      {etat === 'denied' && <p>Les rappels sont bloqués dans les réglages de ton navigateur.</p>}
      {etat === 'default' && (
        <button type="button" className="btn ghost" onClick={() => void Notification.requestPermission().then((p) => { setEtat(p); if (p === 'granted') surveillerRappels() })}>
          Recevoir un rappel pour mes devoirs
        </button>
      )}
    </section>
  )
}

export function ReglagesComplets() {
  const [prefs, setPrefs] = useState<Preferences>(lirePreferences)
  const choisir = (p: Preferences) => { setPrefs(p); enregistrerPreferences(p) }
  const simple = SIMPLES.find((t) => t.id === prefs.theme)
  const [toutes, setToutes] = useState(!simple)
  return (
    <div className="reglages-page page-etroite">
      <section aria-labelledby="titre-couleurs">
        <h2 id="titre-couleurs">Couleurs</h2>
        <div className="choix-simples" role="group" aria-label="Couleurs">
          {SIMPLES.map((t) => (
            <button key={t.id} type="button" aria-pressed={prefs.theme === t.id} onClick={() => choisir({ ...prefs, theme: t.id })}>
              <span className={`pastille-theme ${t.id}`} aria-hidden="true" />{t.nom}
            </button>
          ))}
        </div>
        {simple && <p className="discret">{simple.texte}</p>}
        <button type="button" className="lien-bouton" aria-expanded={toutes} onClick={() => setToutes(!toutes)}>{toutes ? 'Moins de couleurs' : 'Plus de couleurs'}</button>
        {toutes && <ChoixTheme valeur={prefs.theme} choisir={(theme) => choisir({ ...prefs, theme })} />}
      </section>
      <section aria-labelledby="titre-taille">
        <h2 id="titre-taille">Taille du texte</h2>
        <div className="choix-simples" role="group" aria-label="Taille du texte">
          {TAILLES_SIMPLES.map((t) => (
            <button key={t.id} type="button" aria-pressed={prefs.taille === t.id} onClick={() => choisir({ ...prefs, taille: t.id })}>{t.nom}</button>
          ))}
        </div>
        <p>Voici la taille de tes leçons.</p>
      </section>
      <section aria-labelledby="titre-hibou">
        <h2 id="titre-hibou">Le hibou</h2>
        <button type="button" className="interrupteur" role="switch" aria-checked={prefs.hibou} onClick={() => choisir({ ...prefs, hibou: !prefs.hibou })}>
          <HibouHumeur key={String(prefs.hibou)} humeur="attentif" taille="petit" />
          <span>Il bouge et réagit à mes réponses</span>
          <strong aria-hidden="true">{prefs.hibou ? 'Oui' : 'Non'}</strong>
        </button>
      </section>
      <Notifications />
      <p className="discret">Tes choix restent sur cet appareil.</p>
    </div>
  )
}

export function PageProfil() {
  const { session, deconnecter } = useSession()
  if (!session) return null
  const u = session.utilisateur
  return <Cadre titre={u.est_admin || u.enseigne ? 'Mon profil' : 'Moi'}><Moi utilisateur={u} deconnecter={() => void deconnecter()} /></Cadre>
}

export function PageMotDePasse() {
  const { session, definir } = useSession()
  return (
    <Cadre titre="Mon mot de passe">
      <Retour vers="/compte/profil" libelle="Retour" />
      <FormulaireMotDePasse compte={session?.utilisateur} apres={definir} />
    </Cadre>
  )
}

export function PageAffichage() {
  return (
    <Cadre titre="Affichage">
      <Retour vers="/compte/profil" libelle="Retour" />
      <ReglagesComplets />
    </Cadre>
  )
}
