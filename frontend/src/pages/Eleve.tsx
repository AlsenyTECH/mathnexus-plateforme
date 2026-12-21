import { SeanceDuJour } from './Maitrise'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, ErreurApi } from '../api/client'
import type { EtapeLue, EtapeSommaire, Groupe, RessourceDoc, ResumeParcours, Sommaire } from '../api/types'
import { BarreAvancement, Cadre, Chargement, MessageErreur, Retour, useDonnees } from '../composants/communs'
import { Contenu } from '../lecteur/Contenu'
import { Pictogramme } from '../composants/Coquille'
import { estEspaceEtudes, liensPour } from '../navigation'
import { useSession } from '../session'
import { numeroterEtapes } from '../utilitaires'
import { BandeauVueEleve, cibleClavier, useVue } from '../vueEleve'
import { JeNeComprendsPas } from './Direct'
import { Catalogue } from './Catalogue'

const RAISONS: Record<string, string> = {
  premium: 'Offre Premium',
  pas_encore_ouverte: 'Pas encore ouverte',
}

/** Lot 14 : un rappel compact en tête de « Mes cours » ; le détail est dans le tableau de bord. */
export function TableauDeBordClasse() {
  const { groupe = '' } = useParams()
  const g = useDonnees(() => api.get<Groupe>(`groupes/${groupe}/`), [groupe])
  const parcours = useDonnees(() => api.get<ResumeParcours[]>(`groupes/${groupe}/parcours/`), [groupe])
  const sujets = useDonnees(() => api.get<RessourceDoc[]>(`groupes/${groupe}/ressources/?type=sujet`), [groupe])
  return (
    <Cadre>
      {g.donnees && <p className="fil">{g.donnees.nom} · {g.donnees.annee_libelle}</p>}
      <SeanceDuJour groupe={groupe} />
      {(g.chargement || parcours.chargement) && <Chargement />}
      <MessageErreur erreur={g.erreur ?? parcours.erreur} onReessayer={() => { g.recharger(); parcours.recharger() }} />
      {parcours.donnees && <Catalogue groupe={groupe} parcours={parcours.donnees} sujets={sujets.donnees ?? []} />}
    </Cadre>
  )
}

function LigneEtape({ e, numero, href, actuelle }: { e: EtapeSommaire; numero: number; href: string; actuelle?: boolean }) {
  const classes = [e.validee ? 'done' : '', e.accessible ? '' : 'verrou'].join(' ')
  const contenu = (
    <>
      <span className="nav-n">{e.validee ? '✓' : e.accessible ? numero : '·'}</span>
      <span>
        {e.titre}
        {!e.accessible && e.raison && <em className="etape-raison"> · {RAISONS[e.raison]}</em>}
      </span>
    </>
  )
  return (
    <li>
      {e.accessible ? (
        <Link to={href} className={classes} aria-current={actuelle ? 'page' : undefined}>
          {contenu}
        </Link>
      ) : (
        <span className={`nav-verrou ${classes}`} aria-disabled="true">
          {contenu}
        </span>
      )}
    </li>
  )
}

function ListeEtapes({ s, groupe, actuelle, suffixe = '' }: { s: Sommaire; groupe: string; actuelle?: string; suffixe?: string }) {
  const numeros = numeroterEtapes(s)
  return (
    <>
      {s.parties.map((p) => (
        <div key={p.cle}>
          <p className="nav-part">{p.titre}</p>
          <ol className="nav-list">
            {p.etapes.map((e) => (
              <LigneEtape key={e.cle} e={e} numero={numeros[e.cle]} actuelle={e.cle === actuelle}
                href={`/classe/${groupe}/${s.slug}/${e.cle}${suffixe}`} />
            ))}
          </ol>
        </div>
      ))}
    </>
  )
}

export function LecteurEtape() {
  const { groupe = '', slug = '', cle = '' } = useParams()
  const { session } = useSession()
  const naviguer = useNavigate()
  // Le menu mobile se referme tout seul quand on change d'étape : il est « ouvert pour » une étape.
  const [menuPour, setMenuPour] = useState<string | null>(null)
  const menuOuvert = menuPour === cle
  const setMenuOuvert = (ouvert: boolean) => setMenuPour(ouvert ? cle : null)
  const vue = useVue()
  const q = vue.suffixe
  const sommaire = useDonnees(() => api.get<Sommaire>(`groupes/${groupe}/parcours/${slug}/${vue.eleve ? '?vue=eleve' : ''}`), [groupe, slug, vue.eleve])
  const etape = useDonnees(() => api.get<EtapeLue>(`groupes/${groupe}/parcours/${slug}/etapes/${cle}/${vue.eleve ? '?vue=eleve' : ''}`), [groupe, slug, cle, vue.eleve])
  const [validation, setValidation] = useState(false)
  const u = session?.utilisateur
  const peutProjeter = Boolean(u && (u.est_admin || u.enseigne))

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [cle])

  // Mode présentation (lot 11) : plein écran, grande police, flèches pour changer d'étape, Échap pour sortir.
  useEffect(() => {
    if (!vue.projeter) return
    const e = etape.donnees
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

  const e = etape.donnees
  const s = sommaire.donnees
  const moi = session?.utilisateur
  const raccourcis = liensPour(moi && estEspaceEtudes(moi, groupe) ? 'etudes' : 'eleve', `/classe/${groupe}`)
  const erreurEtape = etape.erreur instanceof ErreurApi ? etape.erreur : null

  async function compris() {
    if (!e) return
    if (vue.eleve) { // vue élève du prof : rien n'est enregistré, on passe à la suite
      naviguer(e.suivante ? `/classe/${groupe}/${slug}/${e.suivante}${q}` : `/classe/${groupe}/${slug}${q}`)
      return
    }
    setValidation(true)
    try {
      await api.post(`groupes/${groupe}/parcours/${slug}/etapes/${cle}/valider/`)
      sommaire.recharger()
      naviguer(e.suivante ? `/classe/${groupe}/${slug}/${e.suivante}` : `/classe/${groupe}/${slug}`)
    } finally {
      setValidation(false)
    }
  }

  return (
    <div className={`app${vue.projeter ? ' presentation' : ''}`}>
      {vue.eleve && <BandeauVueEleve retour={`/prof/${groupe}/${slug}`} />}
      <div className="topbar">
        <Retour compact vers={`/classe/${groupe}/${slug}${q}`} libelle="Retour au chapitre" />
        <button type="button" className="btn ghost" aria-controls="side" aria-expanded={menuOuvert}
          onClick={() => setMenuOuvert(!menuOuvert)}>
          Sommaire
        </button>
        <div className="tb-mid">
          <img src="/logo.svg" alt="" />
          <p className="brand">{s?.titre}</p>
        </div>
        <p className="mini">{s ? `${s.avancement.validees} / ${s.avancement.total}` : ''}</p>
      </div>
      {menuOuvert && <div className="scrim" onClick={() => setMenuOuvert(false)} />}
      <nav className={`side${menuOuvert ? ' open' : ''}`} id="side" aria-label="Sommaire du parcours">
        {/* Lot 35 : le retour est un vrai bouton, en haut du sommaire, et il ramène au chapitre (pas à toute la classe). */}
        <Retour vers={`/classe/${groupe}/${slug}${q}`} libelle="Retour au chapitre" />
        {/* Lot 35 : dans le lecteur, le menu de l'application n'est pas là. Ces trois raccourcis (les mêmes liens que le
            menu : accueil, cours, carnet) permettent d'aller ailleurs sans passer par le chapitre. Pas en « vue élève »
            du prof : il sort par le bandeau du haut. */}
        {!vue.eleve && (
          <nav className="side-raccourcis" aria-label="Aller ailleurs">
            {raccourcis.map((l) => (
              <Link key={l.vers} to={l.vers}><Pictogramme nom={l.icone} taille={18} /><span>{l.libelle.replace(" d'erreurs", '')}</span></Link>
            ))}
          </nav>
        )}
        <div className="brand-row">
          <img src="/logo.svg" alt="Logo Mathnexus" />
          <div>
            <p className="brand">{s?.titre ?? '…'}</p>
            <p className="brand-sub">
              <Link to={`/classe/${groupe}`}>Ma classe</Link>{s?.matiere ? ` › ${s.matiere}` : ''}
            </p>
          </div>
        </div>
        {s && <BarreAvancement {...s.avancement} />}
        {s && <ListeEtapes s={s} groupe={groupe} actuelle={cle} suffixe={q} />}
      </nav>
      <main className="main">
        {etape.chargement && <Chargement />}
        {erreurEtape && (
          <section className="lesson">
            <div className="encart">
              <p>{erreurEtape.message}</p>
              <Link className="btn ghost" to={`/classe/${groupe}/${slug}${q}`}>Retour au sommaire</Link>
            </div>
          </section>
        )}
        {e && !etape.chargement && (
          <section className="lesson">
            <header className="lhead">
              <p className="eyebrow">
                {e.partie}
                {e.duree_min && <span className="meta">{e.duree_min} min</span>}
              </p>
              <h2>{e.titre}</h2>
              {peutProjeter && (vue.projeter
                ? <button type="button" className="btn ghost petit sortir-projection" onClick={quitterProjection}>Quitter la présentation (Échap)</button>
                : <button type="button" className="btn ghost petit" onClick={projeter}>Mode présentation</button>)}
            </header>
            <Contenu html={e.html} prefixeNotes={`note:${session?.utilisateur.id}:${slug}`} contexte={{ groupe, slug }}
              cleEtape={e.cle} figures={e.figures}
              etapes={s?.parties.flatMap((p) => p.etapes.map((x) => x.cle))} />
            {!vue.eleve && !vue.projeter && !peutProjeter && <JeNeComprendsPas groupe={groupe} slug={slug} cle={cle} />}
          </section>
        )}
        {e && !etape.chargement && (
          <div className="pager">
            {e.precedente ? (
              <Link className="btn ghost" to={`/classe/${groupe}/${slug}/${e.precedente}${q}`}>← Étape précédente</Link>
            ) : <span />}
            <div className="right">
              {e.validee && <p className="done-note">Étape validée</p>}
              <button type="button" className="btn" onClick={() => void compris()} disabled={validation}>
                {e.suivante ? "J'ai compris, étape suivante →" : "J'ai compris, fin du parcours"}
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
