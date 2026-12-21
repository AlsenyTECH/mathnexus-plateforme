import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import type { EtatCase, LigneSuiviParcours, NoteSuivi, PointCourbe, SuiviParcoursDonnees } from '../api/types'
import { BarreAvancement, Chargement, MessageErreur, Vide } from '../composants/communs'
import { useSondage } from './Direct'

/**
 * Lot 38 : le suivi d'un parcours dans une classe, pour le prof.
 *
 * La page relit `suivi/` toutes les 15 secondes tant qu'elle est ouverte et visible (useSondage, le même
 * mécanisme que la séance en direct du lot 15) : c'est le « temps réel », sans WebSocket.
 * Quatre blocs : « En ce moment », l'évolution de la classe, la grille élèves × étapes, le détail d'un élève.
 */

const SONDAGE_MS = 15000
const virgule = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',')
const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
const jour = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })

const ETATS: Record<EtatCase, { mot: string; signe: string }> = {
  validee: { mot: 'validée', signe: '✓' },
  en_cours: { mot: 'en cours', signe: '◐' },
  rattrapage: { mot: 'rattrapage à faire', signe: '↺' },
  pas_commencee: { mot: 'pas commencée', signe: '·' },
}

function depuis(iso: string | null, maintenant: string) {
  if (!iso) return 'jamais'
  const minutes = Math.round((new Date(maintenant).getTime() - new Date(iso).getTime()) / 60000)
  if (minutes < 1) return 'à l’instant'
  if (minutes < 60) return `il y a ${minutes} min`
  if (minutes < 24 * 60) return `il y a ${Math.round(minutes / 60)} h`
  return jour(iso)
}

function texteNote(n: NoteSuivi) {
  const verdict = n.reussie === null ? '' : n.reussie ? ' (réussi)' : ' (sous le seuil)'
  return `${n.titre} ${n.sur_20 === null ? '—' : virgule(n.sur_20)}/20${verdict}`
}

/** Une petite courbe (sur 20). `grande` : avec les valeurs écrites et un tableau caché pour les lecteurs d'écran. */
export function CourbeSur20({ points, nom, grande = false }: { points: PointCourbe[]; nom: string; grande?: boolean }) {
  const notes = points.filter((p): p is PointCourbe & { sur_20: number } => p.sur_20 !== null)
  if (!notes.length) return <span className="discret">—</span>
  const L = grande ? 560 : 96, H = grande ? 180 : 28, m = grande ? 26 : 3
  const x = (i: number) => m + (notes.length === 1 ? (L - 2 * m) / 2 : (i * (L - 2 * m)) / (notes.length - 1))
  const y = (v: number) => H - m - (v / 20) * (H - 2 * m)
  const resume = `Notes de ${nom} : de ${virgule(notes[0].sur_20)} à ${virgule(notes[notes.length - 1].sur_20)} sur 20`
  return (
    <figure className={grande ? 'courbe' : 'courbe-mini'}>
      {/* La petite courbe est dans un bouton qui porte déjà son nom : on la cache aux lecteurs d'écran. */}
      <svg viewBox={`0 0 ${L} ${H}`} {...(grande ? { role: 'img', 'aria-label': resume } : { 'aria-hidden': true })}>
        <line x1={m} x2={L - m} y1={y(10)} y2={y(10)} className="courbe-moyenne" />
        <polyline points={notes.map((n, i) => `${x(i)},${y(n.sur_20)}`).join(' ')} className="courbe-ligne" />
        {notes.map((n, i) => <circle key={i} cx={x(i)} cy={y(n.sur_20)} r={grande ? 5 : 2} className="courbe-point" />)}
        {grande && notes.map((n, i) => <text key={`t${i}`} x={x(i)} y={y(n.sur_20) - 10} textAnchor="middle" className="courbe-texte">{virgule(n.sur_20)}</text>)}
      </svg>
      {grande && (
        <>
          <figcaption className="discret">Tests et devoirs du parcours, sur 20 · pointillés : 10/20</figcaption>
          <table className="sr-only" aria-label={`Notes de ${nom}`}>
            <thead><tr><th>Quoi</th><th>Date</th><th>Note sur 20</th></tr></thead>
            <tbody>{notes.map((n, i) => <tr key={i}><td>{n.source}</td><td>{jour(n.le)}</td><td>{virgule(n.sur_20)}</td></tr>)}</tbody>
          </table>
        </>
      )}
    </figure>
  )
}

/** La classe semaine par semaine : moyenne des notes (courbe) et étapes validées par élève (barres). */
function EvolutionClasse({ classe, total }: { classe: SuiviParcoursDonnees['classe']; total: number }) {
  const L = 560, H = 170, m = 26
  const n = classe.semaines.length
  const pas = (L - 2 * m) / n
  const x = (i: number) => m + pas * (i + 0.5)
  const yNote = (v: number) => H - m - (v / 20) * (H - 2 * m)
  const yEtapes = (v: number) => H - m - (total ? v / total : 0) * (H - 2 * m)
  const notes = classe.semaines.map((s, i) => [i, s.moyenne] as const).filter((p): p is readonly [number, number] => p[1] !== null)
  const resume = `Classe : ${notes.length ? `moyenne de la dernière semaine notée ${virgule(notes[notes.length - 1][1])}/20` : 'pas encore de note'}, `
    + `${virgule(classe.semaines[n - 1]?.etapes_validees ?? 0)} étape(s) validée(s) par élève en moyenne`
  return (
    <figure className="courbe">
      <svg viewBox={`0 0 ${L} ${H}`} role="img" aria-label={resume}>
        {[0, 10, 20].map((v) => <line key={v} x1={m} x2={L - m} y1={yNote(v)} y2={yNote(v)} className="courbe-grille" />)}
        {classe.semaines.map((s, i) => (
          <rect key={s.debut} x={x(i) - pas * 0.3} width={pas * 0.6} y={yEtapes(s.etapes_validees)} height={H - m - yEtapes(s.etapes_validees)} className="suivi-barre" />
        ))}
        {notes.length > 1 && <polyline points={notes.map(([i, v]) => `${x(i)},${yNote(v)}`).join(' ')} className="courbe-ligne" />}
        {notes.map(([i, v]) => <circle key={i} cx={x(i)} cy={yNote(v)} r={5} className="courbe-point" />)}
        {notes.map(([i, v]) => <text key={`t${i}`} x={x(i)} y={yNote(v) - 10} textAnchor="middle" className="courbe-texte">{virgule(v)}</text>)}
        {classe.semaines.map((s, i) => <text key={`d${i}`} x={x(i)} y={H - 6} textAnchor="middle" className="courbe-texte petit">{jour(s.debut)}</text>)}
      </svg>
      <figcaption className="discret">Par semaine : la courbe donne la moyenne des notes (sur 20), les barres l’avancement moyen (étapes validées par élève, sur {total}).</figcaption>
      <table className="sr-only" aria-label="Évolution de la classe">
        <thead><tr><th>Semaine du</th><th>Moyenne sur 20</th><th>Étapes validées par élève</th></tr></thead>
        <tbody>{classe.semaines.map((s) => <tr key={s.debut}><td>{jour(s.debut)}</td><td>{s.moyenne === null ? '—' : virgule(s.moyenne)}</td><td>{virgule(s.etapes_validees)}</td></tr>)}</tbody>
      </table>
    </figure>
  )
}

function Maitrise({ m }: { m: LigneSuiviParcours['maitrise'] }) {
  const total = (m.acquis ?? 0) + (m.en_cours ?? 0) + (m.fragile ?? 0) + (m.pas_commence ?? 0)
  if (!total) return <span className="discret">—</span>
  return (
    <span className="suivi-maitrise" title={`${m.acquis ?? 0} acquis, ${m.en_cours ?? 0} en cours, ${m.fragile ?? 0} à retravailler`}>
      <strong>{m.acquis ?? 0}</strong>/{total} acquis{m.fragile ? <span className="suivi-fragile"> · {m.fragile} à retravailler</span> : null}
    </span>
  )
}

function Case({ eleve, etape, c }: { eleve: string; etape: string; c: LigneSuiviParcours['cases'][string] }) {
  const e = ETATS[c.etat]
  const etiquette = `${eleve} · ${etape} : ${e.mot}${c.notes.length ? `, ${c.notes.map(texteNote).join(', ')}` : ''}`
  return (
    <td className={`suivi-case suivi-${c.etat}`} aria-label={etiquette} title={etiquette}>
      <span aria-hidden="true">{e.signe}</span>
      {c.notes.map((n) => (
        <span key={n.cle} aria-hidden="true" className={`suivi-note ${n.reussie === false ? 'ko' : n.reussie ? 'ok' : ''}`}>
          {n.role === 'entree' ? 'E ' : ''}{n.sur_20 === null ? '—' : virgule(n.sur_20)}
        </span>
      ))}
    </td>
  )
}

export function SuiviParcours({ groupe, slug }: { groupe: string; slug: string }) {
  const s = useSondage(() => api.get<SuiviParcoursDonnees>(`groupes/${groupe}/parcours/${slug}/suivi/`), SONDAGE_MS, true)
  const [choisi, setChoisi] = useState<string | null>(null)
  const d = s.donnees
  // Le détail s'ouvre sous la grille : on l'amène à l'écran (scrollIntoView manque dans les tests).
  useEffect(() => {
    if (choisi) document.querySelector('.suivi-detail')?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
  }, [choisi])
  if (!d) return s.erreur ? <MessageErreur erreur={s.erreur} /> : <Chargement />
  const total = d.etapes.length
  const enLigne = d.eleves.filter((e) => e.en_ligne).length
  const detail = d.eleves.find((e) => e.id === choisi)
  return (
    <section className="suivi">
      <div className="suivi-entete">
        <h2>Suivi de la classe</h2>
        <span className="suivi-direct" aria-live="polite">
          <span className="suivi-point" aria-hidden="true" /> Mis à jour à {heure(d.maintenant)} · {enLigne} élève{enLigne > 1 ? 's' : ''} actif{enLigne > 1 ? 's' : ''}
        </span>
      </div>
      <MessageErreur erreur={s.erreur} />

      <div className="suivi-haut">
        <div className="carte">
          <h3>En ce moment</h3>
          {d.en_ce_moment.length ? (
            <ul className="suivi-fil">
              {d.en_ce_moment.map((x, i) => (
                <li key={i}><span className="discret">{depuis(x.quand, d.maintenant)}</span> <strong>{x.eleve}</strong> {x.texte}</li>
              ))}
            </ul>
          ) : <p className="discret">Rien depuis 24 heures.</p>}
        </div>
        <div className="carte">
          <h3>La classe, semaine par semaine</h3>
          <p className="discret">Moyenne du parcours : {d.classe.moyenne === null ? '—' : `${virgule(d.classe.moyenne)}/20`}</p>
          <EvolutionClasse classe={d.classe} total={total} />
        </div>
      </div>

      {d.eleves.length === 0 ? <Vide titre="Aucun élève inscrit dans cette classe." /> : (
        <div className="table-wrap">
          <table className="tableau-progression suivi-grille">
            <thead>
              <tr>
                <th>Élève</th>
                <th>Avancement</th>
                {d.etapes.map((e, i) => <th key={e.cle} className="c" title={`${e.partie} › ${e.titre}`}>{i + 1}{e.rattrapage ? '↺' : ''}</th>)}
                <th>Tests</th>
                <th>Devoirs</th>
                <th>Savoir-faire</th>
                <th>Évolution</th>
                <th>Activité</th>
              </tr>
            </thead>
            <tbody>
              {d.eleves.map((el) => {
                const nom = `${el.prenom} ${el.nom}`
                return (
                  <tr key={el.id} aria-selected={choisi === el.id}>
                    <td>
                      {el.en_ligne && <span className="suivi-point" aria-hidden="true" />}
                      <Link to={`/prof/${groupe}/eleves/${el.id}`}>{nom}</Link>
                    </td>
                    <td><BarreAvancement validees={el.validees} total={total} /></td>
                    {d.etapes.map((e) => <Case key={e.cle} eleve={nom} etape={e.titre} c={el.cases[e.cle]} />)}
                    <td>{el.moyenne_tests === null ? '—' : virgule(el.moyenne_tests)}</td>
                    <td>{el.moyenne_devoirs === null ? '—' : virgule(el.moyenne_devoirs)}</td>
                    <td><Maitrise m={el.maitrise} /></td>
                    <td>
                      <button type="button" className="lien-bouton" aria-label={`Courbe de ${nom}`} onClick={() => setChoisi(choisi === el.id ? null : el.id)}>
                        <CourbeSur20 points={el.courbe} nom={nom} />
                      </button>
                    </td>
                    <td>{el.en_ligne ? <span className="badge ok">En ligne</span> : depuis(el.derniere_activite, d.maintenant)}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Classe</th>
                <td />
                {d.etapes.map((e) => (
                  <td key={e.cle} className="c" title={`${e.titre} : ${e.validees} élève(s) sur ${d.eleves.length} l’ont validée`}>
                    <span>{e.validees}/{d.eleves.length}</span>
                    {e.moyenne !== null && <span className="suivi-note">{virgule(e.moyenne)}</span>}
                  </td>
                ))}
                <td colSpan={5} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="discret suivi-legende">✓ validée · ◐ en cours · ↺ rattrapage à faire · « · » pas commencée. Sous le signe : la note du test (sur 20), en rouge sous le seuil ; « E » : test d’entrée. Touche la petite courbe d’un élève pour l’agrandir.</p>

      {detail && (
        <div className="carte suivi-detail">
          <h3>{detail.prenom} {detail.nom}</h3>
          <CourbeSur20 points={detail.courbe} nom={`${detail.prenom} ${detail.nom}`} grande />
          <p><Link className="btn ghost petit" to={`/prof/${groupe}/eleves/${detail.id}`}>Ouvrir sa fiche complète</Link></p>
        </div>
      )}
    </section>
  )
}
