import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import type { EtapeLue, EtatDirect, QuestionEclairVue, Sommaire } from '../api/types'
import { Cadre, Chargement, MessageErreur, useDonnees } from '../composants/communs'
import { Contenu } from '../lecteur/Contenu'
import { TexteMath } from '../lecteur/TexteMath'
import { useSession } from '../session'

/**
 * Lot 15 : interroge le serveur toutes les `ms` millisecondes tant que `actif` (et que l'onglet est visible).
 * On choisit l'interrogation plutôt qu'une connexion permanente (WebSocket) : rien à changer côté serveur ni proxy,
 * et un téléphone en 3G qui perd le réseau reprend tout seul au tour suivant.
 */
export function useSondage<T>(charger: () => Promise<T>, ms: number, actif: boolean) {
  const [donnees, setDonnees] = useState<T | undefined>()
  const [erreur, setErreur] = useState<Error | null>(null)
  const ref = useRef(charger)
  ref.current = charger
  const tour = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    try {
      setDonnees(await ref.current())
      setErreur(null)
    } catch (e) {
      setErreur(e as Error)
    }
  }, [])
  useEffect(() => {
    if (!actif) return
    void tour()
    const id = window.setInterval(() => void tour(), ms)
    return () => window.clearInterval(id)
  }, [actif, ms, tour])
  return { donnees, erreur, rafraichir: tour }
}

const LETTRES = 'ABCDEF'

export function Histogramme({ choix, valeurs, bonne }: { choix: string[]; valeurs: number[]; bonne?: number | null }) {
  const max = Math.max(1, ...valeurs)
  const resume = choix.map((_, i) => `${LETTRES[i]} : ${valeurs[i] ?? 0} réponse${(valeurs[i] ?? 0) > 1 ? 's' : ''}${bonne === i ? ' (bonne réponse)' : ''}`).join(', ')
  return (
    <div className="histogramme" role="img" aria-label={resume}>
      {choix.map((c, i) => (
        <div key={i} className={`histo-ligne${bonne === i ? ' bonne' : ''}`} aria-hidden="true">
          <span className="histo-lettre">{LETTRES[i]}</span>
          <span className="histo-texte">{c}</span>
          <span className="histo-piste"><span className="histo-barre" style={{ width: `${(100 * (valeurs[i] ?? 0)) / max}%` }} /></span>
          <span className="histo-nb">{valeurs[i] ?? 0}</span>
        </div>
      ))}
    </div>
  )
}

/** La question éclair vue par l'élève : choisir, envoyer, attendre la correction. */
export function QuestionEleve({ q, repondre }: { q: QuestionEclairVue; repondre: (choix: number) => void }) {
  const [choix, setChoix] = useState<number | null>(null)
  const envoyee = q.ma_reponse !== null && q.ma_reponse !== undefined
  return (
    <section className="carte question-eclair" aria-labelledby={`q-${q.id}`}>
      <span className="etiquette-section">Question éclair</span>
      <h2 id={`q-${q.id}`}><TexteMath texte={q.enonce} /></h2>
      {q.correction_montree ? (
        <>
          <p className="succes">La bonne réponse : {LETTRES[q.bonne ?? 0]}. <TexteMath texte={q.choix[q.bonne ?? 0] ?? ''} />{envoyee ? (q.ma_reponse === q.bonne ? ' — bravo !' : ` — tu avais répondu ${LETTRES[q.ma_reponse ?? 0]}.`) : ''}</p>
          {q.histogramme && <Histogramme choix={q.choix} valeurs={q.histogramme} bonne={q.bonne} />}
        </>
      ) : envoyee ? (
        <p className="discret">Réponse envoyée : {LETTRES[q.ma_reponse ?? 0]}. Attends que le prof montre la correction.</p>
      ) : q.ouverte ? (
        <fieldset className="choix-eclair">
          <legend className="sr-only">Choisis une réponse</legend>
          {q.choix.map((c, i) => (
            <label key={i} className={`choix-ligne${choix === i ? ' choisi' : ''}`}>
              <input type="radio" name={`q-${q.id}`} checked={choix === i} onChange={() => setChoix(i)} />
              <span className="histo-lettre">{LETTRES[i]}</span> <TexteMath texte={c} />
            </label>
          ))}
          <button type="button" className="btn" disabled={choix === null} onClick={() => choix !== null && repondre(choix)}>Envoyer ma réponse</button>
        </fieldset>
      ) : <p className="discret">La question est close.</p>}
    </section>
  )
}

/** « Je ne comprends pas » sur une étape (élève) : un mot facultatif, envoyé au prof de la classe. */
export function JeNeComprendsPas({ groupe, slug, cle }: { groupe: string; slug: string; cle: string }) {
  const [ouvert, setOuvert] = useState(false)
  const [etat, setEtat] = useState<'' | 'envoi' | 'envoye'>('')
  const [erreur, setErreur] = useState<Error | null>(null)
  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setEtat('envoi')
    setErreur(null)
    try {
      await api.post(`groupes/${groupe}/parcours/${slug}/etapes/${cle}/je-ne-comprends-pas/`, { texte: new FormData(e.currentTarget).get('texte') ?? '' })
      setEtat('envoye')
      setOuvert(false)
    } catch (err) {
      setErreur(err as Error)
      setEtat('')
    }
  }
  if (etat === 'envoye') return <p className="succes" role="status">C’est envoyé. Tu retrouveras ta question et sa réponse dans « Mes questions », sur ton accueil.</p>
  return (
    <div className="jncp">
      {!ouvert ? <button type="button" className="btn ghost petit" onClick={() => setOuvert(true)}>Je suis bloqué, demander au prof</button> : (
        <form onSubmit={envoyer} className="jncp-form">
          <label className="champ">Qu’est-ce qui bloque ? (facultatif)
            <textarea name="texte" maxLength={500} rows={2} placeholder="Par exemple : le passage de la ligne 3 à la ligne 4" />
          </label>
          <div className="actions">
            <button className="btn petit" type="submit" disabled={etat === 'envoi'}>Envoyer au prof</button>
            <button className="btn ghost petit" type="button" onClick={() => setOuvert(false)}>Annuler</button>
          </div>
        </form>
      )}
      <MessageErreur erreur={erreur} />
    </div>
  )
}

/** Bandeau « En direct » sur les pages de la classe de l'élève (interrogation lente : toutes les 15 s). */
export function BandeauDirect({ groupe }: { groupe: string }) {
  const { donnees } = useSondage(() => api.get<EtatDirect>(`groupes/${groupe}/direct/`), 15000, Boolean(groupe))
  if (!donnees?.active) return null
  return (
    <Link className="bandeau-direct" to={`/classe/${groupe}/direct`}>
      <span className="pastille-direct" aria-hidden="true" /> <strong>En direct</strong> : ton prof a lancé une séance — rejoindre →
    </Link>
  )
}

/** La séance vue par l'élève : l'étape du prof (s'il fait suivre), la question éclair, « Je ne comprends pas ». */
export function PageSeanceEleve() {
  const { groupe = '' } = useParams()
  const { session } = useSession()
  const [libre, setLibre] = useState<string | null>(null)
  const direct = useSondage(() => api.get<EtatDirect>(`groupes/${groupe}/direct/?etape=${libre ?? ''}`), 2500, true)
  const d = direct.donnees
  const cle = d?.active ? (d.mode === 'libre' && libre ? libre : d.cle_etape ?? '') : ''
  const etape = useDonnees(() => (d?.active && cle ? api.get<EtapeLue>(`groupes/${groupe}/parcours/${d.parcours}/etapes/${cle}/`) : Promise.resolve(undefined)), [groupe, d?.parcours, cle])
  useEffect(() => { if (d?.mode === 'suivre') setLibre(null) }, [d?.mode])
  async function repondre(choix: number) {
    if (d?.question) await api.post(`direct/questions/${d.question.id}/reponse/`, { choix })
    void direct.rafraichir()
  }
  return (
    <Cadre>
      <MessageErreur erreur={direct.erreur} />
      {!d && <Chargement />}
      {d && !d.active && (
        <div className="vide"><h2>Pas de séance en cours</h2><p>La séance est terminée ou n’a pas commencé.</p><Link className="btn ghost" to={`/classe/${groupe}`}>Retour à mes cours</Link></div>
      )}
      {d?.active && (
        <div className="seance-eleve">
          <div className="seance-tete">
            <span className="pastille-direct" aria-hidden="true" /> <strong>En direct</strong>
            <span className="discret">{d.mode === 'suivre' ? 'Tu suis la page du prof' : 'Tu es libre de naviguer'} · {d.parcours_titre}</span>
            <Link className="btn ghost petit" to={`/classe/${groupe}`}>Quitter</Link>
          </div>
          {d.question && (d.question.ouverte || d.question.correction_montree) && <QuestionEleve q={d.question} repondre={(c) => void repondre(c)} />}
          {etape.donnees && (
            <section className="lesson carte">
              <header className="lhead"><p className="eyebrow">{etape.donnees.partie}</p><h2>{etape.donnees.titre}</h2></header>
              <Contenu html={etape.donnees.html} prefixeNotes={`note:${session?.utilisateur.id}:${d.parcours}`} contexte={{ groupe, slug: d.parcours ?? '' }} />
              {d.mode === 'libre' && (
                <div className="pager">
                  {etape.donnees.precedente ? <button type="button" className="btn ghost" onClick={() => setLibre(etape.donnees!.precedente)}>← Précédente</button> : <span />}
                  {etape.donnees.suivante && <button type="button" className="btn ghost" onClick={() => setLibre(etape.donnees!.suivante)}>Suivante →</button>}
                </div>
              )}
            </section>
          )}
          {cle && d.parcours && <JeNeComprendsPas groupe={groupe} slug={d.parcours} cle={cle} />}
        </div>
      )}
    </Cadre>
  )
}

/** La séance menée par le prof : étape projetée, écrans des élèves, questions éclair, présences. */
export function PageSeanceProf() {
  const { groupe = '' } = useParams()
  const naviguer = useNavigate()
  const direct = useSondage(() => api.get<EtatDirect>(`groupes/${groupe}/direct/`), 2500, true)
  const d = direct.donnees
  const sommaire = useDonnees(() => (d?.parcours ? api.get<Sommaire>(`groupes/${groupe}/parcours/${d.parcours}/`) : Promise.resolve(undefined)), [groupe, d?.parcours])
  const etape = useDonnees(() => (d?.active && d.cle_etape ? api.get<EtapeLue>(`groupes/${groupe}/parcours/${d.parcours}/etapes/${d.cle_etape}/`) : Promise.resolve(undefined)), [groupe, d?.parcours, d?.cle_etape])
  const [erreur, setErreur] = useState<Error | null>(null)
  const [nouvelle, setNouvelle] = useState(false)

  async function agir(action: () => Promise<unknown>) {
    setErreur(null)
    try { await action(); void direct.rafraichir() } catch (e) { setErreur(e as Error) }
  }
  async function lancer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const choix = String(f.get('choix') ?? '').split('\n').map((x) => x.trim()).filter(Boolean)
    const bonne = f.get('bonne') ? Number(f.get('bonne')) - 1 : null
    await agir(() => api.post(`groupes/${groupe}/direct/questions/`, { enonce: f.get('enonce'), choix, bonne }))
    setNouvelle(false)
  }
  const e = etape.donnees
  const minutes = d?.debut ? Math.max(0, Math.round((Date.now() - new Date(d.debut).getTime()) / 60000)) : 0
  return (
    <Cadre>
      <MessageErreur erreur={erreur ?? direct.erreur} />
      {!d && <Chargement />}
      {d && !d.active && (
        <div className="vide"><h2>Pas de séance en cours</h2><p>Lance une séance depuis la page d’un parcours.</p><Link className="btn ghost" to={`/prof/${groupe}`}>Retour à la classe</Link></div>
      )}
      {d?.active && (
        <div className="seance-prof">
          <div className="seance-tete">
            <span className="pastille-direct" aria-hidden="true" /> <strong>En direct · {minutes} min</strong>
            <span className="discret">{d.parcours_titre} · {e?.titre}</span>
            <span><strong>{d.presents}</strong> élève{(d.presents ?? 0) > 1 ? 's' : ''} connecté{(d.presents ?? 0) > 1 ? 's' : ''} sur {d.eleves_total}</span>
            <button type="button" className="btn danger petit" onClick={() => void agir(async () => { await api.patch(`groupes/${groupe}/direct/`, { terminer: true }); naviguer(`/prof/${groupe}`) })}>Terminer la séance</button>
          </div>
          <div className="actions">
            {e?.precedente && <button type="button" className="btn ghost" onClick={() => void agir(() => api.patch(`groupes/${groupe}/direct/`, { cle_etape: e.precedente }))}>← Étape précédente</button>}
            {e?.suivante && <button type="button" className="btn ghost" onClick={() => void agir(() => api.patch(`groupes/${groupe}/direct/`, { cle_etape: e.suivante }))}>Étape suivante →</button>}
            <span className="discret">Écrans des élèves :</span>
            <div className="segments" role="group" aria-label="Écrans des élèves">
              <button type="button" aria-pressed={d.mode === 'suivre'} onClick={() => void agir(() => api.patch(`groupes/${groupe}/direct/`, { mode: 'suivre' }))}>Suivent le prof</button>
              <button type="button" aria-pressed={d.mode === 'libre'} onClick={() => void agir(() => api.patch(`groupes/${groupe}/direct/`, { mode: 'libre' }))}>Libres</button>
            </div>
            {sommaire.donnees && (
              <label className="champ-ligne">Aller à
                <select value={d.cle_etape} onChange={(ev) => void agir(() => api.patch(`groupes/${groupe}/direct/`, { cle_etape: ev.target.value }))}>
                  {sommaire.donnees.parties.flatMap((p) => p.etapes).map((x) => <option key={x.cle} value={x.cle}>{x.titre}</option>)}
                </select>
              </label>
            )}
          </div>
          <div className="chapitre-grille">
            <section className="lesson carte">
              <p className="etiquette-section">Cours · ce que voient les élèves</p>
              {e && <><h2>{e.titre}</h2><Contenu html={e.html} prefixeNotes="direct" contexte={{ groupe, slug: d.parcours ?? '' }} /></>}
            </section>
            <aside className="chapitre-cote">
              <section className="carte">
                <h2>Question éclair</h2>
                {d.question && (
                  <>
                    <p><strong><TexteMath texte={d.question.enonce} /></strong></p>
                    <p className="discret">{d.question.reponses ?? 0} réponse{(d.question.reponses ?? 0) > 1 ? 's' : ''} sur {d.presents}</p>
                    <Histogramme choix={d.question.choix} valeurs={d.question.histogramme ?? []} bonne={d.question.correction_montree ? d.question.bonne : null} />
                    <button type="button" className="btn petit" onClick={() => void agir(() => api.patch(`direct/questions/${d.question!.id}/`, { montrer_correction: !d.question!.correction_montree }))}>
                      {d.question.correction_montree ? 'Masquer la correction' : 'Montrer la correction'}
                    </button>
                  </>
                )}
                {!nouvelle ? <button type="button" className="btn ghost petit" onClick={() => setNouvelle(true)}>Lancer une question éclair</button> : (
                  <form onSubmit={(ev) => void lancer(ev)} className="formulaire-devoir">
                    <label className="champ">Question<input name="enonce" required maxLength={300} /></label>
                    <label className="champ">Choix (un par ligne, 2 à 6)<textarea name="choix" required rows={4} /></label>
                    <label className="champ">Numéro de la bonne réponse (facultatif)<input name="bonne" type="number" min={1} max={6} /></label>
                    <div className="actions"><button className="btn petit" type="submit">Lancer</button><button className="btn ghost petit" type="button" onClick={() => setNouvelle(false)}>Annuler</button></div>
                  </form>
                )}
              </section>
              <section className="carte">
                <h2>{d.je_ne_comprends_pas ?? 0} « Je ne comprends pas »</h2>
                <p className="discret">Sur cette étape, depuis le début de la séance.</p>
              </section>
              <section className="carte">
                <h2>Élèves</h2>
                <div className="pastilles-eleves">
                  {d.eleves?.map((x) => <span key={x.id} className={`avatar etat-${x.etat}`} title={`${x.nom} : ${x.etat === 'etape' ? 'sur l’étape' : x.etat === 'ailleurs' ? 'ailleurs' : 'absent'}`}>{x.initiales}</span>)}
                </div>
                <p className="discret">● sur l’étape : {d.eleves?.filter((x) => x.etat === 'etape').length ?? 0} · ● ailleurs : {d.eleves?.filter((x) => x.etat === 'ailleurs').length ?? 0} · ○ absents : {d.eleves?.filter((x) => x.etat === 'absent').length ?? 0}</p>
              </section>
            </aside>
          </div>
        </div>
      )}
    </Cadre>
  )
}

/** Le bouton du prof, sur la page d'un parcours : lancer une séance sur l'étape choisie. */
export function LancerSeance({ groupe, s }: { groupe: string; s: Sommaire }) {
  const naviguer = useNavigate()
  const [cle, setCle] = useState(s.reprendre?.cle ?? s.parties[0]?.etapes[0]?.cle ?? '')
  const [erreur, setErreur] = useState<Error | null>(null)
  async function lancer() {
    try {
      await api.post(`groupes/${groupe}/direct/`, { parcours: s.slug, cle_etape: cle })
      naviguer(`/prof/${groupe}/direct`)
    } catch (e) { setErreur(e as Error) }
  }
  return (
    <section className="encart">
      <h2>Séance en direct</h2>
      <div className="ligne-formulaire">
        <select aria-label="Étape de départ" value={cle} onChange={(e) => setCle(e.target.value)}>
          {s.parties.flatMap((p) => p.etapes).map((x) => <option key={x.cle} value={x.cle}>{x.titre}</option>)}
        </select>
        <button type="button" className="btn" onClick={() => void lancer()}>Lancer une séance en direct</button>
      </div>
      <MessageErreur erreur={erreur} />
    </section>
  )
}
