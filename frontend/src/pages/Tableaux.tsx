import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { surveillerRappels } from '../pwa'
import { api } from '../api/client'
import type { AujourdhuiDonnees, Felicitation, Indicateur, ObjectifDonnees, Rappel, ResumeParcours, TableauEleveDonnees, TableauProfDonnees } from '../api/types'
import { aReprendre, etatCarte } from '../catalogue'
import { choisirIllustration, Illustration, IllustrationParcours, LigneLien } from '../illustrations'
import { HibouFond } from '../composants/Hibou'
import { choisirDuTour, compteurVisite } from '../lienDuJour'
import { matieresDe } from '../matieres'
import { BarreProgression, Cadre, Chargement, MessageErreur, useDonnees, Vide } from '../composants/communs'
import { useSession } from '../session'
import { SeanceDuJour } from './Suivi'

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

/** Lot 16 : félicitations, annoncées aux lecteurs d'écran (role="status"). */
export function Felicitations({ liste }: { liste: Felicitation[] }) {
  if (liste.length === 0) return null
  return (
    <div className="felicitations fond-hibou" role="status">
      {/* Lot 35 : le hibou en grand, à droite ; le texte reste du vrai texte, annoncé aux lecteurs d'écran. */}
      <HibouFond />
      <p className="felicitations-titre">Bravo !</p>
      {liste.map((f) => <p key={f.type}><span aria-hidden="true">{f.type === 'objectif' ? '🎯 ' : f.type === 'note' ? '⭐ ' : '🔥 '}</span>{f.texte}</p>)}
    </div>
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
        <label className="champ">Combien d’étapes veux-tu valider cette semaine ?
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
        <p className="discret">{objectif.atteint ? 'Atteint : bravo !' : `${objectif.etapes} étape${objectif.etapes > 1 ? 's' : ''} à valider`}</p>
        <BarreProgression valeur={Math.min(objectif.faites, objectif.etapes)} total={objectif.etapes} libelle="Objectif de la semaine"
          texte={`${objectif.faites} / ${objectif.etapes}${objectif.atteint ? ' · atteint' : ''}`} />
        <button type="button" className="lien-bouton" onClick={() => setEdition(true)}>Changer mon objectif</button>
      </div>
    </div>
  )
}

/** En-tête illustré de l'accueil : bonjour, ce qu'il y a à faire, et le chapitre à reprendre. */
function BanniereAccueil({ groupe, prenom, aFaire, parcours, action }: { groupe: string; prenom: string; aFaire: number; parcours: ResumeParcours[]; action?: ReactNode }) {
  const r = aReprendre(parcours)
  return (
    <section className="banniere banniere-accueil fond-hibou" aria-labelledby="titre-bonjour">
      {/* Lot 35 : le hibou en grand, en fond du bandeau (plus une petite fenêtre dans un coin). */}
      <HibouFond />
      <div className="banniere-accueil-texte">
        <p className="banniere-date">{new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1 id="titre-bonjour" className="cadre-titre">Bonjour {prenom}</h1>
        <p>{aFaire ? `${aFaire} chose${aFaire > 1 ? 's' : ''} à faire aujourd'hui.` : "Rien d'urgent aujourd'hui : avance à ton rythme."}</p>
        <p className="hibou-parole"><span className="sr-only">Le hibou de MathNexus : </span>{aFaire ? "On s'y met ? Commence par le plus court." : 'Tout est à jour. Avance à ton rythme.'}</p>
        {action}
      </div>
      {r?.reprendre && (
        <Link className="reprendre-carte" to={`/classe/${groupe}/${r.slug}/${r.reprendre.cle}`}>
          <span className="reprendre-vignette"><IllustrationParcours p={r} /></span>
          <span className="reprendre-carte-corps">
            <span className="etiquette-section">Reprendre</span>
            <strong>{r.titre}</strong>
            <span className="discret">{r.reprendre.titre}</span>
            <BarreProgression valeur={r.avancement.validees} total={r.avancement.total} libelle="Progression du chapitre" texte={`${etatCarte(r).pct} %`} />
          </span>
        </Link>
      )}
    </section>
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

/** Les matières de la classe, en grandes cartes. */
export function CartesMatieres({ groupe, parcours }: { groupe: string; parcours: ResumeParcours[] }) {
  const matieres = matieresDe(parcours)
  if (matieres.length === 0) return null
  return (
    <section aria-labelledby="titre-matieres" className="section-accueil">
      <div className="section-tete"><h2 id="titre-matieres">Mes matières</h2><Link to={`/classe/${groupe}`}>Tous mes cours →</Link></div>
      <div className="grille-matieres">
        {matieres.map((m) => (
          <Link key={m.nom} className="carte-matiere" to={`/classe/${groupe}?matiere=${encodeURIComponent(m.nom)}`}>
            <span className="carte-matiere-dessin"><Illustration nom={m.illustration} couleur={m.couleur} /></span>
            <span className="carte-matiere-corps">
              <strong>{m.nom}</strong>
              <span className="discret">{m.chapitres} chapitre{m.chapitres > 1 ? 's' : ''} · {m.validees} étape{m.validees > 1 ? 's' : ''} validée{m.validees > 1 ? 's' : ''} sur {m.etapes}</span>
              <BarreProgression valeur={m.validees} total={m.etapes} libelle={`Progression en ${m.nom}`} texte={`${m.pct} %`} />
            </span>
          </Link>
        ))}
      </div>
    </section>
  )
}

export function VueTableauEleve({ groupe, prenom, t, recharger, parcours = [], seance, action }: {
  groupe: string; prenom: string; t: TableauEleveDonnees; recharger?: () => void; parcours?: ResumeParcours[]; seance?: ReactNode; action?: ReactNode
}) {
  return (
    <div className="tableau">
      <BanniereAccueil groupe={groupe} prenom={prenom} aFaire={t.travail.length} parcours={parcours} action={action} />
      <Felicitations liste={t.felicitations ?? []} />
      <div className="accueil-haut">
        <div className="accueil-jour">
          {seance}
          <section className="carte">
            <h2>Travail à faire</h2>
            {t.travail.length === 0 && <p className="discret">Rien à rendre : bravo. Continue un chapitre ou révise ton carnet.</p>}
            <ul className="liste-travail">
              {t.travail.map((w) => (
                <li key={w.id}>
                  <Link to={`/classe/${groupe}/devoirs/${w.id}`}>
                    <span className={`etiquette-section${w.statut === 'en_retard' ? ' retard' : ''}`}>
                      {w.duree_min ? `Évaluation · ${w.duree_min} min` : w.type === 'serie' ? 'Série d’exercices' : 'Devoir'}{w.statut === 'en_retard' ? ' · en retard' : ''}
                    </span>
                    <strong>{w.titre}</strong>
                    <span className="discret">{w.chapitre}{w.date_limite ? ` · avant le ${date(w.date_limite)}` : ''}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="accueil-cote">
          {t.objectif && <ObjectifSemaine groupe={groupe} objectif={t.objectif} change={recharger ?? (() => {})} />}
          <LienDuJour groupe={groupe} parcours={parcours} />
          <section className="carte">
            <h2>Mes points faibles</h2>
            <p className="discret">Tirés de ton carnet d’erreurs</p>
            {t.points_faibles.length === 0 && <p className="discret">Aucun pour l’instant.</p>}
            <ul className="liste-simple">
              {t.points_faibles.map((f) => <li key={f.id}><strong>{f.notion}</strong> <span className="discret">· {f.source} · révisée {f.revisions} fois</span></li>)}
            </ul>
            <Link className="btn ghost" to={`/classe/${groupe}/carnet`}>Réviser maintenant →</Link>
          </section>
        </div>
      </div>
      <CartesMatieres groupe={groupe} parcours={parcours} />
      <Indicateurs liste={t.indicateurs} />
      <div className="tableau-grille">
        <section className="carte">
          <h2>Mes notes</h2>
          <CourbeNotes notes={t.notes} moyenne={t.moyenne_classe} />
        </section>
        <section className="carte">
          <h2>Ma progression par chapitre</h2>
          {t.chapitres.map((c) => (
            <div key={c.slug} className="ligne-chapitre">
              <Link to={`/classe/${groupe}/${c.slug}`}>{c.titre}</Link>
              <BarreProgression valeur={c.pct} total={100} libelle={`Progression : ${c.titre}`} texte={`${c.pct} %`} />
            </div>
          ))}
        </section>
      </div>
    </div>
  )
}

/** Lot 6 : les rappels non lus (devoirs à rendre, révisions du jour), préparés chaque matin par le serveur. */
export function ListeRappels({ rappels, lire }: { rappels: Rappel[]; lire: (id: string) => void }) {
  const nonLus = rappels.filter((r) => !r.lu)
  if (nonLus.length === 0) return null
  return (
    <section className="rappels" aria-label="Rappels">
      {nonLus.map((r) => (
        <div key={r.id} className={`rappel rappel-${r.type}`}>
          <Link to={r.lien}>{r.texte}</Link>
          <button type="button" className="btn ghost petit" onClick={() => lire(r.id)}>C’est noté<span className="sr-only"> : {r.texte}</span></button>
        </div>
      ))}
    </section>
  )
}

/** Lot 9 : proposer les notifications (une seule fois, sur demande de l'élève). */
function ActiverNotifications() {
  const [etat, setEtat] = useState(typeof Notification === 'undefined' ? 'impossible' : Notification.permission)
  useEffect(() => (etat === 'granted' ? surveillerRappels() : undefined), [etat])
  if (etat !== 'default') return null
  return (
    <button type="button" className="btn ghost petit" onClick={() => void Notification.requestPermission().then(setEtat)}>
      Recevoir mes rappels en notification
    </button>
  )
}

export function PageTableauEleve() {
  const { groupe = '' } = useParams()
  const { session } = useSession()
  const t = useDonnees(() => api.get<TableauEleveDonnees>(`tableau-eleve/?groupe=${groupe}`), [groupe])
  const rappels = useDonnees(() => api.get<Rappel[]>('mes-rappels/'), [])
  const parcours = useDonnees(() => api.get<ResumeParcours[]>(`groupes/${groupe}/parcours/`), [groupe])
  return (
    <Cadre>
      {rappels.donnees && <ListeRappels rappels={rappels.donnees} lire={(id) => void api.post(`mes-rappels/${id}/lu/`).then(rappels.recharger)} />}
      {t.chargement && <Chargement />}
      <MessageErreur erreur={t.erreur} onReessayer={t.recharger} />
      {t.donnees && <VueTableauEleve groupe={groupe} prenom={session?.utilisateur.prenom ?? ''} t={t.donnees} recharger={t.recharger}
        parcours={parcours.donnees ?? []} seance={<SeanceDuJour groupe={groupe} />} action={<ActiverNotifications />} />}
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

export function VueAujourdhui({ a, resoudre }: { a: AujourdhuiDonnees; resoudre?: (id: string) => void }) {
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
              {a.questions.map((q) => (
                <li key={q.id}>
                  <strong>{q.eleve}</strong> ({q.classe}) sur <Link to={`/prof/${q.groupe}/${q.parcours}`}>{q.etape_titre}</Link>{q.texte ? <> : « {q.texte} »</> : null}{' '}
                  {resoudre && <button type="button" className="btn ghost petit" onClick={() => resoudre(q.id)}>Vu<span className="sr-only"> : question de {q.eleve}</span></button>}
                </li>
              ))}
            </ul>
          )}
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
  return a.donnees ? <VueAujourdhui a={a.donnees} resoudre={(id) => void api.patch(`questions-eleves/${id}/`, { resolue: true }).then(a.recharger)} /> : <Vide titre="Rien pour aujourd’hui" />
}
