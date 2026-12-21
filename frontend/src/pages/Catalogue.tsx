import { FondMatiere } from '../composants/FondMatiere'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { RessourceDoc, ResumeParcours } from '../api/types'
import { LigneRessource } from './Chapitre'
import { aReprendre, duree, etatCarte, rangerParTheme } from '../catalogue'
import { BarreProgression, Vide } from '../composants/communs'
import { assombrir, Illustration, IllustrationParcours } from '../illustrations'
import { apparenceMatiere, matieresDe } from '../matieres'

/** Tuile de couverture : le dessin du chapitre sur sa couleur (lot 18 : plus de formule écrite en texte). */
export function Couverture({ p, grande = false }: { p: ResumeParcours; grande?: boolean }) {
  return (
    <div className={`couverture${grande ? ' grande' : ''}`} style={{ background: p.couverture.couleur }} aria-hidden="true">
      <IllustrationParcours p={p} />
      {!grande && p.niveau && <span className="couverture-niveau">{p.niveau}</span>}
    </div>
  )
}

function Carte({ p, groupe }: { p: ResumeParcours; groupe: string }) {
  const e = etatCarte(p)
  const id = `carte-${p.slug}`
  return (
    <article className="carte-chapitre" aria-labelledby={id}>
      <Couverture p={p} />
      <div className="carte-chapitre-corps">
        <span className="carte-structure">
          Parcours · {p.nb_parties} partie{p.nb_parties > 1 ? 's' : ''} · {p.nb_etapes} étape{p.nb_etapes > 1 ? 's' : ''}
          {p.duree_min ? ` · ${duree(p.duree_min)}` : ''}
        </span>
        <h3 id={id}>{p.titre}</h3>
        {p.description && <p className="carte-desc">{p.description}</p>}
        <div className="carte-chapitre-pied">
          <span className={`carte-etat${e.ferme ? ' ferme' : e.pct === 100 ? ' fini' : ''}`}>{e.etat}</span>
          <BarreProgression valeur={p.avancement.validees} total={p.avancement.total} libelle={`Progression : ${p.titre}`} texte="" />
          <Link to={`/classe/${groupe}/${p.slug}`}>{e.action} <span aria-hidden="true">→</span></Link>
        </div>
      </div>
    </article>
  )
}

/** La page « Mes cours » de la maquette (écran Main), à partir de la liste des parcours de la classe. */
export function Catalogue({ groupe, parcours, sujets = [] }: { groupe: string; parcours: ResumeParcours[]; sujets?: RessourceDoc[] }) {
  const matieres = [...new Set(parcours.map((p) => p.matiere))]
  const [params, setParams] = useSearchParams()
  const demandee = params.get('matiere')
  const [matiere, setMatiereEtat] = useState(demandee && matieres.includes(demandee) ? demandee : matieres[0] ?? '')
  function setMatiere(m: string) {
    setMatiereEtat(m)
    setParams((p) => { p.set('matiere', m); return p }, { replace: true })
  }
  const reprendre = aReprendre(parcours)
  const themes = rangerParTheme(parcours, matiere)
  const apparence = apparenceMatiere(matiere)
  const m = matieresDe(parcours).find((x) => x.nom === matiere)
  const sujetsMatiere = sujets.filter((r) => r.type === 'sujet' && r.matiere === matiere && r.publiee !== false)
  return (
    <div className="catalogue">
      <section className="banniere banniere-matiere" style={{ background: `linear-gradient(120deg, ${assombrir(apparence.couleur, 0.62)} 0%, ${apparence.couleur} 100%)` }}>
        <FondMatiere matiere={matiere}><Illustration nom={apparence.illustration} couleur={apparence.couleur} forme="banniere" /></FondMatiere>
        <div className="catalogue-tete">
          <p className="banniere-date">{matiere}{m ? ` · ${m.chapitres} chapitre${m.chapitres > 1 ? 's' : ''} · ${m.pct} % fait` : ''}</p>
          <h1 className="cadre-titre">Mes cours</h1>
          {matieres.length > 1 && (
            <div className="segments matieres" role="group" aria-label="Matière">
              {matieres.map((x) => <button key={x} type="button" aria-pressed={x === matiere} onClick={() => setMatiere(x)}>{x}</button>)}
            </div>
          )}
        </div>
      </section>

      {reprendre?.reprendre && (
        <section className="reprendre" aria-labelledby="titre-reprendre">
          <Couverture p={reprendre} grande />
          <div className="reprendre-corps">
            <span id="titre-reprendre" className="etiquette-section">Reprendre là où tu t'es arrêté</span>
            <h2>{reprendre.titre}</h2>
            <p className="discret">{reprendre.reprendre.partie} · {reprendre.reprendre.titre}</p>
            <div className="reprendre-pied">
              <BarreProgression valeur={reprendre.avancement.validees} total={reprendre.avancement.total}
                libelle="Progression du chapitre" texte={`${etatCarte(reprendre).pct} % fait`} />
              <Link className="btn" to={`/classe/${groupe}/${reprendre.slug}/${reprendre.reprendre.cle}`}>Continuer</Link>
            </div>
          </div>
        </section>
      )}

      {parcours.length === 0 && <Vide hibou titre="Aucun parcours ouvert" texte="Ton prof ouvrira bientôt le premier chapitre de ta classe." />}
      {themes.map((t) => (
        <section key={t.nom} className="theme" aria-labelledby={`theme-${t.nom}`}>
          <h2 id={`theme-${t.nom}`}>{t.nom}</h2>
          <div className="grille-chapitres">
            {t.parcours.map((p) => <Carte key={p.slug} p={p} groupe={groupe} />)}
          </div>
        </section>
      ))}
      {sujetsMatiere.length > 0 && (
        <section className="theme" aria-labelledby="titre-examens">
          <h2 id="titre-examens">Examens et concours</h2>
          <p className="discret">Sujets d’examen, de concours et devoirs communs en {matiere}, avec leur corrigé quand ton professeur le publie.</p>
          <div className="liste-series">
            {sujetsMatiere.map((r) => <LigneRessource key={r.id} r={r} />)}
          </div>
        </section>
      )}
    </div>
  )
}
