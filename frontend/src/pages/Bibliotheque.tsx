/**
 * Lot 20 : la bibliothèque du prof. Ses matières, leurs chapitres, et les documents PDF de chacun (séries, fiches,
 * ressources ; sujets d'examen et de concours au niveau de la matière). Un document déposé dans un chapitre apparaît
 * dans toutes les classes qui suivent ce chapitre ; on peut le masquer pour une classe. Les droits sont vérifiés par
 * le serveur (bibliotheque.py) : cette page ne fait que proposer ce que le serveur acceptera.
 */
import { useRef, useState, type DragEvent, type FormEvent } from 'react'
import { api } from '../api/client'
import type { MatiereBibliotheque, RessourceDoc, TypeRessource } from '../api/types'
import { Cadre, Chargement, MessageErreur, useDonnees, Vide } from '../composants/communs'
import { apparenceMatiere } from '../matieres'
import { LigneRessource } from './Chapitre'

const TYPES: { id: TypeRessource; nom: string }[] = [
  { id: 'serie', nom: "Série d'exercices" },
  { id: 'fiche', nom: 'Fiche de cours' },
  { id: 'ressource', nom: 'Ressource' },
  { id: 'sujet', nom: "Sujet d'examen ou de concours" },
]

/** Le titre proposé à partir du nom du fichier : « serie-3_complexes.pdf » → « Serie 3 complexes ». */
export function titreDepuisFichier(nom: string): string {
  const base = nom.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
  return base ? base[0].toUpperCase() + base.slice(1) : ''
}

interface Choix { matiere: number; parcours: string }

function FormulaireDepot({ choix, aucunChapitre, fini }: { choix: Choix; aucunChapitre: boolean; fini: () => void }) {
  const [fichier, setFichier] = useState<File | null>(null)
  const [titre, setTitre] = useState('')
  const [type, setType] = useState<TypeRessource>(aucunChapitre ? 'sujet' : 'serie')
  const [visibilite, setVisibilite] = useState<'plus-tard' | 'maintenant' | 'date'>('plus-tard')
  const [survol, setSurvol] = useState(false)
  const [erreur, setErreur] = useState<Error | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const entree = useRef<HTMLInputElement>(null)

  function choisir(f: File | undefined) {
    if (!f) return
    setFichier(f)
    if (!titre) setTitre(titreDepuisFichier(f.name))
  }
  function deposerFichier(e: DragEvent) {
    e.preventDefault()
    setSurvol(false)
    choisir(e.dataTransfer.files[0])
  }
  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!fichier) return
    const formulaire = e.currentTarget
    const f = new FormData(formulaire)
    const d = new FormData()
    d.set('matiere', String(choix.matiere))
    d.set('parcours', choix.parcours === 'aucun' ? '' : choix.parcours)
    d.set('type', type)
    d.set('titre', titre)
    d.set('description', String(f.get('description') ?? ''))
    if (type === 'sujet') {
      d.set('examen', String(f.get('examen') ?? ''))
      if (f.get('annee')) d.set('annee', String(f.get('annee')))
    }
    d.set('enonce', fichier)
    const corrige = f.get('corrige')
    if (corrige instanceof File && corrige.size) d.set('corrige', corrige)
    if (visibilite === 'maintenant') d.set('corrige_maintenant', 'true')
    if (visibilite === 'date' && f.get('date_corrige')) d.set('corrige_publie_le', new Date(String(f.get('date_corrige'))).toISOString())
    d.set('publier', f.get('publier') ? 'true' : 'false')
    setEnvoi(true)
    setErreur(null)
    try {
      await api.post<RessourceDoc>('bibliotheque/ressources/', d)
      setFichier(null)
      setTitre('')
      formulaire.reset()
      fini()
    } catch (err) {
      setErreur(err as Error)
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <form className="carte depot" onSubmit={(e) => void envoyer(e)}>
      <label className={`zone-depot${survol ? ' survol' : ''}${fichier ? ' pleine' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setSurvol(true) }} onDragLeave={() => setSurvol(false)} onDrop={deposerFichier}>
        <span className="zone-depot-icone" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></svg>
        </span>
        <span className="zone-depot-texte">
          <strong>{fichier ? fichier.name : 'Glisse un PDF ici'}</strong>
          <span className="discret">{fichier ? `${Math.round(fichier.size / 1024)} Ko · clique pour en choisir un autre` : 'ou clique pour le choisir · 10 Mo au plus'}</span>
        </span>
        <input ref={entree} type="file" accept="application/pdf" className="sr-only" aria-label="Fichier PDF à déposer"
          onChange={(e) => choisir(e.target.files?.[0])} />
      </label>
      {fichier && (
        <div className="depot-champs">
          <div className="grille-2">
            <label className="champ">Titre<input value={titre} onChange={(e) => setTitre(e.target.value)} required maxLength={200} /></label>
            <label className="champ">Type
              <select value={type} onChange={(e) => setType(e.target.value as TypeRessource)}>
                {TYPES.map((t) => <option key={t.id} value={t.id}>{t.nom}</option>)}
              </select>
            </label>
            {type === 'sujet' && <label className="champ">Examen<input name="examen" placeholder="Bac, Concours, Devoir commun…" maxLength={60} /></label>}
            {type === 'sujet' && <label className="champ">Année<input name="annee" type="number" min={1950} max={2100} /></label>}
            <label className="champ">Corrigé (facultatif)<input name="corrige" type="file" accept="application/pdf" /></label>
            <label className="champ">Corrigé visible par les élèves
              <select value={visibilite} onChange={(e) => setVisibilite(e.target.value as typeof visibilite)}>
                <option value="plus-tard">Quand je le publierai</option>
                <option value="maintenant">Tout de suite</option>
                <option value="date">À une date</option>
              </select>
            </label>
            {visibilite === 'date' && <label className="champ">Date de publication du corrigé<input name="date_corrige" type="datetime-local" required /></label>}
          </div>
          <label className="champ">Description (facultatif)<input name="description" maxLength={500} /></label>
          <div className="depot-pied">
            <label className="case-ligne"><input type="checkbox" name="publier" defaultChecked /> Publier tout de suite (sinon : brouillon, invisible des élèves)</label>
            <button className="btn" type="submit" disabled={envoi || !titre}>{envoi ? 'Envoi…' : 'Déposer'}</button>
          </div>
        </div>
      )}
      <MessageErreur erreur={erreur} />
    </form>
  )
}

export function VueBibliotheque({ matieres }: { matieres: MatiereBibliotheque[] }) {
  const premiere = matieres[0]
  const [choix, setChoix] = useState<Choix | null>(premiere ? { matiere: premiere.id, parcours: premiere.chapitres[0]?.slug ?? 'aucun' } : null)
  const docs = useDonnees(
    () => (choix ? api.get<RessourceDoc[]>(`bibliotheque/ressources/?matiere=${choix.matiere}&parcours=${choix.parcours}`) : Promise.resolve([])),
    [choix?.matiere, choix?.parcours],
  )
  const [erreur, setErreur] = useState<Error | null>(null)
  if (!premiere || !choix) return <Vide titre="Aucune matière" texte="Tu n'es affecté à aucune matière pour l'instant : l'administrateur s'en charge." />
  const m = matieres.find((x) => x.id === choix.matiere) ?? premiere
  const chapitre = m.chapitres.find((c) => c.slug === choix.parcours)

  async function agir(f: () => Promise<unknown>) {
    setErreur(null)
    try { await f(); docs.recharger() } catch (e) { setErreur(e as Error) }
  }
  const modifier = (r: RessourceDoc, corps: object) => agir(() => api.patch(`bibliotheque/ressources/${r.id}/`, corps))

  return (
    <div className="bibliotheque">
      <nav className="carte arbre" aria-label="Matières et chapitres">
        {matieres.map((x) => {
          const a = apparenceMatiere(x.nom)
          return (
            <div key={x.id} className="arbre-matiere">
              <p className="arbre-titre"><span className="arbre-pastille" style={{ background: a.couleur }} aria-hidden="true" />{x.nom}</p>
              <ul>
                {x.chapitres.map((c) => (
                  <li key={c.slug}>
                    <button type="button" aria-current={choix.matiere === x.id && choix.parcours === c.slug ? 'true' : undefined}
                      onClick={() => setChoix({ matiere: x.id, parcours: c.slug })}>
                      <span>{c.titre}</span><span className="arbre-compte">{c.documents}</span>
                    </button>
                  </li>
                ))}
                <li>
                  <button type="button" aria-current={choix.matiere === x.id && choix.parcours === 'aucun' ? 'true' : undefined}
                    onClick={() => setChoix({ matiere: x.id, parcours: 'aucun' })}>
                    <span>Examens et concours</span><span className="arbre-compte">{x.sans_chapitre}</span>
                  </button>
                </li>
              </ul>
            </div>
          )
        })}
      </nav>

      <div className="bibliotheque-corps">
        <div>
          <p className="fil">{m.nom}{m.classes.length ? ` · ${m.classes.map((c) => c.nom).join(', ')}` : ''}</p>
          <h2 className="bibliotheque-titre">{chapitre ? chapitre.titre : 'Examens et concours'}</h2>
          <p className="discret">{chapitre
            ? 'Ces documents apparaissent dans l’onglet « Séries » ou « Ressources » du chapitre, pour toutes les classes qui le suivent.'
            : 'Sujets d’examen, de concours et devoirs communs : ils apparaissent dans « Mes cours » de la matière.'}</p>
        </div>
        <FormulaireDepot key={`${choix.matiere}-${choix.parcours}`} choix={choix} aucunChapitre={!chapitre} fini={docs.recharger} />
        <MessageErreur erreur={erreur ?? docs.erreur} />
        {docs.chargement && <Chargement lignes={2} />}
        {docs.donnees?.length === 0 && <Vide titre="Aucun document ici" texte="Dépose le premier PDF ci-dessus." />}
        <div className="liste-series">
          {docs.donnees?.map((r) => (
            <LigneRessource key={r.id} r={r} actions={
              <>
                {r.modifiable && (r.publiee
                  ? <button type="button" className="btn ghost petit" onClick={() => void modifier(r, { publier: false })}>Repasser en brouillon</button>
                  : <button type="button" className="btn petit" onClick={() => void modifier(r, { publier: true })}>Publier</button>)}
                {r.modifiable && r.a_corrige && !r.corrige_disponible && (
                  <button type="button" className="btn ghost petit" onClick={() => void modifier(r, { publier_corrige: true })}>Publier le corrigé</button>
                )}
                {m.classes.map((c) => {
                  const masquee = r.masquee_pour?.includes(c.id)
                  return (
                    <button key={c.id} type="button" className="btn ghost petit" aria-pressed={masquee}
                      onClick={() => void modifier(r, { masquer_pour: c.id, masque: !masquee })}>
                      {masquee ? `Afficher pour ${c.nom}` : `Masquer pour ${c.nom}`}
                    </button>
                  )
                })}
                {r.modifiable && (
                  <button type="button" className="btn danger petit" onClick={() => { if (window.confirm(`Supprimer « ${r.titre} » ?`)) void agir(() => api.delete(`bibliotheque/ressources/${r.id}/`)) }}>
                    Supprimer
                  </button>
                )}
              </>
            } />
          ))}
        </div>
      </div>
    </div>
  )
}

export function PageBibliotheque() {
  const b = useDonnees(() => api.get<MatiereBibliotheque[]>('bibliotheque/'), [])
  return (
    <Cadre titre="Bibliothèque">
      {b.chargement && <Chargement />}
      <MessageErreur erreur={b.erreur} onReessayer={b.recharger} />
      {b.donnees && <VueBibliotheque matieres={b.donnees} />}
    </Cadre>
  )
}
