import { ParcoursDeLaClasse, SuppressionParcours } from './GestionParcours'
import { ResumeSuivi } from './SuiviEleves'
import { CouvertureVersion } from './Maitrise'
import type { EtatExercice, Figures } from '../lecteur/exercice'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, ErreurApi } from '../api/client'
import { Contenu } from '../lecteur/Contenu'
import { envoyerTus, type AutorisationEnvoi } from '../tus'
import type { Changements, CompteEnAttente, GroupeAdmin, ParcoursCatalogue, ResumeVersion, TableauAdmin } from '../api/types'
import { Decor } from '../composants/Decor'
import { choisirIllustration, Illustration } from '../illustrations'
import { apparenceMatiere } from '../matieres'
import { ETAPES_PUBLICATION, etatPublication, type EtapePublication } from '../publication'
import { BarreProgression, Cadre, Chargement, MessageErreur, useDonnees, Vide } from '../composants/communs'
import { lireListe, lienWhatsApp, messageCodeClasse } from '../utilitaires'
import { libelleNiveau, NIVEAUX_CLASSE } from '../niveaux'
import {
  A_CLASSER, classeDe, compter, ecrireFiltres, ETATS, filtrer, FILTRES_VIDES, grouperParClasse, lireFiltres, options, retourParcours, type Filtres,
} from '../rechercheParcours'

interface Referentiel {
  organisations: { id: string; nom: string }[]
  annees: { id: number; libelle: string; en_cours: boolean }[]
}


// --- Comptes en attente --------------------------------------------------------------

/** Les comptes en attente, à valider (dans l'accueil de l'administration). */
export function ListeComptesEnAttente({ change }: { change?: () => void }) {
  const comptes = useDonnees(() => api.get<CompteEnAttente[]>('admin/comptes-en-attente/'), [])
  const groupes = useDonnees(() => api.get<GroupeAdmin[]>('admin/groupes/'), [])
  const [choix, setChoix] = useState<Record<string, string>>({})
  const [erreur, setErreur] = useState<Error | null>(null)

  async function agir(id: string, action: 'valider' | 'refuser') {
    setErreur(null)
    try {
      await api.post(`admin/comptes/${id}/${action}/`, action === 'valider' && choix[id] ? { groupe: choix[id] } : undefined)
      comptes.recharger()
      change?.()
    } catch (e) {
      if (e instanceof ErreurApi && e.champs().groupe) setErreur(new Error(e.champs().groupe))
      else setErreur(e as Error)
    }
  }

  const actifs = groupes.donnees?.filter((g) => !g.archive) ?? []
  return (
    <section className="carte comptes-attente" aria-labelledby="titre-attente">
      <h2 id="titre-attente">Comptes en attente</h2>
      <MessageErreur erreur={comptes.erreur ?? erreur} />
      {comptes.chargement && <Chargement />}
      {comptes.donnees?.length === 0 && <Vide titre="Aucun compte en attente" texte="Les nouvelles inscriptions apparaîtront ici pour être validées." />}
      <ul className="liste-cartes">
        {comptes.donnees?.map((c) => (
          <li key={c.id} className="carte-compte">
            <p><strong>{c.prenom} {c.nom}</strong> · {c.telephone}</p>
            <p className="discret">
              {[c.niveau_declare, c.etablissement_frequente, c.telephone_parent && `parent : ${c.telephone_parent}`]
                .filter(Boolean).join(' · ') || 'Aucune précision'}
            </p>
            {c.demandes.length > 0 ? (
              <p>Demande : {c.demandes.map((d) => d.groupe_nom).join(', ')}</p>
            ) : (
              <label className="champ">
                Classe à attribuer
                <select value={choix[c.id] ?? ''} onChange={(e) => setChoix({ ...choix, [c.id]: e.target.value })}>
                  <option value="">Choisir…</option>
                  {actifs.map((g) => <option key={g.id} value={g.id}>{g.nom}</option>)}
                </select>
              </label>
            )}
            <div className="actions">
              <button type="button" className="btn" onClick={() => void agir(c.id, 'valider')}>Valider</button>
              <button type="button" className="btn ghost" onClick={() => {
                if (window.confirm(`Refuser et supprimer le compte de ${c.prenom} ${c.nom} ?`)) void agir(c.id, 'refuser')
              }}>Refuser</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

const NOMS_TACHES: Record<string, string> = { preparer_nuit: 'Carnets d’erreurs (nuit)', menage: 'Ménage (nuit)', creer_rappels: 'Rappels du matin' }

export function VueAccueilAdmin({ t }: { t: TableauAdmin }) {
  const indicateurs = [
    { nom: 'Comptes en attente', valeur: t.comptes_en_attente, note: t.comptes_en_attente ? 'à valider ci-dessous' : 'rien à valider', alerte: t.comptes_en_attente > 0 },
    { nom: 'Nouvelles connexions (7 j)', valeur: `${t.eleves_actifs_7j} / ${t.eleves}`, note: 'élèves ayant retapé leur mot de passe' },
    // Lot 25 : « Mot de passe oublié ? » ; le lien de la carte mène aux demandes, dans la page Élèves.
    ...(t.demandes_mot_de_passe ? [{ nom: 'Mots de passe oubliés', valeur: t.demandes_mot_de_passe, note: 'à traiter dans Élèves', alerte: true, lien: '/admin/eleves?demande=1' }] : []),
    { nom: 'Parcours publiés', valeur: t.parcours_publies, note: t.versions_a_relire ? `${t.versions_a_relire} version${t.versions_a_relire > 1 ? 's' : ''} à relire` : 'rien à relire', alerte: t.versions_a_relire > 0,
      lien: t.versions_a_relire ? '/admin/contenus?etat=a_relire' : '/admin/contenus' },
    { nom: 'Classes', valeur: t.classes, note: 'non archivées', lien: '/admin/classes' },
  ]
  return (
    <div className="indicateurs">
      {indicateurs.map((k) => {
        const contenu = (
          <>
            <span className="indicateur-nom">{k.nom}</span>
            <strong className="indicateur-valeur">{k.valeur}</strong>
            <span className="discret">{k.note}</span>
          </>
        )
        return 'lien' in k && k.lien
          ? <Link key={k.nom} to={k.lien} className={`indicateur${k.alerte ? ' alerte' : ''}`}>{contenu}</Link>
          : <div key={k.nom} className={`indicateur${k.alerte ? ' alerte' : ''}`}>{contenu}</div>
      })}
    </div>
  )
}

/** Lot 21 : l'accueil de l'administration. */
export function AccueilAdmin() {
  const t = useDonnees(() => api.get<TableauAdmin>('admin/tableau/'), [])
  const sante = useDonnees(() => api.get<{ etat: string; base: string; cache: string; disque: string }>('sante/'), [])
  const s = sante.donnees
  return (
    <Cadre>
      <section className="banniere banniere-accueil" aria-labelledby="titre-admin">
        <Decor />
        <div className="banniere-accueil-texte">
          <p className="banniere-date">{new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 id="titre-admin" className="cadre-titre">Administration</h1>
          <p>Comptes, classes, parcours et état du serveur, au même endroit.</p>
        </div>
        <div className="raccourcis">
          <Link className="btn" to="/admin/contenus">Trouver un parcours</Link>
          <Link className="btn ghost" to="/admin/eleves">Élèves</Link>
        </div>
      </section>
      {t.chargement && <Chargement lignes={1} />}
      <MessageErreur erreur={t.erreur} onReessayer={t.recharger} />
      {t.donnees && <VueAccueilAdmin t={t.donnees} />}
      <ResumeSuivi base="/admin/suivi" />
      <div className="accueil-haut">
        <ListeComptesEnAttente change={t.recharger} />
        <section className="carte" aria-labelledby="titre-serveur">
          <h2 id="titre-serveur">Serveur</h2>
          <ul className="etat-serveur">
            {(['base', 'cache', 'disque'] as const).map((k) => (
              <li key={k}><span className={`voyant ${s?.[k] === 'ok' ? 'ok' : s ? 'ko' : ''}`} aria-hidden="true" />
                <span>{{ base: 'Base de données', cache: 'Cache (Redis)', disque: 'Disque' }[k]}</span>
                <span className="discret">{s ? (s[k] === 'ok' ? 'bon' : 'problème') : '…'}</span></li>
            ))}
            {t.donnees?.taches.map((x) => (
              <li key={x.nom}><span className={`voyant ${x.statut === 'ok' ? 'ok' : x.statut ? 'ko' : ''}`} aria-hidden="true" />
                <span>{NOMS_TACHES[x.nom] ?? x.nom}</span>
                <span className="discret">{x.debut ? new Date(x.debut).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'pas encore passée'}</span></li>
            ))}
          </ul>
          <p className="discret">Sauvegarde, erreurs et disponibilité : suivies sur le serveur (B2, Sentry, UptimeRobot).</p>
        </section>
      </div>
    </Cadre>
  )
}

// --- Classes --------------------------------------------------------------------------

export function Classes() {
  const groupes = useDonnees(() => api.get<GroupeAdmin[]>('admin/groupes/'), [])
  const ref = useDonnees(() => api.get<Referentiel>('admin/referentiel/'), [])
  const catalogue = useDonnees(() => api.get<ParcoursCatalogue[]>('admin/contenus/parcours/'), [])
  const [f, setF] = useState({ nom: '', cycle: 'lycee', organisation: '', annee: '' })
  const [erreur, setErreur] = useState<Error | null>(null)
  const [ouverte, setOuverte] = useState<string | null>(null)

  async function creer(e: FormEvent) {
    e.preventDefault()
    setErreur(null)
    const r = ref.donnees
    try {
      await api.post('admin/groupes/', {
        ...f,
        organisation: f.organisation || r?.organisations[0]?.id,
        annee: Number(f.annee || r?.annees.find((a) => a.en_cours)?.id || r?.annees[0]?.id),
      })
      setF({ ...f, nom: '' })
      groupes.recharger()
    } catch (err) {
      setErreur(err as Error)
    }
  }

  return (
    <Cadre titre="Classes">
      <MessageErreur erreur={groupes.erreur ?? ref.erreur ?? erreur} />
      {ref.donnees && ref.donnees.organisations.length === 0 && (
        <p className="encart">Crée d'abord une organisation et une année scolaire dans l'administration Django (/gestion/).</p>
      )}
      <form className="ligne-formulaire" onSubmit={creer}>
        <input aria-label="Nom de la classe" placeholder="Terminale S2" value={f.nom} required
          onChange={(e) => setF({ ...f, nom: e.target.value })} />
        <select aria-label="Niveau" value={f.cycle} onChange={(e) => setF({ ...f, cycle: e.target.value })}>
          {Object.entries(NIVEAUX_CLASSE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select aria-label="Organisation" value={f.organisation} onChange={(e) => setF({ ...f, organisation: e.target.value })}>
          {ref.donnees?.organisations.map((o) => <option key={o.id} value={o.id}>{o.nom}</option>)}
        </select>
        <select aria-label="Année scolaire" value={f.annee} onChange={(e) => setF({ ...f, annee: e.target.value })}>
          {ref.donnees?.annees.map((a) => <option key={a.id} value={a.id}>{a.libelle}</option>)}
        </select>
        <button className="btn" type="submit">Créer la classe</button>
      </form>
      {groupes.chargement && <Chargement />}
      <ul className="liste-cartes">
        {groupes.donnees?.map((g) => (
          <li key={g.id} className="carte-classe">
            <div className="carte-classe-tete">
              <p><strong>{g.nom}</strong> · {libelleNiveau(g.cycle)} · {g.effectif} élève{g.effectif > 1 ? 's' : ''}</p>
              <p>Code d'inscription : <code className="code-classe">{g.code_inscription}</code>{' '}
                <button type="button" className="btn ghost petit" onClick={async () => {
                  if (!window.confirm("L'ancien code ne marchera plus. Continuer ?")) return
                  await api.post(`admin/groupes/${g.id}/regenerer-code/`)
                  groupes.recharger()
                }}>Nouveau code</button>{' '}
                <a className="btn ghost petit whatsapp" target="_blank" rel="noopener noreferrer"
                  href={lienWhatsApp(messageCodeClasse(g.nom, g.code_inscription))}>Envoyer le code (WhatsApp)</a>{' '}
                <a className="btn ghost petit" href={`/guide?code=${encodeURIComponent(g.code_inscription)}`} target="_blank" rel="noopener">Fiche à imprimer</a>
              </p>
              <button type="button" className="btn ghost petit" aria-expanded={ouverte === g.id}
                onClick={() => setOuverte(ouverte === g.id ? null : g.id)}>
                {ouverte === g.id ? 'Fermer' : 'Gérer'}
              </button>
            </div>
            {ouverte === g.id && <GestionClasse groupe={g} catalogue={catalogue.donnees ?? []} recharger={catalogue.recharger} />}
            {ouverte === g.id && <DupliquerClasse groupe={g} annees={ref.donnees?.annees ?? []} fini={groupes.recharger} />}
          </li>
        ))}
      </ul>
    </Cadre>
  )
}

/** Lot 16 : une nouvelle classe sur ce modèle (mêmes parcours et profs, sans élèves, nouveau code). */
export function DupliquerClasse({ groupe, annees, fini }: { groupe: GroupeAdmin; annees: { id: number; libelle: string }[]; fini: () => void }) {
  const [erreur, setErreur] = useState<Error | null>(null)
  const [message, setMessage] = useState('')
  async function dupliquer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    try {
      const r = await api.post<GroupeAdmin>(`admin/groupes/${groupe.id}/dupliquer/`, { nom: f.get('nom'), annee: Number(f.get('annee')) })
      setMessage(`Classe « ${r.nom} » créée (code ${r.code_inscription}, inscriptions fermées).`)
      fini()
    } catch (err) {
      setErreur(err instanceof ErreurApi ? new Error(Object.values(err.champs()).join(' ') || err.message) : (err as Error))
    }
  }
  return (
    <form className="ligne-formulaire" onSubmit={(e) => void dupliquer(e)} aria-label={`Dupliquer ${groupe.nom}`}>
      <input name="nom" aria-label="Nom de la nouvelle classe" defaultValue={groupe.nom} required maxLength={100} />
      <select name="annee" aria-label="Année de la nouvelle classe" defaultValue={annees[annees.length - 1]?.id}>
        {annees.map((a) => <option key={a.id} value={a.id}>{a.libelle}</option>)}
      </select>
      <button className="btn ghost" type="submit">Dupliquer la classe</button>
      {message && <span className="succes" role="status">{message}</span>}
      <MessageErreur erreur={erreur} />
    </form>
  )
}

function GestionClasse({ groupe, catalogue, recharger }: { groupe: GroupeAdmin; catalogue: ParcoursCatalogue[]; recharger: () => void }) {
  const [liste, setListe] = useState('')
  const [resultats, setResultats] = useState<{ telephone: string; etat: string; mot_de_passe_provisoire?: string }[] | null>(null)
  const [parcours, setParcours] = useState('')
  const [ouverture, setOuverture] = useState('tout')
  const [message, setMessage] = useState<string | null>(null)
  const [erreur, setErreur] = useState<Error | null>(null)
  const lignes = lireListe(liste)
  const publies = catalogue.filter((p) => p.versions.some((v) => v.statut === 'publiee'))
  // Lot 44 : les mêmes filtres que la page Parcours (classe, matière, recherche).
  const [filtres, setFiltres] = useState<Filtres>(FILTRES_VIDES)
  const proposes = filtrer(publies, filtres)

  return (
    <div className="gestion-classe">
      <section>
        <h3>Importer une liste d'élèves</h3>
        <p className="discret">Une ligne par élève : Prénom ; Nom ; Téléphone (copié depuis un tableur).</p>
        <textarea rows={5} value={liste} onChange={(e) => setListe(e.target.value)} aria-label="Liste des élèves"
          placeholder={'Fatou ; Ba ; 77 300 00 01\nIbou ; Fall ; 77 300 00 02'} />
        <button type="button" className="btn" disabled={!lignes.length} onClick={async () => {
          setErreur(null)
          try {
            const r = await api.post<{ resultats: typeof resultats }>(`admin/groupes/${groupe.id}/importer/`, { eleves: lignes })
            setResultats(r.resultats)
            setListe('')
          } catch (e) {
            setErreur(e as Error)
          }
        }}>Importer {lignes.length || ''} élève{lignes.length > 1 ? 's' : ''}</button>
        {resultats && (
          <div className="encart">
            <p><strong>Note ces mots de passe maintenant : ils ne seront plus affichés.</strong> Chacun est valable 7 jours et ne sert qu’à la première connexion : dès que l’élève a choisi le sien, le provisoire ne marche plus.</p>
            <ul className="liste-simple">
              {resultats.map((r) => (
                <li key={r.telephone}>
                  {r.telephone} · {r.etat === 'cree' ? <>mot de passe provisoire : <code>{r.mot_de_passe_provisoire}</code></> : 'compte existant rattaché'}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
      <ParcoursDeLaClasse groupe={groupe} catalogue={catalogue} change={() => { setMessage('Parcours détaché.'); recharger() }} />
      <section>
        <h3>Rattacher un parcours</h3>
        {/* Changer de filtre oublie le choix : sinon « Rattacher » porterait sur un parcours qui n'est plus affiché. */}
        <BarreFiltres catalogue={publies} filtres={filtres} changer={(f) => { setFiltres(f); setParcours('') }} sansEtat />
        <div className="ligne-formulaire">
          <select aria-label="Parcours" value={parcours} onChange={(e) => setParcours(e.target.value)}>
            <option value="">{proposes.length ? 'Choisir un parcours publié…' : 'Aucun parcours ne correspond'}</option>
            {grouperParClasse(proposes).flatMap(([classe, matieres]) => matieres.map(([matiere, liste]) => (
              <optgroup key={`${classe} ${matiere}`} label={`${classe} · ${matiere}`}>
                {liste.map((p) => {
                  const deja = p.groupes.includes(groupe.id)
                  return <option key={p.slug} value={p.slug} disabled={deja}>{p.titre}{deja ? ' (déjà rattaché)' : ''}</option>
                })}
              </optgroup>
            )))}
          </select>
          <select aria-label="Ouverture" value={ouverture} onChange={(e) => setOuverture(e.target.value)}>
            <option value="tout">Toutes les étapes ouvertes</option>
            <option value="progressive">Ouverture progressive (tu ouvres les étapes)</option>
          </select>
          <button type="button" className="btn" disabled={!parcours} onClick={async () => {
            setErreur(null)
            try {
              await api.post(`admin/groupes/${groupe.id}/parcours/`, { parcours, ouverture })
              setMessage('Parcours rattaché.')
              setParcours('')
              recharger()   // lot 46 : il apparaît tout de suite dans « Parcours de cette classe »
            } catch (e) {
              setErreur(e as Error)
            }
          }}>Rattacher</button>
        </div>
        {message && <p className="done-note" role="status">{message}</p>}
      </section>
      <MessageErreur erreur={erreur} />
    </div>
  )
}

// --- Contenus --------------------------------------------------------------------------

// Fonds des pastilles (texte blanc dessus). Le TEXTE coloré d'une étape passe par --etape-texte-0…3 (refonte.css),
// qui s'éclaircit le soir : ces quatre couleurs, écrites en dur, étaient illisibles sur fond bleu nuit (lot 35).
const COULEURS_ETAPES = ['#5b6382', '#b3400a', '#5a35a0', '#1b7a43']
const TEXTES_ETAPES = [
  ['Rédaction', 'Le cours s’écrit dans le projet Claude du parcours, puis se range dans son dépôt GitHub.', 'Hors de la plateforme'],
  ['Brouillon', 'Le dépôt envoie le paquet tout seul : une nouvelle version arrive ici, invisible des élèves.', 'Automatique'],
  ['Relecture', 'Tu parcours la version comme un élève, avec la liste de ce qui change et les contrôles.', 'Bouton « Relire »'],
  ['Publié', 'Un clic : les classes rattachées voient la nouvelle version ; la progression des élèves est gardée.', 'Bouton « Publier »'],
] as const

/** La frise d'un parcours : quatre traits, colorés jusqu'à l'étape atteinte. */
export function Frise({ etape }: { etape: EtapePublication }) {
  return (
    <span className="frise" role="img" aria-label={`Étape : ${ETAPES_PUBLICATION[etape]}`}>
      {[0, 1, 2, 3].map((i) => <span key={i} style={{ background: i <= etape ? COULEURS_ETAPES[etape] : undefined }} />)}
    </span>
  )
}

function ImportManuel({ fini }: { fini: () => void }) {
  const [problemes, setProblemes] = useState<string[]>([])
  const [erreur, setErreur] = useState<Error | null>(null)
  const [envoi, setEnvoi] = useState(false)
  async function importer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const champ = e.currentTarget.elements.namedItem('paquet') as HTMLInputElement
    const fichier = champ.files?.[0]
    if (!fichier) return
    setErreur(null)
    setProblemes([])
    setEnvoi(true)
    const donnees = new FormData()
    donnees.append('paquet', fichier)
    try {
      await api.post<ResumeVersion>('admin/contenus/import/', donnees)
      champ.value = ''
      fini()
    } catch (err) {
      if (err instanceof ErreurApi && Array.isArray(err.donnees.problemes)) setProblemes(err.donnees.problemes as string[])
      setErreur(err as Error)
    } finally {
      setEnvoi(false)
    }
  }
  return (
    <details className="carte avance">
      <summary>Avancé : importer un paquet à la main</summary>
      <p className="discret">
        Un <strong>paquet</strong> est le fichier .zip que le moteur fabrique à partir du dépôt d’un parcours. D’habitude il arrive tout seul
        (étape « Brouillon ») ; ce formulaire sert seulement si l’envoi automatique n’est pas réglé. Ce n’est ni un PDF ni une image :
        pour les séries et fiches en PDF, c’est la <Link to="/prof/bibliotheque">Bibliothèque</Link>.
      </p>
      <form className="ligne-formulaire" onSubmit={importer}>
        <input type="file" name="paquet" accept=".zip,application/zip" aria-label="Paquet de parcours (.zip)" required />
        <button className="btn" type="submit" disabled={envoi}>{envoi ? 'Import…' : 'Importer le paquet'}</button>
      </form>
      <MessageErreur erreur={erreur} />
      {problemes.length > 0 && <ul className="erreur liste-simple">{problemes.map((x) => <li key={x}>{x}</li>)}</ul>}
    </details>
  )
}

/** Lot 24 : une ligne de la liste des parcours (titre, classes, frise de publication, bouton). */
export function LigneParcours({ p, filtres = '', supprime }: { p: ParcoursCatalogue; filtres?: string; supprime?: () => void }) {
  const [suppression, setSuppression] = useState(false)
  const e = etatPublication(p.versions)
  const derniere = e.aRelire ?? e.publiee
  return (
    <li className={e.aRelire ? 'a-relire' : ''}>
      <span className="vignette-parcours" aria-hidden="true">
        <Illustration nom={choisirIllustration(p)} couleur={apparenceMatiere(p.matiere).couleur} />
      </span>
      <span className="liste-parcours-titre">
        <strong>{p.titre}</strong>
        <span className="discret">
          {[p.theme, classeDe(p) === A_CLASSER && libelleNiveau(p.cycle),
            p.groupes.length ? `suivi par ${p.groupes.length} classe${p.groupes.length > 1 ? 's' : ''}` : 'dans aucune classe'].filter(Boolean).join(' · ')}
          {e.publiee ? ` · v${e.publiee.numero} publiée` : ''}
          {e.aRelire ? ` · v${e.aRelire.numero} reçue le ${new Date(e.aRelire.importee_le).toLocaleDateString('fr-FR')}` : ''}
        </span>
      </span>
      <Frise etape={e.etape} />
      <span className="etat-publication" style={{ color: `var(--etape-texte-${e.etape})` }}>{ETAPES_PUBLICATION[e.etape]}</span>
      {derniere && (
        <Link className={`btn petit${e.aRelire ? '' : ' ghost'}`} to={`/admin/contenus/versions/${derniere.id}`} state={{ filtres }}>
          {e.aRelire ? (e.etape === 2 ? 'Continuer la relecture' : 'Relire') : 'Voir'}<span className="sr-only"> : {p.titre}</span>
        </Link>
      )}
      {supprime && !suppression && (
        <button type="button" className="btn petit danger" onClick={() => setSuppression(true)}>Supprimer<span className="sr-only"> : {p.titre}</span></button>
      )}
      {supprime && suppression && <SuppressionParcours slug={p.slug} fini={supprime} annuler={() => setSuppression(false)} />}
    </li>
  )
}

/** Une rangée de boutons : un toucher choisit, un second revient à « tout ». Un bouton qui ne donnerait rien est désactivé. */
function ChoixFiltre({ nom, tous, valeurs, actif, compte, choisir }: {
  nom: string; tous: string; valeurs: [string, string][]; actif: string; compte: (valeur: string) => number; choisir: (valeur: string) => void
}) {
  return (
    <div className="choix-filtre">
      <span className="choix-filtre-nom" aria-hidden="true">{nom}</span>
      <div className="segments" role="group" aria-label={nom}>
        {[['', tous] as [string, string], ...valeurs].map(([valeur, libelle]) => {
          const n = compte(valeur)
          return (
            <button key={valeur} type="button" aria-pressed={actif === valeur} disabled={n === 0 && actif !== valeur && valeur !== ''}
              onClick={() => choisir(actif === valeur ? '' : valeur)}>
              {libelle} <span className="choix-filtre-nombre">{n}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Lot 44 : recherche (sans accents), puis classe, matière et état en boutons, avec le nombre de parcours de chacun. */
export function BarreFiltres({ catalogue, filtres, changer, sansEtat = false }: {
  catalogue: ParcoursCatalogue[]; filtres: Filtres; changer: (f: Filtres) => void; sansEtat?: boolean
}) {
  const identite = (x: string): [string, string] => [x, x]
  const rangee = (champ: 'classe' | 'matiere' | 'etat') => ({
    actif: filtres[champ],
    compte: (valeur: string) => compter(catalogue, filtres, champ, valeur),
    choisir: (valeur: string) => changer({ ...filtres, [champ]: valeur }),
  })
  return (
    <div className="barre-filtres filtres-parcours" role="search" aria-label="Chercher un parcours">
      <input type="search" aria-label="Chercher un parcours" placeholder="Chercher un parcours (titre, thème…)"
        value={filtres.texte} onChange={(e) => changer({ ...filtres, texte: e.target.value })} />
      <ChoixFiltre nom="Classe" tous="Toutes" valeurs={options(catalogue, 'classe').map(identite)} {...rangee('classe')} />
      <ChoixFiltre nom="Matière" tous="Toutes" valeurs={options(catalogue, 'matiere').map(identite)} {...rangee('matiere')} />
      {!sansEtat && <ChoixFiltre nom="État" tous="Tous" valeurs={Object.entries(ETATS)} {...rangee('etat')} />}
    </div>
  )
}

/**
 * Les filtres de la page, recopiés dans l'adresse. L'état local commande l'affichage (la frappe reste immédiate) ;
 * l'adresse le suit, et le remplace quand elle change d'ailleurs (bouton Précédent, lien « Parcours » du menu).
 */
function useFiltresAdresse(): [Filtres, (f: Filtres) => void] {
  const [params, setParams] = useSearchParams()
  const [filtres, setFiltres] = useState<Filtres>(() => lireFiltres(params))
  const ecrit = useRef(params.toString())
  const adresse = params.toString()
  useEffect(() => {
    if (adresse === ecrit.current) return
    ecrit.current = adresse
    setFiltres(lireFiltres(new URLSearchParams(adresse)))
  }, [adresse])
  function changer(f: Filtres) {
    const suivants = ecrireFiltres(f)
    ecrit.current = suivants.toString()
    setFiltres(f)
    setParams(suivants, { replace: true })   // pas une page de plus dans l'historique à chaque lettre
  }
  return [filtres, changer]
}

export function VueContenus({ catalogue, recharger }: { catalogue: ParcoursCatalogue[]; recharger: () => void }) {
  const [filtres, setFiltres] = useFiltresAdresse()
  const trouves = filtrer(catalogue, filtres)
  const dansLAdresse = ecrireFiltres(filtres).toString()
  return (
    <div className="publication">
      <section className="carte liste-parcours-admin" aria-labelledby="titre-mes-parcours">
        <h2 id="titre-mes-parcours">Mes parcours ({catalogue.length})</h2>
        <BarreFiltres catalogue={catalogue} filtres={filtres} changer={setFiltres} />
        {dansLAdresse && (
          <p className="discret resultat-filtres">
            <span role="status">{trouves.length} parcours sur {catalogue.length}</span>
            <button type="button" className="lien-bouton" onClick={() => setFiltres(FILTRES_VIDES)}>Tout effacer</button>
          </p>
        )}
        {trouves.length === 0 && <p className="vide-recherche">Aucun parcours ne correspond.</p>}
        {grouperParClasse(trouves).map(([classe, matieres]) => (
          <details key={classe} className="groupe-matiere" open>
            <summary><span className="groupe-matiere-nom">{classe}</span> <span className="discret">{matieres.reduce((n, [, l]) => n + l.length, 0)}</span></summary>
            {matieres.map(([matiere, liste]) => (
              <div key={matiere}>
                <h3 className="groupe-discipline">{matiere}</h3>
                <ul>{liste.map((p) => <LigneParcours key={p.slug} p={p} filtres={dansLAdresse && `?${dansLAdresse}`} supprime={recharger} />)}</ul>
              </div>
            ))}
          </details>
        ))}
      </section>
      <details className="carte avance">
        <summary>Comment un parcours arrive chez les élèves</summary>
        <p className="discret intro-publication">Un parcours passe par quatre étapes. Rien n’arrive chez les élèves tant que tu n’as pas cliqué sur « Publier ».</p>
        <ol className="etapes-publication" aria-label="Les quatre étapes">
          {TEXTES_ETAPES.map(([nom, texte, ou], i) => (
            <li key={nom} className="carte" style={{ borderTopColor: COULEURS_ETAPES[i] }}>
              <span className="etape-num" style={{ background: COULEURS_ETAPES[i] }} aria-hidden="true">{i + 1}</span>
              <strong>{nom}</strong>
              <span className="discret">{texte}</span>
              <span className="etape-ou" style={{ color: `var(--etape-texte-${i})` }}>{ou}</span>
            </li>
          ))}
        </ol>
      </details>
      <ImportManuel fini={recharger} />
    </div>
  )
}

export function Contenus() {
  const catalogue = useDonnees(() => api.get<ParcoursCatalogue[]>('admin/contenus/parcours/'), [])
  return (
    <Cadre titre="Parcours">
      {catalogue.chargement && <Chargement />}
      <MessageErreur erreur={catalogue.erreur} onReessayer={catalogue.recharger} />
      {catalogue.donnees && <VueContenus catalogue={catalogue.donnees} recharger={catalogue.recharger} />}
    </Cadre>
  )
}

interface VersionDetail extends ResumeVersion { changements: Changements | null; parties: { cle: string; titre: string; etapes: { cle: string; titre: string }[] }[] }

/** Lot 21 : la relecture d'un brouillon — ce qui change, les contrôles, puis « Publier ». */
export function PanneauRelecture({ v, publier }: { v: VersionDetail; publier: () => Promise<void> }) {
  const [relu, setRelu] = useState(false)
  const [evals, setEvals] = useState(false)
  const [erreur, setErreur] = useState<Error | null>(null)
  const c = v.changements
  const aEvals = !c || c.evaluations_ajoutees.length > 0
  const pret = relu && (evals || !aEvals)
  return (
    <section className="carte relecture" aria-labelledby="titre-relecture">
      <p className="etiquette-section">En relecture · version {v.numero}</p>
      <h2 id="titre-relecture">Avant de publier</h2>
      <div className="relecture-grille">
        <div>
          <h3>{c ? `Ce qui change depuis la version ${c.depuis}` : 'Première version de ce parcours'}</h3>
          {c && (
            <ul className="liste-changements">
              {c.ajoutees.map((e) => <li key={`a${e.cle}`}><span className="chg ajout">Ajoutée</span>{e.titre}</li>)}
              {c.modifiees.map((e) => <li key={`m${e.cle}`}><span className="chg modif">Modifiée</span>{e.titre}</li>)}
              {c.retirees.map((e) => <li key={`r${e.cle}`}><span className="chg retrait">Retirée</span>{e.titre} <span className="discret">(la progression des élèves sur cette étape est gardée)</span></li>)}
              {c.evaluations_ajoutees.length > 0 && <li><span className="chg ajout">Évaluations</span>{c.evaluations_ajoutees.length} nouvelle{c.evaluations_ajoutees.length > 1 ? 's' : ''}</li>}
              {!c.ajoutees.length && !c.modifiees.length && !c.retirees.length && !c.evaluations_ajoutees.length && <li className="discret">Aucune étape changée (mise en page ou réglages seulement).</li>}
            </ul>
          )}
          {!c && <p className="discret">{v.nombre_etapes} étapes : relis-les dans la colonne de droite.</p>}
        </div>
        <fieldset className="controles">
          <legend>Contrôles</legend>
          <p className="controle ok"><span aria-hidden="true">✓</span> Le paquet est valide (contrôlé à la réception)</p>
          <p className="controle ok"><span aria-hidden="true">✓</span> Les clés des étapes publiées sont gardées (la progression suit)</p>
          <label className="case-ligne"><input type="checkbox" checked={relu} onChange={(e) => setRelu(e.target.checked)} /> J’ai relu les étapes nouvelles ou modifiées</label>
          {aEvals && <label className="case-ligne"><input type="checkbox" checked={evals} onChange={(e) => setEvals(e.target.checked)} /> J’ai fait les évaluations nouvelles</label>}
        </fieldset>
      </div>
      <MessageErreur erreur={erreur} />
      <div className="relecture-pied">
        <button type="button" className="btn succes-btn" disabled={!pret} onClick={() => { setErreur(null); publier().catch((e) => setErreur(e as Error)) }}>
          Publier la version {v.numero}
        </button>
      </div>
    </section>
  )
}

/** Aperçu d'une version (brouillon compris), étape par étape ; ouvrir un brouillon commence sa relecture. */
export function ApercuVersion() {
  const { version = '' } = useParams()
  const naviguer = useNavigate()
  const retour = retourParcours(useLocation().state)   // lot 44 : la liste, avec ses filtres
  const v = useDonnees(async () => {
    const d = await api.get<VersionDetail>(`admin/contenus/versions/${version}/`)
    if (d.statut === 'brouillon' && !d.relecture_le) {
      const r = await api.post<ResumeVersion>(`admin/contenus/versions/${version}/relecture/`)
      return { ...d, relecture_le: r.relecture_le }
    }
    return d
  }, [version])
  const [cle, setCle] = useState<string | null>(null)
  const etape = useDonnees(() => (cle ? api.get<{ titre: string; html: string; figures?: Figures; exercices?: EtatExercice[] }>(`admin/contenus/versions/${version}/etapes/${cle}/`) : Promise.resolve(undefined)), [version, cle])
  // Lot 37 : « Voir comme un élève » (tests à passer, corrigés dans le navigateur) ou « Voir les corrigés ».
  const [modeEleve, setModeEleve] = useState(false)
  async function publier() {
    await api.post(`admin/contenus/versions/${version}/publier/`)
    naviguer(retour)
  }
  return (
    <Cadre titre={v.donnees ? `Relecture · ${v.donnees.parcours_titre} v${v.donnees.numero}` : 'Aperçu'}>
      <p className="fil"><Link to={retour}>Parcours</Link></p>
      <MessageErreur erreur={v.erreur ?? etape.erreur} />
      {v.donnees?.statut === 'brouillon' && <PanneauRelecture v={v.donnees} publier={publier} />}
      {v.donnees?.statut === 'publiee' && <p className="encart">Version publiée : c’est celle que voient les élèves.</p>}
      <CouvertureVersion version={version} />
      <div className="choix-apercu" role="group" aria-label="Façon de relire">
        <button type="button" className={modeEleve ? 'btn ghost petit' : 'btn petit'} aria-pressed={!modeEleve} onClick={() => setModeEleve(false)}>Voir les corrigés</button>
        <button type="button" className={modeEleve ? 'btn petit' : 'btn ghost petit'} aria-pressed={modeEleve} onClick={() => setModeEleve(true)}>Voir comme un élève</button>
        {modeEleve && <span className="discret">Les tests se passent comme un élève ; rien n’est enregistré.</span>}
      </div>
      <div className="chapitre-grille">
        <section className="lesson carte">
          {!cle && <p className="discret">Choisis une étape à droite pour la lire comme un élève.</p>}
          {etape.donnees && <><h2>{etape.donnees.titre}</h2><Contenu key={modeEleve ? 'eleve' : 'corrige'} html={etape.donnees.html} prefixeNotes="apercu" apercuVersion={version} apercuEleve={modeEleve} figures={etape.donnees.figures} apercuExercices={etape.donnees.exercices} /></>}
        </section>
        <aside className="carte">
          {v.donnees?.parties.map((p) => (
            <div key={p.cle}>
              <p className="nav-part">{p.titre}</p>
              <ul className="liste-simple">
                {p.etapes.map((e) => {
                  const change = v.donnees?.changements && [...v.donnees.changements.ajoutees, ...v.donnees.changements.modifiees].some((x) => x.cle === e.cle)
                  return <li key={e.cle}><button type="button" className="lien-bouton" aria-pressed={cle === e.cle} onClick={() => setCle(e.cle)}>{e.titre}{change ? ' ·  à relire' : ''}</button></li>
                })}
              </ul>
            </div>
          ))}
        </aside>
      </div>
    </Cadre>
  )
}

interface VideoAdmin { id: string; titre: string; parcours: string | null; bunny_id: string; statut: 'envoi' | 'encodage' | 'prete' | 'echec'; duree_s: number | null; fragment: string }
const STATUTS_VIDEO: Record<VideoAdmin['statut'], string> = { envoi: 'Envoi', encodage: 'Encodage…', prete: 'Prête', echec: 'Échec' }

/** Lot 7 : les vidéos Bunny Stream. Le fichier part directement du navigateur vers Bunny (tus.ts). */
export function Videos() {
  const liste = useDonnees(() => api.get<{ configure: boolean; videos: VideoAdmin[] }>('admin/videos/'), [])
  const catalogue = useDonnees(() => api.get<{ slug: string; titre: string }[]>('admin/contenus/parcours/'), [])
  const [progres, setProgres] = useState<number | null>(null)
  const [erreur, setErreur] = useState<Error | null>(null)
  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formulaire = e.currentTarget
    const f = new FormData(formulaire)
    const fichier = f.get('fichier') as File
    setErreur(null)
    try {
      const v = await api.post<VideoAdmin & { envoi: AutorisationEnvoi }>('admin/videos/', { titre: f.get('titre'), parcours: f.get('parcours') || null })
      setProgres(0)
      await envoyerTus(fichier, v.envoi, setProgres)
      await api.post(`admin/videos/${v.id}/envoyee/`)
      formulaire.reset()
      liste.recharger()
    } catch (err) { setErreur(err as Error) } finally { setProgres(null) }
  }
  return (
    <Cadre titre="Vidéos">
      {liste.donnees && !liste.donnees.configure && (
        <p className="encart">Bunny Stream n’est pas encore configuré : renseigne BUNNY_BIBLIOTHEQUE, BUNNY_CLE_API et BUNNY_CLE_JETON dans le .env du serveur (deploiement/README.md, section 12).</p>
      )}
      {liste.donnees?.configure && (
        <form className="carte formulaire" onSubmit={(e) => void envoyer(e)}>
          <h2>Ajouter une vidéo</h2>
          <div className="grille-2">
            <label className="champ">Titre<input name="titre" required maxLength={200} /></label>
            <label className="champ">Parcours
              <select name="parcours"><option value="">—</option>{catalogue.donnees?.map((p) => <option key={p.slug} value={p.slug}>{p.titre}</option>)}</select>
            </label>
          </div>
          <label className="champ">Fichier vidéo<input type="file" name="fichier" accept="video/*" required /></label>
          {progres !== null && <BarreProgression valeur={Math.round(progres * 100)} total={100} libelle="Envoi de la vidéo" texte={`${Math.round(progres * 100)} %`} />}
          <MessageErreur erreur={erreur} />
          <button className="btn" type="submit" disabled={progres !== null}>Envoyer</button>
        </form>
      )}
      <MessageErreur erreur={liste.erreur} onReessayer={liste.recharger} />
      {liste.donnees && liste.donnees.videos.length > 0 && (
        <table className="tableau">
          <thead><tr><th>Titre</th><th>Parcours</th><th>État</th><th>À mettre dans le contenu</th><th /></tr></thead>
          <tbody>{liste.donnees.videos.map((v) => (
            <tr key={v.id}>
              <td>{v.titre}</td><td>{v.parcours ?? '—'}</td>
              <td>{STATUTS_VIDEO[v.statut]}{v.duree_s ? ` · ${Math.round(v.duree_s / 60)} min` : ''}</td>
              <td><code>{v.fragment}</code></td>
              <td><button type="button" className="btn ghost petit" onClick={() => { if (window.confirm(`Supprimer « ${v.titre} » (chez Bunny aussi) ?`)) void api.delete(`admin/videos/${v.id}/`).then(liste.recharger) }}>Supprimer</button></td>
            </tr>))}
          </tbody>
        </table>
      )}
    </Cadre>
  )
}
