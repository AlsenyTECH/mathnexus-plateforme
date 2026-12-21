import { FondMatiere } from '../composants/FondMatiere'
import { DiagnosticChapitre, MaitriseChapitre } from './Maitrise'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, ErreurApi } from '../api/client'
import type { DevoirEleve, EvaluationChapitre, RessourceDoc, Serie, Sommaire } from '../api/types'
import { BarreProgression, Cadre, Chargement, MessageErreur, Onglets, useDonnees, Vide } from '../composants/communs'
import { duree, etatCarte } from '../catalogue'
import { numeroterEtapes } from '../utilitaires'
import { assombrir, IllustrationParcours, choisirIllustration, LigneLien } from '../illustrations'
import { BandeauVueEleve, useVue } from '../vueEleve'

type Onglet = 'parcours' | 'series' | 'ressources' | 'evaluations'
const pluriel = (n: number, mot: string, motPluriel = `${mot}s`) => `${n} ${n > 1 ? motPluriel : mot}`
const jour = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

/** Lot 10 : la page chapitre de la maquette (écran Chapitre), sans appel réseau (testée seule). */
export function VueChapitre({ groupe, s, series, evaluations, devoirs, suffixe = '', ressources = [] }: {
  groupe: string; s: Sommaire; series: Serie[]; evaluations: EvaluationChapitre[]; devoirs: DevoirEleve[]; suffixe?: string; ressources?: RessourceDoc[]
}) {
  const seriesBiblio = ressources.filter((r) => r.type === 'serie')
  const autres = ressources.filter((r) => r.type === 'fiche' || r.type === 'ressource')
  const nbSeries = series.length + seriesBiblio.length
  const [onglet, setOnglet] = useState<Onglet>('parcours')
  const numeros = numeroterEtapes(s)
  const e = etatCarte(s)
  const aFaire = devoirs.filter((d) => d.parcours === s.slug && (d.statut === 'a_faire' || d.statut === 'en_retard'))
  return (
    <div className="chapitre">
      <nav className="fil" aria-label="Fil d'Ariane"><Link to={`/classe/${groupe}`}>Mes cours</Link> › {s.matiere} › {s.titre}</nav>
      <section className="chapitre-tete banniere-chapitre" style={{ background: `linear-gradient(120deg, ${assombrir(s.couverture.couleur, 0.6)} 0%, ${s.couverture.couleur} 100%)` }}>
        <FondMatiere matiere={s.matiere}><IllustrationParcours p={s} forme="banniere" /></FondMatiere>
        <div className="chapitre-tete-corps">
          <div className="badges">
            {s.niveau && <span className="badge">{s.niveau}</span>}
            {s.theme && <span className="badge theme-badge">{s.theme}</span>}
          </div>
          <h1>{s.titre}</h1>
          {s.description && <p className="discret">{s.description}</p>}
          {/* Lot 33 : le lien entre ce chapitre et une autre science. */}
          <LigneLien nom={choisirIllustration(s)} />
          <p className="chapitre-chiffres">
            {pluriel(s.nb_parties, 'partie')} · {pluriel(s.nb_etapes, 'étape')} · {pluriel(series.length, 'série d’exercices', 'séries d’exercices')} · {pluriel(evaluations.length, 'évaluation')}
          </p>
          <div className="reprendre-pied">
            <BarreProgression valeur={s.avancement.validees} total={s.avancement.total} libelle="Progression du chapitre"
              texte={`${s.avancement.validees} étape${s.avancement.validees > 1 ? 's' : ''} validée${s.avancement.validees > 1 ? 's' : ''} sur ${s.avancement.total}`} />
            {s.reprendre && (
              <Link className="btn" to={`/classe/${groupe}/${s.slug}/${s.reprendre.cle}${suffixe}`}>
                {e.pct > 0 ? 'Continuer' : 'Commencer'} : {s.reprendre.titre}
              </Link>
            )}
          </div>
        </div>
      </section>

      <Onglets libelle="Sections du chapitre" actif={onglet} changer={setOnglet} onglets={[
        { id: 'parcours', nom: 'Parcours' },
        { id: 'series', nom: `Séries d’exercices (${nbSeries})` },
        { id: 'ressources', nom: `Ressources (${autres.length})` },
        { id: 'evaluations', nom: `Évaluations (${evaluations.length})` },
      ]} />

      {onglet === 'parcours' && (
        <div className="chapitre-grille" role="tabpanel" id="panneau-parcours" aria-labelledby="onglet-parcours">
          <div className="chapitre-parties">
            {s.parties.map((p, i) => {
              const faites = p.etapes.filter((x) => x.validee).length
              return (
                <section key={p.cle} className="partie-carte">
                  <div className="partie-tete">
                    <span className="partie-num">{i + 1}</span>
                    <h2>{p.titre}</h2>
                    <span className="discret">{faites} sur {p.etapes.length} validée{faites > 1 ? 's' : ''}</span>
                  </div>
                  <ul className="liste-etapes">
                    {p.etapes.map((x) => {
                      const enCours = !x.validee && x.accessible && s.reprendre?.cle === x.cle
                      return (
                        <li key={x.cle} className={x.accessible ? '' : 'fermee'}>
                          {x.validee ? <span className="pastille-etat faite" role="img" aria-label="Validée">✓</span>
                            : !x.accessible ? <span className="pastille-etat fermee" role="img" aria-label="Pas encore ouverte">🔒︎</span>
                              : enCours ? <span className="pastille-etat en-cours" role="img" aria-label="En cours" />
                                : <span className="pastille-etat a-faire" role="img" aria-label="À faire" />}
                          <div>
                            {x.accessible
                              ? <Link to={`/classe/${groupe}/${s.slug}/${x.cle}${suffixe}`}>{numeros[x.cle]}. {x.titre}</Link>
                              : <span className="etape-fermee">{numeros[x.cle]}. {x.titre}</span>}
                            {x.rattrapage_conseille && <span className="etat-savoir fragile rattrapage">Rattrapage conseillé</span>}
                            {x.rattrapage_de && !x.rattrapage_conseille && <span className="etat-savoir rattrapage">Rattrapage</span>}
                            <div className="discret">
                              {x.duree_min ? duree(x.duree_min) : ''}
                              {x.exercices ? ` · ${x.exercices} exercice${x.exercices > 1 ? 's' : ''}` : ''}
                              {!x.accessible && (x.raison === 'premium' ? ' · offre Premium' : ' · pas encore ouverte par ton professeur')}
                            </div>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )
            })}
          </div>
          <aside className="chapitre-cote">
            <section className="carte">
              <h2>À faire dans ce chapitre</h2>
              {aFaire.length === 0 && <p className="discret">Rien à rendre pour l’instant.</p>}
              {aFaire.map((d) => (
                <Link key={d.id} className="a-faire-ligne" to={`/classe/${groupe}/devoirs/${d.id}`}>
                  <span className="etiquette-section">{d.duree_min ? `Évaluation chronométrée · ${d.duree_min} min` : d.serie ? 'Devoir · série' : 'Devoir'}</span>
                  <strong>{d.titre}</strong>
                  {d.date_limite && <span className="discret">Avant le {jour(d.date_limite)}</span>}
                </Link>
              ))}
            </section>
            <section className="carte">
              <h2>Séries d’exercices</h2>
              <p className="discret">
                {series.length ? `${pluriel(series.length, 'série déposée', 'séries déposées')} par ton professeur, dont ${series.filter((x) => x.corrige_disponible).length} avec leur corrigé.` : 'Aucune série pour l’instant.'}
              </p>
              {series.length > 0 && <button type="button" className="btn ghost" onClick={() => setOnglet('series')}>Voir les séries</button>}
            </section>
          </aside>
        </div>
      )}

      {onglet === 'series' && (
        <section role="tabpanel" id="panneau-series" aria-labelledby="onglet-series" className="liste-series">
          <p className="discret">Télécharge l’énoncé, travaille sur ta copie, puis compare avec le corrigé quand ton professeur le publie.</p>
          {nbSeries === 0 && <Vide titre="Aucune série pour l’instant" texte="Ton professeur déposera ici les séries d’exercices du chapitre." />}
          {series.map((x) => <LigneSerie key={x.id} serie={x} />)}
          {seriesBiblio.map((r) => <LigneRessource key={r.id} r={r} />)}
        </section>
      )}

      {onglet === 'ressources' && (
        <section role="tabpanel" id="panneau-ressources" aria-labelledby="onglet-ressources" className="liste-series">
          <p className="discret">Fiches de cours, méthodes et documents du chapitre, déposés par tes professeurs.</p>
          {autres.length === 0 && <Vide titre="Aucune ressource pour l’instant" texte="Les fiches et documents du chapitre apparaîtront ici." />}
          {autres.map((r) => <LigneRessource key={r.id} r={r} />)}
        </section>
      )}

      {onglet === 'evaluations' && (
        <section role="tabpanel" id="panneau-evaluations" aria-labelledby="onglet-evaluations" className="liste-series">
          {evaluations.length === 0 && <Vide titre="Aucune évaluation dans ce chapitre" />}
          {evaluations.map((v) => {
            const id = `ev-${v.cle}`
            return (
              <article key={v.cle} className="ligne-serie" aria-labelledby={id}>
                <div className="ligne-serie-corps">
                  <h3 id={id}>{v.titre}</h3>
                  <span className="discret">{v.etape_titre}{v.duree_min ? ` · chronométrée, ${v.duree_min} min` : ''}{v.tentatives ? ` · ${pluriel(v.tentatives, 'tentative')}` : ''}</span>
                </div>
                {v.meilleur && <span className={`note-ev${v.meilleur.reussie ? ' reussie' : ''}`}>{v.meilleur.score} / {v.meilleur.total}</span>}
                {v.accessible
                  ? <Link className="btn ghost petit" to={`/classe/${groupe}/${s.slug}/${v.cle_etape}${suffixe}`}>{v.tentatives ? 'Revoir' : 'Commencer'}</Link>
                  : <span className="discret">Pas encore ouverte</span>}
              </article>
            )
          })}
        </section>
      )}
    </div>
  )
}

/** Une série : énoncé, corrigé (s'il est publié), devoir éventuel. */
export function LigneSerie({ serie, actions }: { serie: Serie; actions?: React.ReactNode }) {
  const id = `serie-${serie.id}`
  return (
    <article className="ligne-serie" aria-labelledby={id}>
      <span className="pdf" aria-hidden="true">PDF</span>
      <div className="ligne-serie-corps">
        <h3 id={id}>{serie.titre}</h3>
        <span className="discret">{serie.description ? `${serie.description} · ` : ''}déposée le {new Date(serie.cree_le).toLocaleDateString('fr-FR')}</span>
        {serie.devoir && <span className="badge alerte-badge">Donnée en devoir{serie.devoir.date_limite ? ` · à rendre le ${jour(serie.devoir.date_limite)}` : ''}</span>}
      </div>
      <div className="ligne-serie-actions">
        <a className="btn ghost petit" href={serie.enonce} target="_blank" rel="noopener">Énoncé</a>
        {serie.corrige
          ? <a className="btn ghost petit" href={serie.corrige} target="_blank" rel="noopener">Corrigé</a>
          : <span className="discret">Corrigé pas encore publié</span>}
        {actions}
      </div>
    </article>
  )
}

const NOMS_TYPES: Record<RessourceDoc['type'], string> = { serie: 'Série', fiche: 'Fiche', ressource: 'Document', sujet: 'Sujet' }

/** Lot 20 : un document de la bibliothèque (énoncé, corrigé s'il est publié). */
export function LigneRessource({ r, actions }: { r: RessourceDoc; actions?: React.ReactNode }) {
  const id = `ressource-${r.id}`
  return (
    <article className={`ligne-serie type-${r.type}`} aria-labelledby={id}>
      <span className="pdf" aria-hidden="true">{NOMS_TYPES[r.type]}</span>
      <div className="ligne-serie-corps">
        <h3 id={id}>{r.titre}</h3>
        <span className="discret">
          {[r.examen, r.annee, r.description].filter(Boolean).join(' · ') || `déposé le ${new Date(r.cree_le).toLocaleDateString('fr-FR')}`}
        </span>
        {r.publiee === false && <span className="badge alerte-badge">Brouillon</span>}
        {r.masquee && <span className="badge">Masqué pour cette classe</span>}
      </div>
      <div className="ligne-serie-actions">
        <a className="btn ghost petit" href={r.enonce} target="_blank" rel="noopener">{r.type === 'serie' || r.type === 'sujet' ? 'Énoncé' : 'Ouvrir'}</a>
        {r.corrige
          ? <a className="btn ghost petit" href={r.corrige} target="_blank" rel="noopener">Corrigé</a>
          : (r.type === 'serie' || r.type === 'sujet') && <span className="discret">Corrigé bientôt</span>}
        {actions}
      </div>
    </article>
  )
}

/** La page de l'élève : charge le sommaire, les séries, les évaluations et ses devoirs. */
export function PageChapitre() {
  const { groupe = '', slug = '' } = useParams()
  const vue = useVue()
  const s = useDonnees(() => api.get<Sommaire>(`groupes/${groupe}/parcours/${slug}/${vue.eleve ? '?vue=eleve' : ''}`), [groupe, slug, vue.eleve])
  const series = useDonnees(() => api.get<Serie[]>(`groupes/${groupe}/parcours/${slug}/series/`), [groupe, slug])
  const evals = useDonnees(() => api.get<EvaluationChapitre[]>(`groupes/${groupe}/parcours/${slug}/evaluations-chapitre/`), [groupe, slug])
  const devoirs = useDonnees(() => api.get<DevoirEleve[]>(`mes-devoirs/?groupe=${groupe}`), [groupe])
  const ressources = useDonnees(() => api.get<RessourceDoc[]>(`groupes/${groupe}/ressources/?parcours=${slug}`), [groupe, slug])
  const erreur = s.erreur ?? series.erreur ?? evals.erreur
  return (
    <Cadre>
      {vue.eleve && <BandeauVueEleve retour={`/prof/${groupe}/${slug}`} />}
      {(s.chargement || series.chargement || evals.chargement) && <Chargement />}
      <MessageErreur erreur={erreur} onReessayer={() => { s.recharger(); series.recharger(); evals.recharger() }} />
      {s.donnees && !vue.eleve && <DiagnosticChapitre groupe={groupe} slug={slug} />}
      {s.donnees && !vue.eleve && <MaitriseChapitre groupe={groupe} slug={slug} />}
      {s.donnees && series.donnees && evals.donnees && (
        <VueChapitre groupe={groupe} s={s.donnees} series={series.donnees} evaluations={evals.donnees} devoirs={vue.eleve ? [] : devoirs.donnees ?? []} suffixe={vue.suffixe}
          ressources={(ressources.donnees ?? []).filter((r) => !vue.eleve || (r.publiee !== false && !r.masquee))} />
      )}
    </Cadre>
  )
}

/** Le prof : déposer une série, publier son corrigé, la donner en devoir, la supprimer (page du parcours). */
export function GestionSeries({ groupe, slug }: { groupe: string; slug: string }) {
  const series = useDonnees(() => api.get<Serie[]>(`groupes/${groupe}/parcours/${slug}/series/`), [groupe, slug])
  const [erreur, setErreur] = useState<Error | null>(null)
  const [envoi, setEnvoi] = useState(false)

  async function agir(action: () => Promise<unknown>) {
    setErreur(null)
    try {
      await action()
      series.recharger()
    } catch (e) {
      setErreur(e instanceof ErreurApi ? new Error(Object.values(e.champs()).join(' ') || e.message) : (e as Error))
    }
  }

  async function deposer(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault()
    const formulaire = ev.currentTarget
    const donnees = new FormData(formulaire)
    if (!(donnees.get('corrige') as File | null)?.size) donnees.delete('corrige')
    const quand = donnees.get('publication')
    donnees.delete('publication')
    if (quand === 'maintenant') donnees.set('corrige_publie_le', new Date().toISOString())
    else if (quand === 'date' && donnees.get('date_publication')) donnees.set('corrige_publie_le', new Date(String(donnees.get('date_publication'))).toISOString())
    donnees.delete('date_publication')
    setEnvoi(true)
    await agir(async () => { await api.post(`groupes/${groupe}/parcours/${slug}/series/`, donnees); formulaire.reset() })
    setEnvoi(false)
  }

  return (
    <section className="encart">
      <h2>Séries d’exercices</h2>
      <form className="formulaire-devoir" onSubmit={deposer}>
        <div className="grille-2">
          <label className="champ">Titre<input name="titre" required maxLength={200} placeholder="Série 3 — forme exponentielle" /></label>
          <label className="champ">Description (facultatif)<input name="description" maxLength={500} placeholder="12 exercices" /></label>
          <label className="champ">Énoncé (PDF, 10 Mo au plus)<input name="enonce" type="file" accept="application/pdf" required /></label>
          <label className="champ">Corrigé (PDF, facultatif)<input name="corrige" type="file" accept="application/pdf" /></label>
          <label className="champ">Publier le corrigé
            <select name="publication" defaultValue="plus-tard">
              <option value="plus-tard">Plus tard (bouton)</option>
              <option value="maintenant">Tout de suite</option>
              <option value="date">À une date</option>
            </select>
          </label>
          <label className="champ">Date de publication<input name="date_publication" type="datetime-local" /></label>
        </div>
        <button className="btn" type="submit" disabled={envoi}>{envoi ? 'Envoi…' : 'Déposer la série'}</button>
      </form>
      <MessageErreur erreur={erreur ?? series.erreur} />
      <div className="liste-series">
        {series.donnees?.map((x) => (
          <LigneSerie key={x.id} serie={x} actions={<>
            {x.a_corrige && !x.corrige_disponible && (
              <button type="button" className="btn petit" onClick={() => void agir(() => api.patch(`series/${x.id}/`, { publier_corrige: true }))}>
                Publier le corrigé{x.corrige_publie_le ? ` (prévu le ${new Date(x.corrige_publie_le).toLocaleDateString('fr-FR')})` : ''}
              </button>
            )}
            {!x.devoir && (
              <button type="button" className="btn ghost petit" onClick={() => void agir(() => api.post(`groupes/${groupe}/devoirs/`, { type: 'serie', serie: x.id, titre: x.titre }))}>
                Donner en devoir
              </button>
            )}
            <button type="button" className="btn danger petit" onClick={() => {
              if (window.confirm(`Supprimer « ${x.titre} » et ses fichiers ?`)) void agir(() => api.delete(`series/${x.id}/`))
            }}>Supprimer</button>
          </>} />
        ))}
      </div>
    </section>
  )
}
