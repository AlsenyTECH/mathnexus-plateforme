import { FondMatiere } from '../composants/FondMatiere'
import { MaitriseClasse } from './Maitrise'
import { GestionSeries } from './Chapitre'
import { TableauProfClasse, VueAujourdhui } from './Tableaux'
import { LancerSeance } from './Direct'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api/client'
import type { AujourdhuiDonnees, Groupe, Membre, ResumeParcours, Sommaire, TableauProgression } from '../api/types'
import { Decor } from '../composants/Decor'
import { assombrir, Illustration, IllustrationParcours } from '../illustrations'
import { apparenceMatiere } from '../matieres'
import { useSession } from '../session'
import { BarreAvancement, Cadre, Chargement, MessageErreur, Onglets, useDonnees, Vide } from '../composants/communs'
import { ACorriger, DevoirsDeLaClasse } from './Devoirs'
import { TableauDeClasse } from './Suivi'

/** Lot 21 : l'accueil du prof — « Aujourd'hui », ses classes et ses matières. */
export function MesClasses() {
  const { session } = useSession()
  const g = useDonnees(() => api.get<Groupe[]>('groupes/'), [])
  const a = useDonnees(() => api.get<AujourdhuiDonnees>('aujourdhui/'), [])
  const classes = g.donnees?.filter((x) => x.mon_role === 'prof' || x.mon_role === 'admin') ?? []
  const commeEleve = g.donnees?.filter((x) => x.mon_role === 'eleve') ?? []
  const d = a.donnees
  const resume = d ? [
    d.copies ? `${d.copies} copie${d.copies > 1 ? 's' : ''} à corriger` : 'aucune copie à corriger',
    d.questions.length ? `${d.questions.length} question${d.questions.length > 1 ? 's' : ''} d’élèves` : null,
  ].filter(Boolean).join(' · ') : ''
  return (
    <Cadre>
      <section className="banniere banniere-accueil" aria-labelledby="titre-prof">
        <Decor />
        <div className="banniere-accueil-texte">
          <p className="banniere-date">{new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 id="titre-prof" className="cadre-titre">Bonjour {session?.utilisateur.prenom}</h1>
          <p>{resume ? `Aujourd’hui : ${resume}.` : 'Tes classes et ce qui t’attend aujourd’hui.'}</p>
        </div>
        <div className="raccourcis">
          <Link className="btn" to="/prof/bibliotheque">Déposer un document</Link>
          <Link className="btn ghost" to="/prof/banque">Banque d’exercices</Link>
        </div>
      </section>
      {a.chargement && <Chargement lignes={1} />}
      <MessageErreur erreur={a.erreur ?? g.erreur} onReessayer={() => { a.recharger(); g.recharger() }} />
      {d && <VueAujourdhui a={d} resoudre={(id) => void api.patch(`questions-eleves/${id}/`, { resolue: true }).then(a.recharger)} />}
      <ACorriger />
      <section className="section-accueil" aria-labelledby="titre-classes">
        <div className="section-tete"><h2 id="titre-classes">Mes classes</h2></div>
        {g.chargement && <Chargement lignes={2} />}
        {g.donnees && classes.length === 0 && <Vide titre="Aucune classe pour l’instant" texte="L’administrateur t’affectera à une matière dans une classe." />}
        <div className="grille-matieres">
          {classes.map((x) => {
            const stats = d?.classes.find((c) => c.id === x.id)
            const matiere = x.mes_matieres?.[0] ?? ''
            const ap = apparenceMatiere(matiere)
            return (
              <Link key={x.id} className="carte-matiere" to={`/prof/${x.id}`}>
                <span className="carte-matiere-dessin"><Illustration nom={ap.illustration} couleur={ap.couleur} /></span>
                <span className="carte-matiere-corps">
                  <strong>{x.nom}</strong>
                  <span className="discret">{x.mes_matieres?.length ? x.mes_matieres.join(' · ') : x.organisation_nom} · {x.annee_libelle}</span>
                  {stats && <span className="puces-classe"><span>{stats.eleves} élève{stats.eleves > 1 ? 's' : ''}</span>{stats.copies > 0 && <span className="alerte">{stats.copies} à corriger</span>}</span>}
                </span>
              </Link>
            )
          })}
        </div>
      </section>
      {commeEleve.length > 0 && (
        <section className="section-accueil" aria-labelledby="titre-etudes">
          <div className="section-tete"><h2 id="titre-etudes">Mes études</h2></div>
          <ul className="liste-cartes">
            {commeEleve.map((x) => (
              <li key={x.id}>
                <Link className="carte-choix" to={`/classe/${x.id}/tableau`}>
                  <strong>{x.nom}</strong>
                  <span>Mon espace d’étudiant : mes parcours, ma progression</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Cadre>
  )
}

type OngletClasse = 'ensemble' | 'eleves' | 'devoirs' | 'chapitres'

export function ClasseProf() {
  const { groupe = '' } = useParams()
  const g = useDonnees(() => api.get<Groupe>(`groupes/${groupe}/`), [groupe])
  const membres = useDonnees(() => api.get<Membre[]>(`groupes/${groupe}/membres/`), [groupe])
  const parcours = useDonnees(() => api.get<ResumeParcours[]>(`groupes/${groupe}/parcours/`), [groupe])
  const [onglet, setOnglet] = useState<OngletClasse>('ensemble')
  const eleves = membres.donnees?.filter((m) => m.role === 'eleve') ?? []
  const miens = parcours.donnees?.filter((p) => p.enseigne !== false) ?? []
  const matiere = g.donnees?.mes_matieres?.[0] ?? miens[0]?.matiere ?? ''
  const ap = apparenceMatiere(matiere)
  return (
    <Cadre>
      <nav className="fil" aria-label="Fil d'Ariane"><Link to="/prof">Mes classes</Link> › {g.donnees?.nom}</nav>
      <section className="banniere banniere-matiere" style={{ background: `linear-gradient(120deg, ${assombrir(ap.couleur, 0.62)} 0%, ${ap.couleur} 100%)` }}>
        <FondMatiere matiere={matiere}><Illustration nom={ap.illustration} couleur={ap.couleur} forme="banniere" /></FondMatiere>
        <div className="catalogue-tete">
          <p className="banniere-date">{g.donnees?.mes_matieres?.join(' · ') || 'Classe'} · {eleves.length} élève{eleves.length > 1 ? 's' : ''}</p>
          <h1 className="cadre-titre">{g.donnees?.nom ?? '…'}</h1>
          <div className="raccourcis">
            {miens[0] && <Link className="btn" to={`/classe/${groupe}/${miens[0].slug}?vue=eleve`}>Voir comme un élève</Link>}
            <Link className="btn ghost" to="/prof/bibliotheque">Bibliothèque</Link>
          </div>
        </div>
      </section>
      <MessageErreur erreur={g.erreur ?? membres.erreur ?? parcours.erreur} />
      <Onglets libelle="Sections de la classe" actif={onglet} changer={setOnglet} onglets={[
        { id: 'ensemble', nom: 'Vue d’ensemble' },
        { id: 'eleves', nom: `Élèves (${eleves.length})` },
        { id: 'devoirs', nom: 'Devoirs et évaluations' },
        { id: 'chapitres', nom: `Chapitres (${miens.length})` },
      ]} />
      {onglet === 'ensemble' && <div role="tabpanel" id="panneau-ensemble" aria-labelledby="onglet-ensemble"><TableauProfClasse groupe={groupe} /></div>}
      {onglet === 'eleves' && (
        <div role="tabpanel" id="panneau-eleves" aria-labelledby="onglet-eleves" className="pile">
          {membres.chargement && <Chargement />}
          {eleves.length === 0 && <Vide titre="Aucun élève pour l’instant" texte="Donne-leur le code d’inscription de la classe (Administration › Classes)." />}
          {eleves.length > 0 && (
            <ul className="grille-eleves">
              {eleves.map((m) => (
                <li key={m.utilisateur}>
                  <Link to={`/prof/${groupe}/eleves/${m.utilisateur}`}>
                    <span className="avatar" aria-hidden="true">{(m.prenom[0] ?? '') + (m.nom[0] ?? '')}</span>
                    <span>{m.prenom} {m.nom}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <TableauDeClasse groupe={groupe} />
        </div>
      )}
      {onglet === 'devoirs' && (
        <div role="tabpanel" id="panneau-devoirs" aria-labelledby="onglet-devoirs">
          <DevoirsDeLaClasse groupe={groupe} eleves={eleves} parcours={miens} />
        </div>
      )}
      {onglet === 'chapitres' && (
        <div role="tabpanel" id="panneau-chapitres" aria-labelledby="onglet-chapitres">
          {parcours.chargement && <Chargement />}
          {parcours.donnees && miens.length === 0 && <Vide titre="Aucun chapitre de ta matière" texte="Les parcours rattachés à cette classe apparaîtront ici." />}
          <div className="grille-chapitres">
            {miens.map((p) => (
              <article key={p.slug} className="carte-chapitre" aria-labelledby={`ch-${p.slug}`}>
                <div className="couverture" style={{ background: p.couverture.couleur }} aria-hidden="true"><IllustrationParcours p={p} /></div>
                <div className="carte-chapitre-corps">
                  <span className="carte-structure">{p.matiere} · {p.nb_etapes} étapes · {p.ouverture === 'progressive' ? 'ouverture progressive' : 'tout ouvert'}</span>
                  <h3 id={`ch-${p.slug}`}>{p.titre}</h3>
                  <div className="carte-chapitre-pied">
                    <Link to={`/prof/${groupe}/${p.slug}`}>Progression et ouverture <span aria-hidden="true">→</span></Link>
                    <Link to={`/classe/${groupe}/${p.slug}?vue=eleve`}>Voir comme un élève <span aria-hidden="true">→</span></Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </Cadre>
  )
}

export function ProgressionProf() {
  const { groupe = '', slug = '' } = useParams()
  const tableau = useDonnees(() => api.get<TableauProgression>(`groupes/${groupe}/parcours/${slug}/progression/`), [groupe, slug])
  const sommaire = useDonnees(() => api.get<Sommaire>(`groupes/${groupe}/parcours/${slug}/`), [groupe, slug])
  const [ouvertes, setOuvertes] = useState<string[] | null>(null)
  const [erreur, setErreur] = useState<Error | null>(null)
  const t = tableau.donnees
  const s = sommaire.donnees

  async function basculer(cle: string, ouvrir: boolean) {
    setErreur(null)
    try {
      const r = await api.post<{ ouvertes: string[] }>(`groupes/${groupe}/parcours/${slug}/ouverture/`, { etapes: [cle], ouvrir })
      setOuvertes(r.ouvertes)
    } catch (e) {
      setErreur(e as Error)
    }
  }

  return (
    <Cadre titre={s?.titre}>
      <p className="fil"><Link to={`/prof/${groupe}`}>← La classe</Link></p>
      <div className="actions">
        <Link className="btn" to={`/classe/${groupe}/${slug}?vue=eleve`}>Voir comme un élève</Link>
        {s?.reprendre && <Link className="btn ghost" to={`/classe/${groupe}/${slug}/${s.parties[0]?.etapes[0]?.cle ?? ''}?projeter=1`}>Projeter en classe</Link>}
      </div>
      <MessageErreur erreur={tableau.erreur ?? sommaire.erreur ?? erreur} />
      {(tableau.chargement || sommaire.chargement) && <Chargement />}
      {s?.ouverture === 'progressive' && (
        <section className="encart">
          <h2>Ouvrir les étapes au fil du cours</h2>
          <OuvertureEtapes sommaire={s} ouvertes={ouvertes} basculer={basculer} />
        </section>
      )}
      {s && <LancerSeance groupe={groupe} s={s} />}
      <GestionSeries groupe={groupe} slug={slug} />
      <MaitriseClasse groupe={groupe} slug={slug} />
      {t && (
        <section>
          <h2>Progression des élèves</h2>
          <div className="table-wrap">
            <table className="tableau-progression">
              <thead>
                <tr>
                  <th>Élève</th>
                  <th>Avancement</th>
                  {t.etapes.map((e, i) => <th key={e.cle} className="c" title={e.titre}>{i + 1}</th>)}
                  <th>Dernière activité</th>
                </tr>
              </thead>
              <tbody>
                {t.eleves.map((el) => (
                  <tr key={el.utilisateur}>
                    <td>{el.prenom} {el.nom}</td>
                    <td><BarreAvancement validees={el.validees.length} total={t.etapes.length} /></td>
                    {t.etapes.map((e) => (
                      <td key={e.cle} className="c" aria-label={`${e.titre} : ${el.validees.includes(e.cle) ? 'validée' : 'non validée'}`}>
                        {el.validees.includes(e.cle) ? '✓' : ''}
                      </td>
                    ))}
                    <td>{el.derniere_activite ? new Date(el.derniere_activite).toLocaleDateString('fr-FR') : 'jamais'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </Cadre>
  )
}

function OuvertureEtapes({ sommaire, ouvertes, basculer }: {
  sommaire: Sommaire; ouvertes: string[] | null; basculer: (cle: string, ouvrir: boolean) => void
}) {
  return (
    <ul className="liste-simple">
      {sommaire.parties.flatMap((p) => p.etapes).map((e) => {
        const ouverte = ouvertes ? ouvertes.includes(e.cle) : e.ouverte_eleves
        return (
          <li key={e.cle} className="ligne-ouverture">
            <span>
              {e.titre} <span className={ouverte ? 'badge ok' : 'badge soon'}>{ouverte ? 'Ouverte' : 'Fermée'}</span>
            </span>
            <button type="button" className="btn ghost petit" onClick={() => basculer(e.cle, !ouverte)}>
              {ouverte ? 'Fermer' : 'Ouvrir'}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
