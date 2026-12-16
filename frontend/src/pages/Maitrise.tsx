/**
 * Lot 27 : la séance du jour en premier écran, « ce que je sais faire » par savoir-faire, les exercices à
 * refaire, et la carte d'une version pour l'admin. Chaque bloc charge ses données lui-même (useDonnees) :
 * on le pose dans une page sans rien lui passer d'autre que la classe et le parcours.
 */
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { useDonnees } from '../composants/communs'

export interface Seance {
  devoirs: { id: string; titre: string; statut: string }[]
  etapes: { parcours: string; parcours_titre: string; cle: string; titre: string; duree_min: number | null; partie: string; commencee: boolean; rattrapage?: boolean }[]
  revisions: number
  exercices_a_revoir?: number
}

/** Les trois temps de la séance, dans l'ordre : réviser, avancer, rendre. Fonction pure, testée seule. */
export function tempsDeSeance(s: Seance, groupe: string) {
  const aRevoir = s.revisions + (s.exercices_a_revoir ?? 0)
  const etape = s.etapes[0]
  return [
    { cle: 'reviser', titre: 'Réviser', actif: aRevoir > 0, lien: `/classe/${groupe}/carnet`,
      texte: aRevoir > 0 ? `${aRevoir} question${aRevoir > 1 ? 's' : ''} à revoir, environ 5 minutes` : 'Rien à revoir aujourd’hui' },
    { cle: 'avancer', titre: etape?.rattrapage ? 'Rattraper' : 'Avancer', actif: Boolean(etape), lien: etape ? `/classe/${groupe}/${etape.parcours}/${etape.cle}` : '',
      texte: etape ? `${etape.titre}${etape.duree_min ? `, ${etape.duree_min} min` : ''} · ${etape.parcours_titre}` : 'Aucune étape ouverte pour l’instant' },
    { cle: 'rendre', titre: 'Rendre', actif: s.devoirs.length > 0, lien: `/classe/${groupe}/tableau`,
      texte: s.devoirs.length > 0 ? `${s.devoirs.length} devoir${s.devoirs.length > 1 ? 's' : ''} à rendre${s.devoirs.some((d) => d.statut === 'en_retard') ? ', dont un en retard' : ''}` : 'Aucun devoir en attente' },
  ]
}

export function SeanceDuJour({ groupe }: { groupe: string }) {
  const s = useDonnees(() => api.get<Seance>(`groupes/${groupe}/seance/`), [groupe])
  if (!s.donnees) return null
  const temps = tempsDeSeance(s.donnees, groupe)
  const premier = temps.find((t) => t.actif)
  return (
    <section className="jour-seance" aria-labelledby="titre-seance">
      <div className="jour-tete">
        <h2 id="titre-seance">Ma séance du jour</h2>
        {premier
          ? <Link className="btn" to={premier.lien}>Commencer : {premier.titre.toLowerCase()}</Link>
          : <p className="discret">Rien de prévu aujourd’hui. Choisis un chapitre ci-dessous.</p>}
      </div>
      <ol className="jour-temps">
        {temps.map((t, i) => (
          <li key={t.cle} className={t.actif ? '' : 'sans-travail'}>
            <span className="jour-num" aria-hidden="true">{i + 1}</span>
            <div>
              {t.actif ? <Link to={t.lien}><strong>{t.titre}</strong></Link> : <strong>{t.titre}</strong>}
              <div className="discret">{t.texte}</div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

export interface SavoirFaire { cle: string; titre: string; etat: 'pas_commence' | 'en_cours' | 'fragile' | 'acquis'; reponses: number; justes: number; exercices: number }
const ETATS: Record<SavoirFaire['etat'], string> = { pas_commence: 'Pas commencé', en_cours: 'En cours', fragile: 'À retravailler', acquis: 'Acquis' }

export function ListeMaitrise({ savoirs }: { savoirs: SavoirFaire[] }) {
  if (savoirs.length === 0) return null
  const acquis = savoirs.filter((s) => s.etat === 'acquis').length
  return (
    <section className="carte maitrise" aria-labelledby="titre-maitrise">
      <h2 id="titre-maitrise">Ce que je sais faire</h2>
      <p className="discret">{acquis} savoir-faire acquis sur {savoirs.length}. Un savoir-faire est acquis après trois réponses, dont au moins 4 justes sur 5.</p>
      <ul className="liste-maitrise">
        {savoirs.map((s) => (
          <li key={s.cle}>
            <span className={`etat-savoir ${s.etat}`}>{ETATS[s.etat]}</span>
            <span>{s.titre}</span>
            {s.reponses > 0 && <span className="discret">{s.justes} sur {s.reponses}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function MaitriseChapitre({ groupe, slug }: { groupe: string; slug: string }) {
  const m = useDonnees(() => api.get<{ savoir_faire: SavoirFaire[] }>(`groupes/${groupe}/parcours/${slug}/maitrise/`), [groupe, slug])
  return m.donnees ? <ListeMaitrise savoirs={m.donnees.savoir_faire} /> : null
}

interface LigneClasse { cle: string; titre: string; pas_commence: number; en_cours: number; fragile: number; acquis: number; reponses: number; reussite: number | null }

export function TableauMaitriseClasse({ eleves, lignes }: { eleves: number; lignes: LigneClasse[] }) {
  if (lignes.length === 0) return null
  return (
    <section className="carte" aria-labelledby="titre-maitrise-classe">
      <h2 id="titre-maitrise-classe">Savoir-faire de la classe</h2>
      <p className="discret">{eleves} élève{eleves > 1 ? 's' : ''}. Les lignes les plus fragiles sont en haut : c’est par elles que commencer la prochaine séance.</p>
      <div className="table-wrap">
        <table className="table-maitrise">
          <thead><tr><th scope="col">Savoir-faire</th><th scope="col">Acquis</th><th scope="col">En cours</th><th scope="col">À retravailler</th><th scope="col">Pas commencé</th><th scope="col">Réussite</th></tr></thead>
          <tbody>
            {[...lignes].sort((a, b) => (a.reussite ?? 101) - (b.reussite ?? 101)).map((l) => (
              <tr key={l.cle}>
                <th scope="row">{l.titre}</th><td>{l.acquis}</td><td>{l.en_cours}</td><td>{l.fragile}</td><td>{l.pas_commence}</td>
                <td>{l.reussite === null ? '—' : `${l.reussite} %`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function MaitriseClasse({ groupe, slug }: { groupe: string; slug: string }) {
  const m = useDonnees(() => api.get<{ eleves: number; savoir_faire: LigneClasse[] }>(`groupes/${groupe}/parcours/${slug}/maitrise-classe/`), [groupe, slug])
  return m.donnees ? <TableauMaitriseClasse eleves={m.donnees.eleves} lignes={m.donnees.savoir_faire} /> : null
}

interface ARevoir { parcours: string; parcours_titre: string; etape: string; etape_titre: string; cle: string; titre: string; reussites_de_suite: number }

export function ExercicesARevoir({ groupe }: { groupe: string }) {
  const r = useDonnees(() => api.get<{ a_revoir: ARevoir[]; total: number }>(`groupes/${groupe}/exercices-a-revoir/`), [groupe])
  if (!r.donnees || r.donnees.total === 0) return null
  return (
    <section className="carte" aria-labelledby="titre-a-refaire">
      <h2 id="titre-a-refaire">Exercices à refaire aujourd’hui</h2>
      <p className="discret">Un exercice raté revient le lendemain, puis à 3, 7 et 30 jours. Refais-le sans regarder la correction.</p>
      <ul className="liste-etapes">
        {r.donnees.a_revoir.map((x) => (
          <li key={`${x.parcours}/${x.cle}`}>
            <span className="pastille-etat en-cours" role="img" aria-label="À refaire" />
            <div>
              <Link to={`/classe/${groupe}/${x.parcours}/${x.etape}`}>{x.titre}</Link>
              <div className="discret">{x.etape_titre} · {x.parcours_titre}</div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

interface Couverture {
  parties: { cle: string; titre: string; etapes: number; exercices: number; type_examen: number; figures: number; evaluations: number; videos: number; rattrapages: number }[]
  savoir_faire: { cle: string; titre: string; exercices: number }[]
}

export function TableauCouverture({ c }: { c: Couverture }) {
  const sans = c.savoir_faire.filter((s) => s.exercices === 0)
  return (
    <section className="carte" aria-labelledby="titre-couverture">
      <h2 id="titre-couverture">Ce que contient cette version</h2>
      <div className="table-wrap">
        <table className="table-maitrise">
          <thead><tr><th scope="col">Partie</th><th scope="col">Étapes</th><th scope="col">Vidéos</th><th scope="col">Graphiques</th><th scope="col">Exercices</th><th scope="col">Type examen</th><th scope="col">Évaluations</th><th scope="col">Rattrapages</th></tr></thead>
          <tbody>
            {c.parties.map((p) => (
              <tr key={p.cle}><th scope="row">{p.titre}</th><td>{p.etapes}</td><td>{p.videos}</td><td>{p.figures}</td><td>{p.exercices}</td><td>{p.type_examen}</td><td>{p.evaluations}</td><td>{p.rattrapages}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      {c.savoir_faire.length === 0
        ? <p className="discret">Ce parcours ne déclare pas encore de savoir-faire (format 4).</p>
        : sans.length === 0
          ? <p className="discret">Les {c.savoir_faire.length} savoir-faire ont au moins un exercice.</p>
          : <p className="encart">Sans exercice : {sans.map((s) => s.titre).join(' ; ')}.</p>}
    </section>
  )
}

export function CouvertureVersion({ version }: { version: string }) {
  const c = useDonnees(() => api.get<Couverture>(`admin/contenus/versions/${version}/couverture/`), [version])
  return c.donnees ? <TableauCouverture c={c.donnees} /> : null
}

interface DiagnosticEntree { fait: boolean; a_reprendre: { cle: string; titre: string; etapes: { cle: string; titre: string }[] }[] }

/** Lot 28 : après le test d'entrée, ce qu'il faut reprendre d'abord, avec les étapes qui y préparent. */
export function CarteDiagnostic({ d, groupe, slug }: { d: DiagnosticEntree; groupe: string; slug: string }) {
  if (!d.fait) return null
  return (
    <section className="carte maitrise" aria-labelledby="titre-diagnostic">
      <h2 id="titre-diagnostic">Après ton test d’entrée</h2>
      {d.a_reprendre.length === 0
        ? <p>Tout est en place : tu peux commencer le chapitre.</p>
        : (
          <>
            <p className="discret">Reprends d’abord ces points : la suite du chapitre s’appuie dessus.</p>
            <ul className="liste-maitrise">
              {d.a_reprendre.map((s) => (
                <li key={s.cle}>
                  <span className="etat-savoir fragile">À reprendre</span>
                  <span>{s.titre}</span>
                  {s.etapes.map((e) => <Link key={e.cle} to={`/classe/${groupe}/${slug}/${e.cle}`}>{e.titre}</Link>)}
                </li>
              ))}
            </ul>
          </>
        )}
    </section>
  )
}

export function DiagnosticChapitre({ groupe, slug }: { groupe: string; slug: string }) {
  const d = useDonnees(() => api.get<DiagnosticEntree>(`groupes/${groupe}/parcours/${slug}/diagnostic/`), [groupe, slug])
  return d.donnees ? <CarteDiagnostic d={d.donnees} groupe={groupe} slug={slug} /> : null
}
