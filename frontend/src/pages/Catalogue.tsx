import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { ResumeParcours } from '../api/types'
import { aReprendre, duree, etatCarte, rangerParTheme } from '../catalogue'
import { BarreProgression, Vide } from '../composants/communs'

/** Tuile de couverture : symbole (texte, jamais du HTML) sur la couleur du parcours. */
export function Couverture({ p, grande = false }: { p: ResumeParcours; grande?: boolean }) {
  return (
    <div className={`couverture${grande ? ' grande' : ''}`} style={{ background: p.couverture.couleur }} aria-hidden="true">
      {!grande && p.niveau && <span className="couverture-niveau">{p.niveau}</span>}
      <span className="couverture-symbole">{p.couverture.symbole}</span>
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
export function Catalogue({ groupe, parcours }: { groupe: string; parcours: ResumeParcours[] }) {
  const matieres = [...new Set(parcours.map((p) => p.matiere))]
  const [matiere, setMatiere] = useState(matieres[0] ?? '')
  const reprendre = aReprendre(parcours)
  const themes = rangerParTheme(parcours, matiere)
  return (
    <div className="catalogue">
      <div className="catalogue-tete">
        <h1 className="cadre-titre">Mes cours</h1>
        {matieres.length > 1 && (
          <div className="segments matieres" role="group" aria-label="Matière">
            {matieres.map((m) => <button key={m} type="button" aria-pressed={m === matiere} onClick={() => setMatiere(m)}>{m}</button>)}
          </div>
        )}
      </div>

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

      {parcours.length === 0 && <Vide titre="Aucun parcours ouvert" texte="Ton prof ouvrira bientôt le premier chapitre de ta classe." />}
      {themes.map((t) => (
        <section key={t.nom} className="theme" aria-labelledby={`theme-${t.nom}`}>
          <h2 id={`theme-${t.nom}`}>{t.nom}</h2>
          <div className="grille-chapitres">
            {t.parcours.map((p) => <Carte key={p.slug} p={p} groupe={groupe} />)}
          </div>
        </section>
      ))}
    </div>
  )
}
