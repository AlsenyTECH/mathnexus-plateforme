import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, ErreurApi } from '../api/client'
import type { EtapeLue, Groupe, RessourceDoc, ResumeParcours, Sommaire } from '../api/types'
import { BarreAvancement, Cadre, Chargement, MessageErreur, Retour, useDonnees } from '../composants/communs'
import { Contenu } from '../lecteur/Contenu'
import { Marque, Pictogramme } from '../composants/Coquille'
import { HibouHumeur } from '../composants/Hibou'
import { estEspaceEtudes, liensPour } from '../navigation'
import { useSession } from '../session'
import { numeroterEtapes } from '../utilitaires'
import { BandeauVueEleve, cibleClavier, useVue } from '../vueEleve'
import { allerAuRepere, repereVisible } from '../lecteur/reperes'
import { PanneauQuestion } from './Questions'
import { Catalogue } from './Catalogue'
import { LienDuJour } from './Tableaux'

const RAISONS: Record<string, string> = {
  premium: 'Offre Premium',
  pas_encore_ouverte: 'Pas encore ouverte',
}

/** « Cours » : les chapitres de la classe, par matière. Lot 40 : ce qu'il y a à faire est sur l'accueil seulement. */
export function TableauDeBordClasse() {
  const { groupe = '' } = useParams()
  const g = useDonnees(() => api.get<Groupe>(`groupes/${groupe}/`), [groupe])
  const parcours = useDonnees(() => api.get<ResumeParcours[]>(`groupes/${groupe}/parcours/`), [groupe])
  const sujets = useDonnees(() => api.get<RessourceDoc[]>(`groupes/${groupe}/ressources/?type=sujet`), [groupe])
  return (
    <Cadre>
      {g.donnees && <p className="fil">{g.donnees.nom} · {g.donnees.annee_libelle}</p>}
      {(g.chargement || parcours.chargement) && <Chargement />}
      <MessageErreur erreur={g.erreur ?? parcours.erreur} onReessayer={() => { g.recharger(); parcours.recharger() }} />
      {parcours.donnees && <Catalogue groupe={groupe} parcours={parcours.donnees} sujets={sujets.donnees ?? []}
        pied={<LienDuJour groupe={groupe} parcours={parcours.donnees} />} />}
    </Cadre>
  )
}

/** Le sommaire du chapitre, à gauche sur ordinateur. Sur téléphone, « Retour » mène à la page du chapitre, qui le montre. */
function ListeLecons({ s, groupe, actuelle, suffixe = '' }: { s: Sommaire; groupe: string; actuelle: string; suffixe?: string }) {
  const numeros = numeroterEtapes(s)
  return (
    <>
      {s.parties.map((p) => (
        <details key={p.cle} open={s.parties.length === 1 || p.etapes.some((e) => e.cle === actuelle)}>
          <summary className="nav-part">{p.titre}</summary>
          <ol className="nav-list">
            {p.etapes.map((e) => {
              const contenu = (
                <>
                  <span className="nav-n">{e.validee ? '✓' : e.accessible ? numeros[e.cle] : '·'}</span>
                  <span>{e.titre}{!e.accessible && e.raison && <em className="etape-raison"> · {RAISONS[e.raison]}</em>}</span>
                </>
              )
              return (
                <li key={e.cle}>
                  {e.accessible
                    ? <Link to={`/classe/${groupe}/${s.slug}/${e.cle}${suffixe}`} className={e.validee ? 'done' : ''} aria-current={e.cle === actuelle ? 'page' : undefined}>{contenu}</Link>
                    : <span className="nav-verrou verrou" aria-disabled="true">{contenu}</span>}
                </li>
              )
            })}
          </ol>
        </details>
      ))}
    </>
  )
}

type Fin = { etat: 'partie' | 'chapitre'; titre: string } | { etat: 'test'; test: string; titre: string }

/** Ce qui suit une leçon : la leçon d'après dans la même partie, une autre partie, ou plus rien. Fonction pure, testée. */
export function apresLaLecon(s: Pick<Sommaire, 'parties' | 'titre'> | undefined, cle: string, suivante: string | null): 'lecon' | { etat: 'partie' | 'chapitre'; titre: string } {
  if (!suivante) return { etat: 'chapitre', titre: s?.titre ?? '' }
  const partie = s?.parties.find((p) => p.etapes.some((e) => e.cle === cle))
  if (!partie || partie.etapes.some((e) => e.cle === suivante)) return 'lecon'
  return { etat: 'partie', titre: partie.titre }
}

/**
 * L'écran de fin. D'une leçon à l'autre, on enchaîne sans s'arrêter (demande d'Alseny) ; le hibou ne félicite qu'à la
 * fin d'une partie ou du chapitre. Ou il manque un test : il le dit et y mène.
 */
export function FinDeLecon({ fin, suivante, accueil, auTest }: { fin: Fin; suivante: string | null; accueil: string; auTest: () => void }) {
  if (fin.etat === 'test') {
    return (
      <section className="fin-lecon manque" role="status">
        <HibouHumeur humeur="encourage" taille="grand" />
        <h2>Encore un petit test</h2>
        <p>Pour terminer cette leçon, fais d’abord « {fin.titre} ».</p>
        <button type="button" className="btn btn-grand" onClick={auTest}>Aller au test</button>
        {suivante && <Link className="btn ghost btn-grand" to={suivante}>Passer sans terminer</Link>}
      </section>
    )
  }
  return (
    <section className="fin-lecon bravo" role="status">
      <HibouHumeur humeur="jubile" taille="grand" />
      <h2>Bravo, {fin.etat === 'partie' ? 'partie terminée' : 'chapitre terminé'} !</h2>
      {fin.titre && <p>« {fin.titre} », c’est fait. Ton prof le voit.</p>}
      {suivante && <Link className="btn btn-grand" to={suivante}>Partie suivante</Link>}
      <Link className={`btn btn-grand${suivante ? ' ghost' : ''}`} to={accueil}>J’ai fini pour aujourd’hui</Link>
    </section>
  )
}

/** Le trait sous l'en-tête : où j'en suis dans la leçon. Décoratif ; écrit directement dans le style, sans nouveau rendu. */
function BarreLecture() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const mesurer = () => {
      const reste = document.documentElement.scrollHeight - window.innerHeight
      ref.current?.style.setProperty('--lu', String(reste > 0 ? Math.min(1, window.scrollY / reste) : 1))
    }
    mesurer()
    window.addEventListener('scroll', mesurer, { passive: true })
    window.addEventListener('resize', mesurer)
    return () => { window.removeEventListener('scroll', mesurer); window.removeEventListener('resize', mesurer) }
  }, [])
  return <div className="barre-lecture" ref={ref} aria-hidden="true" />
}

const versLeTest = (cle: string) => document.querySelector(`.lbody [data-composant="evaluation"][data-cle="${CSS.escape(cle)}"]`)?.scrollIntoView({ block: 'start' })

/**
 * Le lecteur de leçons. Lot 43 : la leçon défile d'un bout à l'autre, et un seul bouton, à la fin, l'enregistre et ouvre
 * la suivante (le lot 42 montrait un écran par idée : trop de touches sur « Suivant », dit Alseny).
 * `?test=clé` (page du chapitre) descend directement au test.
 */
export function LecteurEtape() {
  const { groupe = '', slug = '', cle = '' } = useParams()
  const { session } = useSession()
  const naviguer = useNavigate()
  const [params] = useSearchParams()
  const vue = useVue()
  const q = vue.suffixe
  const sommaire = useDonnees(() => api.get<Sommaire>(`groupes/${groupe}/parcours/${slug}/${vue.eleve ? '?vue=eleve' : ''}`), [groupe, slug, vue.eleve])
  const etape = useDonnees(() => api.get<EtapeLue>(`groupes/${groupe}/parcours/${slug}/etapes/${cle}/${vue.eleve ? '?vue=eleve' : ''}`), [groupe, slug, cle, vue.eleve])
  const [validation, setValidation] = useState(false)
  const [erreur, setErreur] = useState<Error | null>(null)
  // L'écran de fin est « ouvert pour » une leçon : passer à la suivante le referme sans rien faire de plus.
  const [finPour, setFinPour] = useState<{ cle: string; fin: Fin } | null>(null)
  const fin = finPour?.cle === cle ? finPour.fin : null
  const arrivee = useRef(0)
  const moi = session?.utilisateur
  const peutProjeter = Boolean(moi && (moi.est_admin || moi.enseigne))
  // Lot 50 : le panneau est « ouvert pour » une leçon et un endroit (le repère) ; changer de leçon le referme.
  const [questionPour, setQuestionPour] = useState<{ cle: string; repere: number } | null>(null)
  const e = etape.donnees?.cle === cle ? etape.donnees : undefined   // pas l'ancienne leçon pendant qu'on charge la suivante
  const s = sommaire.donnees

  useEffect(() => { window.scrollTo(0, 0); arrivee.current = Date.now() }, [cle, fin])
  const test = params.get('test')
  const pret = e !== undefined
  useEffect(() => {
    if (!test || !pret) return
    const id = window.setTimeout(() => versLeTest(test), 300)   // le temps que les formules et les figures prennent leur place
    return () => window.clearTimeout(id)
  }, [test, pret])

  const repere = Number(params.get('repere'))
  useEffect(() => {
    if (!repere || !pret) return
    const id = window.setTimeout(() => allerAuRepere(repere), 300)
    return () => window.clearTimeout(id)
  }, [repere, pret])

  // Mode présentation (lot 11) : plein écran, grande police, flèches pour changer de leçon, Échap pour sortir.
  useEffect(() => {
    if (!vue.projeter) return
    function touche(ev: KeyboardEvent) {
      if (!e || (ev.target as HTMLElement | null)?.closest('input, textarea, select')) return
      const cible = cibleClavier(ev.key, e)
      if (!cible) return
      ev.preventDefault()
      if (cible === 'quitter') quitterProjection()
      else naviguer(`/classe/${groupe}/${slug}/${cible}${q}`)
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  })

  function projeter() {
    document.documentElement.requestFullscreen?.().catch(() => {})
    naviguer(`/classe/${groupe}/${slug}/${cle}${q ? `${q}&projeter=1` : '?projeter=1'}`)
  }
  function quitterProjection() {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
    naviguer(`/classe/${groupe}/${slug}/${cle}${vue.eleve ? '?vue=eleve' : ''}`)
  }

  // Un prof qui relit ne pose pas de question ; dans « Mes études », il est élève. Le serveur applique la même règle.
  const peutDemander = Boolean(moi && !vue.eleve && !vue.projeter && (!peutProjeter || estEspaceEtudes(moi, groupe)))
  const demander = (n: number) => setQuestionPour({ cle, repere: n })
  const raccourcis = liensPour(moi && estEspaceEtudes(moi, groupe) ? 'etudes' : 'eleve', `/classe/${groupe}`)
  const erreurEtape = etape.erreur instanceof ErreurApi ? etape.erreur : null
  const chapitre = `/classe/${groupe}/${slug}${q}`
  const suivante = e?.suivante ? `/classe/${groupe}/${slug}/${e.suivante}${q}` : null

  async function terminer() {
    // Une double touche ne doit pas terminer aussi la leçon qui vient de s'ouvrir.
    if (!e || Date.now() - arrivee.current < 500) return
    if (vue.eleve || e.validee) { naviguer(suivante ?? chapitre); return }   // rien à enregistrer
    setValidation(true)
    setErreur(null)
    try {
      await api.post(`groupes/${groupe}/parcours/${slug}/etapes/${cle}/valider/`)
      sommaire.recharger()
      const apres = apresLaLecon(s, cle, e.suivante)
      if (apres === 'lecon' && suivante) naviguer(suivante)
      else if (apres !== 'lecon') setFinPour({ cle, fin: apres })
    } catch (err) {
      const manquante = err instanceof ErreurApi && err.statut === 409 ? (err.donnees.evaluations as { cle: string; titre: string }[] | undefined)?.[0] : undefined
      if (manquante) setFinPour({ cle, fin: { etat: 'test', test: manquante.cle, titre: manquante.titre } })
      else setErreur(err as Error)
    } finally {
      setValidation(false)
    }
  }
  function auTest() {
    const demande = fin?.etat === 'test' ? fin.test : ''
    setFinPour(null)
    window.setTimeout(() => versLeTest(demande), 60)
  }

  return (
    <div className={`app lecteur${vue.projeter ? ' presentation' : ''}${peutDemander ? ' avec-question' : ''}${questionPour?.cle === cle && e && !fin && peutDemander ? ' panneau-ouvert' : ''}`}>
      {vue.eleve && <BandeauVueEleve retour={`/prof/${groupe}/${slug}`} />}
      <header className="lecteur-haut">
        <Retour compact vers={chapitre} libelle="Retour au chapitre" />
        <p className="lecteur-titre">{e?.titre ?? s?.titre ?? ''}</p>
        <Marque />
        {/* Les mêmes liens que le menu de l'application, sur ordinateur (pas en « vue élève » du prof : il sort par le bandeau). */}
        {!vue.eleve && (
          <nav className="lecteur-liens" aria-label="Aller ailleurs">
            {raccourcis.map((l) => <Link key={l.vers} to={l.vers} aria-current={l.icone === 'cours' ? 'true' : undefined}>{l.libelle}</Link>)}
          </nav>
        )}
        {e && !fin && <BarreLecture key={cle} />}
      </header>
      <nav className="side" id="side" aria-label="Sommaire du chapitre">
        <Retour vers={chapitre} libelle={s?.titre ?? 'Retour au chapitre'} />
        {s && <BarreAvancement {...s.avancement} />}
        {s && <ListeLecons s={s} groupe={groupe} actuelle={cle} suffixe={q} />}
      </nav>
      <main className="main">
        {etape.chargement && !e && <Chargement />}
        {erreurEtape && (
          <section className="lesson">
            <div className="encart">
              <p>{erreurEtape.message}</p>
              <Link className="btn ghost" to={chapitre}>Retour au chapitre</Link>
            </div>
          </section>
        )}
        {e && (
          <>
            <section className="lesson" hidden={fin !== null}>
              <header className="lhead">
                <p className="lecon-infos">{[e.partie, e.duree_min ? `${e.duree_min} min` : ''].filter(Boolean).join(', ')}</p>
                <h1>{e.titre}</h1>
                {peutProjeter && (vue.projeter
                  ? <button type="button" className="btn ghost petit sortir-projection" onClick={quitterProjection}>Quitter la présentation (Échap)</button>
                  : <button type="button" className="btn ghost petit" onClick={projeter}>Mode présentation</button>)}
              </header>
              <Contenu html={e.html} prefixeNotes={`note:${moi?.id}:${slug}`} contexte={{ groupe, slug, vueEleve: vue.eleve }}
                cleEtape={e.cle} figures={e.figures}
                surQuestion={peutDemander ? demander : undefined}
                etapes={s?.parties.flatMap((p) => p.etapes.map((x) => x.cle))} />
              <MessageErreur erreur={erreur} />
            </section>
            {fin && <FinDeLecon fin={fin} suivante={suivante} accueil={`/classe/${groupe}/tableau`} auTest={auTest} />}
            {!fin && (
              <nav className="pager" aria-label="Avancer dans le chapitre">
                <button type="button" className="btn pager-suiv" onClick={() => void terminer()} disabled={validation}>
                  {suivante ? (e.validee || vue.eleve ? 'Leçon suivante' : 'J’ai terminé, leçon suivante') : e.validee || vue.eleve ? 'Retour au chapitre' : 'J’ai terminé le chapitre'}
                </button>
                {e.precedente && <Link className="pager-prec" to={`/classe/${groupe}/${slug}/${e.precedente}${q}`}>Leçon précédente</Link>}
              </nav>
            )}
          </>
        )}
      </main>
      {e && !fin && peutDemander && (questionPour?.cle === cle
        ? <PanneauQuestion groupe={groupe} slug={slug} cle={cle} titre={e.titre} repere={questionPour.repere} fermer={() => setQuestionPour(null)} />
        : <button type="button" className="bouton-question" onClick={() => demander(repereVisible())}><Pictogramme nom="question" /> Une question ?</button>)}
    </div>
  )
}
