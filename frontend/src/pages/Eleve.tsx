import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, ErreurApi } from '../api/client'
import type { EtapeLue, Groupe, RessourceDoc, ResumeParcours, Sommaire } from '../api/types'
import { BarreAvancement, Cadre, Chargement, MessageErreur, Retour, useDonnees } from '../composants/communs'
import { Contenu } from '../lecteur/Contenu'
import { decouper, garderToutLire, lireToutLire } from '../lecteur/pages'
import { nettoyer } from '../lecteur/nettoyage'
import { Marque, Pictogramme } from '../composants/Coquille'
import { HibouHumeur } from '../composants/Hibou'
import { estEspaceEtudes, liensPour } from '../navigation'
import { useSession } from '../session'
import { numeroterEtapes } from '../utilitaires'
import { BandeauVueEleve, cibleClavier, useVue } from '../vueEleve'
import { JeNeComprendsPas } from './Direct'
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

type Fin = { etat: 'terminee' } | { etat: 'test'; test: string; titre: string } | null

/** L'écran de fin : le hibou félicite, un seul bouton pour la suite. Ou il manque un test : il le dit et y mène. */
export function FinDeLecon({ fin, suivante, accueil, auTest }: { fin: NonNullable<Fin>; suivante: string | null; accueil: string; auTest: () => void }) {
  const manque = fin.etat === 'test'
  return (
    <section className={`fin-lecon ${manque ? 'manque' : 'bravo'}`} role="status">
      <HibouHumeur humeur={manque ? 'encourage' : 'jubile'} taille="grand" />
      {manque ? (
        <>
          <h2>Encore un petit test</h2>
          <p>Pour terminer cette leçon, fais d’abord « {fin.titre} ».</p>
          <button type="button" className="btn btn-grand" onClick={auTest}>Aller au test</button>
          {suivante && <Link className="btn ghost btn-grand" to={suivante}>Passer sans terminer</Link>}
        </>
      ) : (
        <>
          <h2>Bravo, leçon terminée !</h2>
          <p>Ton prof voit ce que tu as fait.</p>
          {suivante && <Link className="btn btn-grand" to={suivante}>Leçon suivante</Link>}
          <Link className={`btn btn-grand${suivante ? ' ghost' : ''}`} to={accueil}>J’ai fini pour aujourd’hui</Link>
        </>
      )}
    </section>
  )
}

/**
 * Le lecteur de leçons. Lot 42 : un écran par idée (voir lecteur/pages.ts), « Précédent » et « Suivant » toujours au
 * même endroit, et « Tout lire » pour revoir la leçon d'un bloc. L'écran est dans l'adresse (`?p=3`) : le bouton
 * retour du téléphone revient à l'écran d'avant, et recharger la page ne fait rien perdre.
 */
export function LecteurEtape() {
  const { groupe = '', slug = '', cle = '' } = useParams()
  const { session } = useSession()
  const naviguer = useNavigate()
  const [params, setParams] = useSearchParams()
  const vue = useVue()
  const q = vue.suffixe
  const sommaire = useDonnees(() => api.get<Sommaire>(`groupes/${groupe}/parcours/${slug}/${vue.eleve ? '?vue=eleve' : ''}`), [groupe, slug, vue.eleve])
  const etape = useDonnees(() => api.get<EtapeLue>(`groupes/${groupe}/parcours/${slug}/etapes/${cle}/${vue.eleve ? '?vue=eleve' : ''}`), [groupe, slug, cle, vue.eleve])
  const [validation, setValidation] = useState(false)
  const [erreur, setErreur] = useState<Error | null>(null)
  const [toutLire, setToutLire] = useState(lireToutLire)
  // L'écran de fin est « ouvert sur » une adresse : la leçon suivante ou le bouton retour du téléphone le referme.
  const lieu = useLocation()
  const ici = lieu.pathname + lieu.search
  const [finPour, setFinPour] = useState<{ ici: string; fin: NonNullable<Fin> } | null>(null)
  const fin = finPour?.ici === ici ? finPour.fin : null
  const arrivee = useRef(0)
  const moi = session?.utilisateur
  const peutProjeter = Boolean(moi && (moi.est_admin || moi.enseigne))
  const e = etape.donnees?.cle === cle ? etape.donnees : undefined   // pas l'ancienne leçon pendant qu'on charge la suivante
  const s = sommaire.donnees
  const decoupe = useMemo(() => (e ? decouper(nettoyer(e.html)) : null), [e])
  const nb = decoupe?.pages.length ?? 0
  const entiere = toutLire || vue.projeter || nb <= 1
  // `?test=cle` (page du chapitre) : l'écran du test ; sinon `?p=` ; toujours ramené entre 1 et le nombre d'écrans.
  const testDemande = params.get('test')
  const voulue = testDemande !== null && !params.has('p')
    ? Math.max(0, decoupe?.pages.findIndex((p) => p.tests.includes(testDemande)) ?? 0)
    : (Number(params.get('p')) || 1) - 1
  const page = Math.min(Math.max(0, voulue), Math.max(0, nb - 1))
  const derniere = entiere || page === nb - 1
  const haut = useRef<HTMLParagraphElement>(null)

  useEffect(() => { window.scrollTo(0, 0); arrivee.current = Date.now() }, [cle, page, fin])

  function allerPage(n: number) {
    setFinPour(null)
    setParams((avant) => { const p = new URLSearchParams(avant); p.delete('test'); p.set('p', String(n + 1)); return p })
    haut.current?.focus({ preventScroll: true })   // les lecteurs d'écran annoncent « 3 sur 6, à toi »
  }
  function basculer() {
    garderToutLire(!toutLire)
    setToutLire(!toutLire)
  }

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

  const raccourcis = liensPour(moi && estEspaceEtudes(moi, groupe) ? 'etudes' : 'eleve', `/classe/${groupe}`)
  const erreurEtape = etape.erreur instanceof ErreurApi ? etape.erreur : null
  const chapitre = `/classe/${groupe}/${slug}${q}`
  const suivante = e?.suivante ? `/classe/${groupe}/${slug}/${e.suivante}${q}` : null

  async function terminer() {
    // « Suivant » touché deux fois de suite ne doit pas terminer la leçon : les deux boutons sont à la même place.
    if (!e || (!entiere && nb > 1 && Date.now() - arrivee.current < 500)) return
    if (vue.eleve || e.validee) { naviguer(suivante ?? chapitre); return }   // rien à enregistrer
    setValidation(true)
    setErreur(null)
    try {
      await api.post(`groupes/${groupe}/parcours/${slug}/etapes/${cle}/valider/`)
      sommaire.recharger()
      setFinPour({ ici, fin: { etat: 'terminee' } })
    } catch (err) {
      const manquante = err instanceof ErreurApi && err.statut === 409 ? (err.donnees.evaluations as { cle: string; titre: string }[] | undefined)?.[0] : undefined
      if (manquante) setFinPour({ ici, fin: { etat: 'test', test: manquante.cle, titre: manquante.titre } })
      else setErreur(err as Error)
    } finally {
      setValidation(false)
    }
  }
  function auTest() {
    const n = fin?.etat === 'test' ? decoupe?.pages.findIndex((p) => p.tests.includes(fin.test)) ?? -1 : -1
    if (n >= 0) allerPage(n); else setFinPour(null)
    if (entiere) window.setTimeout(() => document.querySelector('.lbody [data-composant="evaluation"]')?.scrollIntoView({ block: 'start' }), 60)
  }

  return (
    <div className={`app lecteur${vue.projeter ? ' presentation' : ''}`}>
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
        {e && decoupe && (
          <>
            <section className="lesson" hidden={fin !== null}>
              <div className="ecran-tete">
                {!entiere && (
                  <div className={`ecran-barre${nb > 14 ? ' continue' : ''}`} role="progressbar" aria-label="Avancement dans la leçon" aria-valuemin={1} aria-valuemax={nb} aria-valuenow={page + 1}
                    style={nb > 14 ? { ['--part' as string]: `${((page + 1) / nb) * 100}%` } : undefined}>
                    {nb <= 14 && decoupe.pages.map((_, i) => <i key={i} className={i <= page ? 'vu' : ''} />)}
                  </div>
                )}
                <div className="ecran-ligne">
                  <p className="ecran-num" ref={haut} tabIndex={-1}>{entiere ? [e.partie, e.duree_min ? `${e.duree_min} min` : ''].filter(Boolean).join(', ') : `${page + 1} sur ${nb}, ${decoupe.pages[page].type}`}</p>
                  {nb > 1 && !vue.projeter && <button type="button" className="lien-bouton" onClick={basculer}>{toutLire ? 'Écran par écran' : 'Tout lire'}</button>}
                </div>
              </div>
              <header className={`lhead${entiere || page === 0 ? '' : ' sr-only'}`}>
                <h1>{e.titre}</h1>
                {peutProjeter && (vue.projeter
                  ? <button type="button" className="btn ghost petit sortir-projection" onClick={quitterProjection}>Quitter la présentation (Échap)</button>
                  : <button type="button" className="btn ghost petit" onClick={projeter}>Mode présentation</button>)}
              </header>
              <Contenu html={decoupe.html} prefixeNotes={`note:${moi?.id}:${slug}`} contexte={{ groupe, slug }}
                cleEtape={e.cle} figures={e.figures} page={entiere ? null : page} allerPage={allerPage}
                etapes={s?.parties.flatMap((p) => p.etapes.map((x) => x.cle))} />
              {!vue.eleve && !vue.projeter && !peutProjeter && <JeNeComprendsPas groupe={groupe} slug={slug} cle={cle} />}
              <MessageErreur erreur={erreur} />
            </section>
            {fin && <FinDeLecon fin={fin} suivante={suivante} accueil={`/classe/${groupe}/tableau`} auTest={auTest} />}
            {!fin && (
              <nav className="pager" aria-label="Avancer dans la leçon">
                {!entiere && page > 0
                  ? <button type="button" className="btn ghost pager-prec" aria-label="Écran précédent" onClick={() => allerPage(page - 1)}><Pictogramme nom="precedent" taille={22} /><span>Précédent</span></button>
                  : e.precedente && entiere
                    ? <Link className="btn ghost pager-prec" aria-label="Leçon précédente" to={`/classe/${groupe}/${slug}/${e.precedente}${q}`}><Pictogramme nom="precedent" taille={22} /><span>Leçon précédente</span></Link>
                    : <span />}
                {derniere
                  ? <button type="button" className="btn pager-suiv" onClick={() => void terminer()} disabled={validation}>{e.validee || vue.eleve ? (suivante ? 'Leçon suivante' : 'Retour au chapitre') : 'J’ai terminé'}</button>
                  : <button type="button" className="btn pager-suiv" onClick={() => allerPage(page + 1)}>Suivant</button>}
              </nav>
            )}
          </>
        )}
      </main>
    </div>
  )
}
