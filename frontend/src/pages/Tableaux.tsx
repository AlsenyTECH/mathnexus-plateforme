import { lazy, Suspense, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { surveillerRappels } from '../pwa'
import { TexteMath } from '../lecteur/TexteMath'
import { api } from '../api/client'
import type { AujourdhuiDonnees, Felicitation, Indicateur, ObjectifDonnees, ResumeParcours, SeanceDuJour, TableauEleveDonnees, TableauProfDonnees } from '../api/types'
import { choisirActions, type Action } from '../accueil'
import { choisirIllustration, Illustration, LigneLien } from '../illustrations'
import { BulleHibou } from '../composants/Hibou'
import { Pictogramme } from '../composants/Coquille'
import { choisirDuTour, compteurVisite } from '../lienDuJour'
import { matieresDe } from '../matieres'
import { BarreProgression, Cadre, Chargement, MessageErreur, Retour, useDonnees, Vide } from '../composants/communs'
import { useSession } from '../session'

// À la demande : l'accueil reste léger, la page des devoirs (photos, annotations) ne se charge que dans « Mes progrès ».
const MesDevoirs = lazy(() => import('./Devoirs').then((m) => ({ default: m.MesDevoirs })))

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : '')
const virgule = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',')

function Indicateurs({ liste }: { liste: Indicateur[] }) {
  return (
    <div className="indicateurs">
      {liste.map((k) => (
        <div key={k.nom} className="indicateur">
          <span className="indicateur-nom">{k.nom}</span>
          <strong className="indicateur-valeur">{k.valeur}</strong>
          {k.note && <span className="discret">{k.note}</span>}
        </div>
      ))}
    </div>
  )
}

/** Courbe des dernières notes (sur 20), avec la moyenne de la classe ; un tableau caché la rend lisible sans la voir. */
export function CourbeNotes({ notes, moyenne }: { notes: TableauEleveDonnees['notes']; moyenne: number | null }) {
  if (notes.length === 0) return <p className="discret">Tes notes apparaîtront ici après tes premiers devoirs corrigés.</p>
  const L = 560, H = 200, marge = 28
  const x = (i: number) => marge + (notes.length === 1 ? (L - 2 * marge) / 2 : (i * (L - 2 * marge)) / (notes.length - 1))
  const y = (n: number) => H - marge - (n / 20) * (H - 2 * marge)
  const points = notes.map((n, i) => `${x(i)},${y(n.note)}`).join(' ')
  const resume = `Mes notes : de ${virgule(notes[0].note)} à ${virgule(notes[notes.length - 1].note)} sur 20${moyenne !== null ? `, moyenne de la classe ${virgule(moyenne)}` : ''}`
  return (
    <figure className="courbe">
      <svg viewBox={`0 0 ${L} ${H}`} role="img" aria-label={resume}>
        {[0, 10, 20].map((v) => <line key={v} x1={marge} x2={L - marge} y1={y(v)} y2={y(v)} className="courbe-grille" />)}
        {moyenne !== null && <line x1={marge} x2={L - marge} y1={y(moyenne)} y2={y(moyenne)} className="courbe-moyenne" />}
        <polyline points={points} className="courbe-ligne" />
        {notes.map((n, i) => <circle key={n.devoir} cx={x(i)} cy={y(n.note)} r={5} className="courbe-point" />)}
        {notes.map((n, i) => <text key={`t${n.devoir}`} x={x(i)} y={y(n.note) - 10} textAnchor="middle" className="courbe-texte">{virgule(n.note)}</text>)}
      </svg>
      <figcaption className="discret">Les {notes.length} dernières notes, sur 20{moyenne !== null ? ` · pointillés : moyenne de la classe (${virgule(moyenne)})` : ''}</figcaption>
      <table className="sr-only" aria-label="Notes">
        <thead><tr><th>Devoir</th><th>Date</th><th>Note sur 20</th></tr></thead>
        <tbody>{notes.map((n) => <tr key={n.devoir}><td>{n.titre}</td><td>{date(n.date)}</td><td>{virgule(n.note)}</td></tr>)}</tbody>
      </table>
    </figure>
  )
}

/** Anneau de progression (objectif de la semaine). */
function Anneau({ valeur, total }: { valeur: number; total: number }) {
  const r = 34
  const c = 2 * Math.PI * r
  const part = total ? Math.min(1, valeur / total) : 0
  return (
    <svg className="anneau" viewBox="0 0 84 84" aria-hidden="true">
      <circle cx="42" cy="42" r={r} className="anneau-piste" />
      <circle cx="42" cy="42" r={r} className="anneau-rempli" strokeDasharray={`${c * part} ${c}`} transform="rotate(-90 42 42)" />
      <text x="42" y="47" textAnchor="middle" className="anneau-texte">{valeur}/{total}</text>
    </svg>
  )
}

/** Lot 16 : l'objectif que l'élève se fixe pour la semaine (étapes à valider). */
export function ObjectifSemaine({ groupe, objectif, change }: { groupe: string; objectif: ObjectifDonnees; change: () => void }) {
  const [edition, setEdition] = useState(false)
  const [erreur, setErreur] = useState<Error | null>(null)
  async function fixer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    try {
      await api.put(`groupes/${groupe}/objectif/`, { etapes: Number(new FormData(e.currentTarget).get('etapes')) })
      setEdition(false)
      change()
    } catch (err) { setErreur(err as Error) }
  }
  if (objectif.etapes === null || edition) {
    return (
      <form className="carte objectif-semaine" onSubmit={(e) => void fixer(e)}>
        <h2>Objectif de la semaine</h2>
        <label className="champ">Combien de leçons veux-tu terminer cette semaine ?
          <input type="number" name="etapes" min={1} max={50} required defaultValue={objectif.etapes ?? 3} />
        </label>
        <button className="btn petit" type="submit">Me fixer cet objectif</button>
        <MessageErreur erreur={erreur} />
      </form>
    )
  }
  return (
    <div className="carte objectif-semaine objectif-anneau">
      <Anneau valeur={Math.min(objectif.faites, objectif.etapes)} total={objectif.etapes} />
      <div>
        <h2>Objectif de la semaine</h2>
        <p className="discret">{objectif.atteint ? 'Atteint : bravo !' : `${objectif.etapes} leçon${objectif.etapes > 1 ? 's' : ''} à terminer`}</p>
        <BarreProgression valeur={Math.min(objectif.faites, objectif.etapes)} total={objectif.etapes} libelle="Objectif de la semaine"
          texte={`${objectif.faites} / ${objectif.etapes}${objectif.atteint ? ' · atteint' : ''}`} />
        <button type="button" className="lien-bouton" onClick={() => setEdition(true)}>Changer mon objectif</button>
      </div>
    </div>
  )
}

/**
 * Lot 33 : le lien du jour. À chaque visite de l'accueil, le dessin d'un autre chapitre de l'élève, avec le lien
 * entre les mathématiques et une autre science qu'il montre (c'est le « nexus » de MathNexus).
 * `useState(compteurVisite)` : React appelle la fonction une seule fois, à la première apparition du composant.
 */
export function LienDuJour({ groupe, parcours }: { groupe: string; parcours: ResumeParcours[] }) {
  const [tour] = useState(compteurVisite)
  const p = choisirDuTour(parcours, tour)
  if (!p) return null
  const nom = choisirIllustration(p)
  return (
    <section className="carte lien-du-jour" aria-labelledby="titre-lien">
      <div className="lien-du-jour-dessin"><Illustration nom={nom} couleur="#2a4a86" /></div>
      <div className="lien-du-jour-corps">
        <h2 id="titre-lien">Le lien du jour</h2>
        <LigneLien nom={nom} />
        <Link to={`/classe/${groupe}/${p.slug}`}>{p.titre}</Link>
      </div>
    </section>
  )
}

/** Les matières de la classe : un grand bouton de couleur par matière, qui ouvre ses chapitres. */
export function BoutonsMatieres({ groupe, parcours }: { groupe: string; parcours: ResumeParcours[] }) {
  const matieres = matieresDe(parcours)
  if (matieres.length === 0) return null
  return (
    <section aria-labelledby="titre-matieres" className="accueil-bloc accueil-matieres">
      <h2 id="titre-matieres">Mes matières</h2>
      <div className="boutons-matieres">
        {matieres.map((m) => (
          <Link key={m.nom} style={{ background: m.couleur }} to={`/classe/${groupe}?matiere=${encodeURIComponent(m.nom)}`}>
            <strong>{m.nom}</strong>
            <span>{m.chapitres} chapitre{m.chapitres > 1 ? 's' : ''}, {m.pct} % fait</span>
          </Link>
        ))}
      </div>
    </section>
  )
}

const PICTO: Record<Action['genre'], 'cours' | 'carnet' | 'devoir'> = { devoir: 'devoir', lecon: 'cours', reviser: 'carnet' }

/** Une ligne entière qui se touche : une icône, deux textes, une flèche. */
export function LigneAction({ vers, icone, titre, detail, alerte = false }: { vers: string; icone: Parameters<typeof Pictogramme>[0]['nom']; titre: string; detail?: string; alerte?: boolean }) {
  return (
    <Link className={`ligne-action${alerte ? ' alerte' : ''}`} to={vers}>
      <Pictogramme nom={icone} taille={26} />
      <span className="ligne-action-texte"><strong>{titre}</strong>{detail && <span>{detail}</span>}</span>
      <Pictogramme nom="suivant" taille={22} />
    </Link>
  )
}

/** Ce que dit le hibou, et avec quelle tête : une seule phrase, liée à ce qu'il y a à faire. */
function paroleDuHibou(principale: Action | null, felicitations: Felicitation[]) {
  if (felicitations.length > 0) return { humeur: 'jubile' as const, texte: `Bravo ! ${felicitations[0].texte}` }
  if (!principale) return { humeur: 'dort' as const, texte: 'Tout est fait. Repose-toi, ou avance un peu dans un cours.' }
  if (principale.retard) return { humeur: 'encourage' as const, texte: "Ce travail est en retard. Envoie-le quand même, je suis avec toi." }
  if (principale.genre === 'devoir') return { humeur: 'attentif' as const, texte: "On commence par ton devoir ?" }
  if (principale.genre === 'lecon') return { humeur: 'attentif' as const, texte: 'Une leçon, et c’est bon pour aujourd’hui.' }
  return { humeur: 'attentif' as const, texte: 'On refait tes erreurs ? C’est court.' }
}

/** L'accueil de l'élève (lot 40) : bonjour, UNE chose à faire maintenant, la suite, ses matières. */
export function VueAccueil({ groupe, prenom, seance, parcours, felicitations = [], questions, maintenant }: {
  questions?: { total: number; non_lues: number }
  groupe: string; prenom: string; seance: SeanceDuJour; parcours: ResumeParcours[]; felicitations?: Felicitation[]; maintenant?: Date
}) {
  const { principale, ensuite } = choisirActions(seance, groupe, maintenant)
  const hibou = paroleDuHibou(principale, felicitations)
  const [tout, setTout] = useState(false)
  const visibles = tout ? ensuite : ensuite.slice(0, 3)
  return (
    <div className="accueil-eleve">
      <div className="accueil-principal">
        <h1 className="cadre-titre">Bonjour {prenom} !</h1>
        <BulleHibou humeur={hibou.humeur}><p role={felicitations.length ? 'status' : undefined}>{hibou.texte}</p></BulleHibou>
        {principale ? (
          <section className={`a-faire${principale.retard ? ' retard' : ''}`} aria-labelledby="titre-a-faire">
            <p className="a-faire-quand">{principale.quand}</p>
            <h2 id="titre-a-faire">{principale.titre}</h2>
            {principale.detail && <p className="discret">{principale.detail}</p>}
            <Link className="btn btn-grand" to={principale.lien}>{principale.bouton}</Link>
          </section>
        ) : (
          <section className="a-faire">
            <h2>Rien à faire pour l’instant</h2>
            <Link className="btn btn-grand" to={`/classe/${groupe}`}>Voir mes cours</Link>
          </section>
        )}
      </div>
      <div className="accueil-suite">
        {ensuite.length > 0 && (
          <section className="accueil-bloc" aria-labelledby="titre-ensuite">
            <h2 id="titre-ensuite">Ensuite</h2>
            {visibles.map((a) => <LigneAction key={a.cle} vers={a.lien} icone={PICTO[a.genre]} alerte={a.retard}
              titre={a.genre === 'reviser' ? a.titre : a.verbe} detail={a.genre === 'reviser' ? a.detail : a.titre} />)}
            {!tout && ensuite.length > 3 && <button type="button" className="btn ghost" onClick={() => setTout(true)}>Voir les {ensuite.length - 3} autres</button>}
          </section>
        )}
        {questions && questions.total > 0 && (
          <section className="accueil-bloc"><LigneAction vers={`/classe/${groupe}/questions`} icone="question" titre="Mes questions"
            detail={questions.non_lues ? `${questions.non_lues} nouvelle${questions.non_lues > 1 ? 's' : ''} réponse${questions.non_lues > 1 ? 's' : ''}` : 'Relire mes questions et leurs réponses'} /></section>
        )}
        <BoutonsMatieres groupe={groupe} parcours={parcours} />
        <section className="accueil-bloc"><LigneAction vers={`/classe/${groupe}/progres`} icone="progres" titre="Mes progrès" detail="Mes notes, mes corrections, mon objectif" /></section>
      </div>
    </div>
  )
}

export function PageTableauEleve() {
  const { groupe = '' } = useParams()
  const { session } = useSession()
  const seance = useDonnees(() => api.get<SeanceDuJour>(`groupes/${groupe}/seance/`), [groupe])
  const parcours = useDonnees(() => api.get<ResumeParcours[]>(`groupes/${groupe}/parcours/`), [groupe])
  // Les félicitations arrivent à part : l'accueil n'attend pas les statistiques pour s'afficher.
  const t = useDonnees(() => api.get<TableauEleveDonnees>(`tableau-eleve/?groupe=${groupe}`), [groupe])
  const questions = useDonnees(() => api.get<{ total: number; non_lues: number }>(`groupes/${groupe}/mes-questions/?compte=1`), [groupe])
  // Lot 9 : les rappels en notification, si l'élève les a acceptés (Moi › Affichage).
  useEffect(() => (typeof Notification !== 'undefined' && Notification.permission === 'granted' ? surveillerRappels() : undefined), [])
  return (
    <Cadre>
      {seance.chargement && !seance.donnees && <Chargement />}
      <MessageErreur erreur={seance.erreur} onReessayer={seance.recharger} />
      {seance.donnees && <VueAccueil groupe={groupe} prenom={session?.utilisateur.prenom ?? ''} seance={seance.donnees}
        parcours={parcours.donnees ?? []} felicitations={t.donnees?.felicitations} questions={questions.donnees} />}
    </Cadre>
  )
}

/** « Mes progrès » (lot 40) : tout ce qui se regarde de temps en temps, sorti de l'accueil. */
export function VueProgres({ groupe, t, recharger, devoirs }: { groupe: string; t: TableauEleveDonnees; recharger?: () => void; devoirs?: ReactNode }) {
  return (
    <div className="tableau">
      {(t.felicitations ?? []).length > 0 && (
        <BulleHibou humeur="jubile"><div role="status">{t.felicitations!.map((f) => <p key={f.type}><strong>Bravo !</strong> {f.texte}</p>)}</div></BulleHibou>
      )}
      {devoirs}
      <div className="tableau-grille">
        <section className="carte">
          <h2>Mes notes</h2>
          <CourbeNotes notes={t.notes} moyenne={t.moyenne_classe} />
        </section>
        {t.objectif && <ObjectifSemaine groupe={groupe} objectif={t.objectif} change={recharger ?? (() => {})} />}
        <section className="carte">
          <h2>Mes chapitres</h2>
          {t.chapitres.map((c) => (
            <div key={c.slug} className="ligne-chapitre">
              <Link to={`/classe/${groupe}/${c.slug}`}>{c.titre}</Link>
              <BarreProgression valeur={c.pct} total={100} libelle={`Progression : ${c.titre}`} texte={`${c.pct} %`} />
            </div>
          ))}
        </section>
        <section className="carte">
          <h2>À retravailler</h2>
          {t.points_faibles.length === 0 && <p className="discret">Rien pour l’instant.</p>}
          <ul className="liste-simple">
            {t.points_faibles.map((f) => <li key={f.id}><strong>{f.notion}</strong> <span className="discret">{f.source}</span></li>)}
          </ul>
          {t.points_faibles.length > 0 && <Link className="btn ghost" to={`/classe/${groupe}/carnet`}>Refaire mes erreurs</Link>}
        </section>
      </div>
      <Indicateurs liste={t.indicateurs} />
    </div>
  )
}

export function PageProgres() {
  const { groupe = '' } = useParams()
  const t = useDonnees(() => api.get<TableauEleveDonnees>(`tableau-eleve/?groupe=${groupe}`), [groupe])
  return (
    <Cadre titre="Mes progrès">
      <Retour vers={`/classe/${groupe}/tableau`} libelle="Retour à l'accueil" />
      {t.chargement && !t.donnees && <Chargement />}
      <MessageErreur erreur={t.erreur} onReessayer={t.recharger} />
      {t.donnees && <VueProgres groupe={groupe} t={t.donnees} recharger={t.recharger} devoirs={<Suspense fallback={null}><MesDevoirs groupe={groupe} /></Suspense>} />}
    </Cadre>
  )
}

export function VueTableauProf({ groupe, t }: { groupe: string; t: TableauProfDonnees }) {
  return (
    <div className="tableau">
      <Indicateurs liste={t.indicateurs} />
      <div className="tableau-grille">
        <section className="carte">
          <h2>À corriger</h2>
          {t.a_corriger.length === 0 && <p className="discret">Aucune copie en attente.</p>}
          <ul className="liste-travail">
            {t.a_corriger.map((c) => (
              <li key={`${c.devoir_id}-${c.eleve_id}`} className="ligne-copie">
                <span className="avatar" aria-hidden="true">{c.initiales}</span>
                <span><strong>{c.eleve}</strong><br /><span className="discret">{c.devoir} · rendu le {date(c.rendu_le)}</span></span>
                <Link className="btn petit" to={`/prof/${groupe}/devoirs/${c.devoir_id}/${c.eleve_id}`}>Corriger<span className="sr-only"> la copie de {c.eleve}</span></Link>
              </li>
            ))}
          </ul>
        </section>
        <section className="carte">
          <h2>Élèves à suivre</h2>
          {t.eleves_a_suivre.length === 0 && <p className="discret">Personne à signaler.</p>}
          <ul className="liste-travail">
            {t.eleves_a_suivre.map((e) => (
              <li key={e.eleve} className="ligne-copie">
                <span className="avatar" aria-hidden="true">{e.initiales}</span>
                <span><strong>{e.nom}</strong><br /><span className="discret">{e.raisons.join(' · ')}</span></span>
                <Link className="btn ghost petit" to={`/prof/${groupe}/eleves/${e.eleve}`}>Fiche<span className="sr-only"> de {e.nom}</span></Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <section className="carte">
        <h2>Résultats par devoir</h2>
        <p className="actions">
          <a className="btn ghost petit" href={`/api/groupes/${groupe}/notes/xlsx/`} download>Exporter les notes (Excel)</a>{' '}
          <a className="btn ghost petit" href={`/api/groupes/${groupe}/notes/csv/`} download>CSV</a>
        </p>
        {t.resultats.length === 0 ? <p className="discret">Les résultats apparaîtront après les premières corrections.</p> : (
          <div className="table-wrap">
            <table className="tableau-resultats" aria-label="Résultats par devoir">
              <thead><tr><th>Devoir</th><th>Chapitre</th><th>Date</th><th>Rendus</th><th>Moyenne</th><th>Min</th><th>Max</th><th><span className="sr-only">Action</span></th></tr></thead>
              <tbody>
                {t.resultats.map((r) => (
                  <tr key={r.devoir}>
                    <td>{r.titre}</td><td>{r.chapitre}</td><td>{date(r.date)}</td><td>{r.rendus}</td>
                    <td>{virgule(r.moyenne)}/20</td><td>{virgule(r.min)}</td><td>{virgule(r.max)}</td>
                    <td><Link to={`/prof/${groupe}/devoirs/${r.devoir}`}>Détail<span className="sr-only"> de {r.titre}</span></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="carte">
        <h2>Questions les plus ratées</h2>
        {t.questions.length === 0 && <p className="discret">Pas encore assez de réponses.</p>}
        {t.questions.map((q) => (
          <div key={q.texte} className="ligne-chapitre">
            <span>{q.texte} <span className="discret">· {q.source}</span></span>
            <BarreProgression valeur={q.pct} total={100} libelle={`Ratée par ${q.pct} % : ${q.texte}`} texte={`${q.pct} % d’erreurs`} />
          </div>
        ))}
      </section>
    </div>
  )
}

export function TableauProfClasse({ groupe }: { groupe: string }) {
  const t = useDonnees(() => api.get<TableauProfDonnees>(`groupes/${groupe}/tableau-prof/`), [groupe])
  return (
    <>
      {t.chargement && <Chargement lignes={2} />}
      <MessageErreur erreur={t.erreur} onReessayer={t.recharger} />
      {t.donnees && <VueTableauProf groupe={groupe} t={t.donnees} />}
    </>
  )
}

export function VueAujourdhui({ a }: { a: AujourdhuiDonnees }) {
  return (
    <section className="aujourdhui">
      <h2>Aujourd’hui</h2>
      <div className="tableau-grille">
        <div className="carte">
          <h3>Copies à corriger</h3>
          {a.copies === 0 ? <p className="discret">Aucune copie à corriger.</p> : (
            <ul className="liste-simple">
              {a.classes.filter((c) => c.copies).map((c) => <li key={c.id}><Link to={`/prof/${c.id}`}>{c.nom}</Link> : {c.copies}</li>)}
            </ul>
          )}
        </div>
        <div className="carte">
          <h3>Questions d’élèves</h3>
          {a.questions.length === 0 ? <p className="discret">Aucune question d’élève en attente.</p> : (
            <ul className="liste-simple">
              {a.questions.slice(0, 5).map((q) => (
                <li key={q.id}>
                  <Link to={`/prof/questions/${q.id}`}><strong>{q.eleve}</strong> ({q.classe})</Link> sur {q.cible_titre ? <><TexteMath texte={q.cible_titre} /> · </> : null}{q.etape_titre}{q.texte ? <> : « {q.texte} »</> : null}
                </li>
              ))}
            </ul>
          )}
          <Link className="btn ghost petit" to="/prof/questions">{a.questions.length > 5 ? `Voir les ${a.questions.length} questions` : 'Toutes les questions'}</Link>
        </div>
        <div className="carte">
          <h3>Élèves décrochés</h3>
          {a.decroches.length === 0 ? <p className="discret">Tout le monde a travaillé cette semaine.</p> : (
            <ul className="liste-simple">
              {a.decroches.map((d) => <li key={d.eleve}><Link to={`/prof/${d.groupe}/eleves/${d.eleve}`}>{d.nom}</Link> <span className="discret">· {d.classe} · {d.derniere_activite ? `vu le ${date(d.derniere_activite)}` : 'jamais connecté'}</span></li>)}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}

export function Aujourdhui() {
  const a = useDonnees(() => api.get<AujourdhuiDonnees>('aujourdhui/'), [])
  if (a.chargement) return <Chargement lignes={1} />
  if (a.erreur) return <MessageErreur erreur={a.erreur} onReessayer={a.recharger} />
  return a.donnees ? <VueAujourdhui a={a.donnees} /> : <Vide titre="Rien pour aujourd’hui" />
}
