import { FondMatiere } from '../composants/FondMatiere'
import { DiagnosticChapitre, MaitriseChapitre } from './Maitrise'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, ErreurApi } from '../api/client'
import type { DevoirEleve, EtapeSommaire, EvaluationChapitre, PartieSommaire, RessourceDoc, Serie, Sommaire } from '../api/types'
import { BarreProgression, Cadre, Chargement, MessageErreur, Retour, useDonnees } from '../composants/communs'
import { Pictogramme } from '../composants/Coquille'
import { LigneAction } from './Tableaux'
import { duree, etatCarte } from '../catalogue'
import { numeroterEtapes } from '../utilitaires'
import { assombrir, IllustrationParcours, choisirIllustration, LigneLien } from '../illustrations'
import { BandeauVueEleve, useVue } from '../vueEleve'

const pluriel = (n: number, mot: string, motPluriel = `${mot}s`) => `${n} ${n > 1 ? motPluriel : mot}`
const jour = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

/** Une leçon du chapitre : toute la ligne se touche. L'état est écrit, la pastille ne fait que l'appuyer. */
function LigneLecon({ x, numero, href, ici }: { x: EtapeSommaire; numero: number; href: string; ici: boolean }) {
  const etat = x.validee ? 'Terminée' : !x.accessible ? (x.raison === 'premium' ? 'Offre Premium' : 'Pas encore ouverte') : ici ? 'C’est ici' : ''
  const corps = (
    <>
      <span className={`lecon-num${x.validee ? ' faite' : ici ? ' ici' : ''}`} aria-hidden="true">{x.validee ? '✓' : numero}</span>
      <span className="ligne-action-texte">
        <strong>{x.titre}</strong>
        <span>{x.duree_min ? `${duree(x.duree_min)}${etat ? `, ${etat.toLowerCase()}` : ''}` : etat}</span>
        {x.rattrapage_conseille && <span className="etat-savoir fragile">À revoir avant la suite</span>}
      </span>
    </>
  )
  return (
    <li>
      {x.accessible
        ? <Link className={`ligne-action lecon${ici ? ' ici' : ''}`} to={href}>{corps}<Pictogramme nom="suivant" taille={22} /></Link>
        : <span className="ligne-action lecon fermee">{corps}</span>}
    </li>
  )
}

/** Une rubrique repliée de « Pour t'entraîner ». */
function Rubrique({ titre, detail, icone, children }: { titre: string; detail: string; icone: Parameters<typeof Pictogramme>[0]['nom']; children: ReactNode }) {
  return (
    <details className="rubrique">
      <summary className="ligne-action"><Pictogramme nom={icone} taille={26} />
        <span className="ligne-action-texte"><strong>{titre}</strong><span>{detail}</span></span>
        <Pictogramme nom="suivant" taille={22} />
      </summary>
      <div className="liste-series">{children}</div>
    </details>
  )
}

/**
 * La page d'un chapitre (lot 10, refaite au lot 40), sans appel réseau (testée seule) : continuer, la liste des
 * leçons, puis de quoi s'entraîner. Un chapitre en plusieurs parties n'ouvre que la partie en cours.
 */
export function VueChapitre({ groupe, s, series, evaluations, devoirs, suffixe = '', ressources = [], pied }: {
  groupe: string; s: Sommaire; series: Serie[]; evaluations: EvaluationChapitre[]; devoirs: DevoirEleve[]; suffixe?: string; ressources?: RessourceDoc[]; pied?: ReactNode
}) {
  const seriesBiblio = ressources.filter((r) => r.type === 'serie')
  const autres = ressources.filter((r) => r.type === 'fiche' || r.type === 'ressource')
  const nbSeries = series.length + seriesBiblio.length
  const numeros = numeroterEtapes(s)
  const e = etatCarte(s)
  const aFaire = devoirs.filter((d) => d.parcours === s.slug && (d.statut === 'a_faire' || d.statut === 'en_retard'))
  const ici = s.reprendre?.cle
  const partieIci = Math.max(0, s.parties.findIndex((p) => p.etapes.some((x) => x.cle === ici)))
  const lignes = (p: PartieSommaire) => (
    <ul className="liste-lecons">
      {p.etapes.map((x) => <LigneLecon key={x.cle} x={x} numero={numeros[x.cle]} ici={x.cle === ici} href={`/classe/${groupe}/${s.slug}/${x.cle}${suffixe}`} />)}
    </ul>
  )
  return (
    <div className="chapitre chapitre-simple">
      <Retour vers={`/classe/${groupe}?matiere=${encodeURIComponent(s.matiere)}`} libelle="Mes cours" />
      <section className="chapitre-tete banniere-chapitre" style={{ background: `linear-gradient(120deg, ${assombrir(s.couverture.couleur, 0.6)} 0%, ${s.couverture.couleur} 100%)` }}>
        <FondMatiere matiere={s.matiere}><IllustrationParcours p={s} forme="banniere" /></FondMatiere>
        <div className="chapitre-tete-corps">
          <h1>{s.titre}</h1>
          <p className="chapitre-chiffres">{[s.niveau, `${pluriel(s.avancement.validees, 'leçon faite', 'leçons faites')} sur ${s.avancement.total}`].filter(Boolean).join('. ')}</p>
          <BarreProgression valeur={s.avancement.validees} total={s.avancement.total} libelle="Progression du chapitre" texte="" />
          {s.reprendre && (
            <Link className="btn btn-grand" to={`/classe/${groupe}/${s.slug}/${s.reprendre.cle}${suffixe}`}>
              {e.pct > 0 ? 'Continuer ma leçon' : 'Commencer'}<span className="sr-only"> : {s.reprendre.titre}</span>
            </Link>
          )}
        </div>
      </section>

      {aFaire.length > 0 && (
        <section className="accueil-bloc">
          <h2>À rendre dans ce chapitre</h2>
          {aFaire.map((d) => <LigneAction key={d.id} vers={`/classe/${groupe}/devoirs/${d.id}`} icone="devoir" titre={d.titre} alerte={d.statut === 'en_retard'}
            detail={d.statut === 'en_retard' ? 'En retard' : d.date_limite ? `Avant le ${jour(d.date_limite)}` : 'Sans date limite'} />)}
        </section>
      )}

      <section className="accueil-bloc">
        <h2>Les leçons</h2>
        {s.parties.length === 1 ? lignes(s.parties[0]) : s.parties.map((p, i) => (
          <details key={p.cle} className="partie-repliee" open={i === partieIci}>
            <summary><span>{p.titre}</span><span className="discret">{p.etapes.filter((x) => x.validee).length} sur {p.etapes.length}</span></summary>
            {lignes(p)}
          </details>
        ))}
      </section>

      {(nbSeries > 0 || autres.length > 0 || evaluations.length > 0) && (
        <section className="accueil-bloc">
          <h2>Pour t’entraîner</h2>
          {nbSeries > 0 && (
            <Rubrique titre="Exercices à imprimer" detail={`${pluriel(nbSeries, 'série')} en PDF`} icone="devoir">
              {series.map((x) => <LigneSerie key={x.id} serie={x} />)}
              {seriesBiblio.map((r) => <LigneRessource key={r.id} r={r} />)}
            </Rubrique>
          )}
          {autres.length > 0 && (
            <Rubrique titre="Fiches et documents" detail={pluriel(autres.length, 'document')} icone="bibliotheque">
              {autres.map((r) => <LigneRessource key={r.id} r={r} />)}
            </Rubrique>
          )}
          {evaluations.length > 0 && (
            <Rubrique titre="M’évaluer" detail={`${pluriel(evaluations.length, 'test')}, noté${evaluations.length > 1 ? 's' : ''} tout de suite`} icone="progres">
              {evaluations.map((v) => {
                const id = `ev-${v.cle}`
                return (
                  <article key={v.cle} className="ligne-serie" aria-labelledby={id}>
                    <div className="ligne-serie-corps">
                      <h3 id={id}>{v.titre}</h3>
                      <span className="discret">{v.etape_titre}{v.duree_min ? `, ${v.duree_min} minutes` : ''}</span>
                    </div>
                    {v.meilleur && <span className={`note-ev${v.meilleur.reussie ? ' reussie' : ''}`}>{v.meilleur.score} / {v.meilleur.total}</span>}
                    {v.accessible
                      ? <Link className="btn ghost petit" to={lienTest(groupe, s.slug, v, suffixe)}>{v.tentatives ? 'Refaire' : 'Commencer'}<span className="sr-only"> : {v.titre}</span></Link>
                      : <span className="discret">Pas encore ouvert</span>}
                  </article>
                )
              })}
            </Rubrique>
          )}
        </section>
      )}
      {pied}
      {/* Lot 33 : le lien entre ce chapitre et une autre science. */}
      <LigneLien nom={choisirIllustration(s)} />
    </div>
  )
}

/** Le lien d'un test ouvre la leçon et descend jusqu'au test. */
function lienTest(groupe: string, slug: string, v: EvaluationChapitre, suffixe: string): string {
  return `/classe/${groupe}/${slug}/${v.cle_etape}${suffixe}${suffixe ? '&' : '?'}test=${encodeURIComponent(v.cle)}`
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
  const evals = useDonnees(() => api.get<EvaluationChapitre[]>(`groupes/${groupe}/parcours/${slug}/evaluations-chapitre/${vue.eleve ? '?vue=eleve' : ''}`), [groupe, slug, vue.eleve])
  const devoirs = useDonnees(() => api.get<DevoirEleve[]>(`mes-devoirs/?groupe=${groupe}`), [groupe])
  const ressources = useDonnees(() => api.get<RessourceDoc[]>(`groupes/${groupe}/ressources/?parcours=${slug}`), [groupe, slug])
  const erreur = s.erreur ?? series.erreur ?? evals.erreur
  return (
    <Cadre>
      {vue.eleve && <BandeauVueEleve retour={`/prof/${groupe}/${slug}`} />}
      {(s.chargement || series.chargement || evals.chargement) && <Chargement />}
      <MessageErreur erreur={erreur} onReessayer={() => { s.recharger(); series.recharger(); evals.recharger() }} />
      {s.donnees && !vue.eleve && <DiagnosticChapitre groupe={groupe} slug={slug} />}
      {s.donnees && series.donnees && evals.donnees && (
        <VueChapitre groupe={groupe} s={s.donnees} series={series.donnees} evaluations={evals.donnees} devoirs={vue.eleve ? [] : devoirs.donnees ?? []} suffixe={vue.suffixe}
          pied={vue.eleve ? null : <MaitriseChapitre groupe={groupe} slug={slug} />}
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
