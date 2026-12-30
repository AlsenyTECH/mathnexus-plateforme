/**
 * Les exercices suivis (format 4) : l'élève répond AVANT de voir la correction.
 *
 * Le serveur ne donne que l'énoncé tant qu'il n'y a pas de réponse ; la correction, le retour de chaque choix
 * et le barème arrivent avec la réponse enregistrée. Ce module ne fait qu'afficher : il n'a donc rien à cacher.
 * Tout le HTML venu du paquet passe par `nettoyer` (DOMPurify) avant d'entrer dans la page.
 */
import { api, ErreurApi } from '../api/client'
import { suffixeEssai, type ContexteParcours } from './composants'
import { monterGraphique, type DonneesGraphique } from './graphique'
import { monterConstruction, type DonneesConstruction } from './construction'
import { nettoyer } from './nettoyage'
import { monterProgramme, type ReponseProgramme } from './programme'
import { Python } from './python'
import { creerHibou, hibouAnime } from '../hibou'

export interface Figure { genre: 'graphique' | 'construction'; donnees: unknown }
export type Figures = Record<string, Figure>

export interface EtatExercice {
  cle: string
  titre: string
  enonce: string
  niveau: number
  savoir_faire: string
  source: string
  figure: string
  nombre_indices: number
  reponse: { type: 'choix'; choix: string[] } | { type: 'nombre'; unite: string } | { type: 'redaction' } | { type: 'construction'; construction: string } | ReponseProgramme
  repondu?: boolean
  // présents seulement après la réponse
  juste?: boolean | null
  auto?: 'tout' | 'partie' | 'rien' | null
  donnee?: number | { code: string; essais: number } | null
  bonne?: number
  retours?: string[]
  valeur?: number
  bareme?: { intitule: string; points: number }[]
  correction?: string
  indices?: string[]
  essai?: boolean
}

type Rendre = (el: HTMLElement) => void
const NIVEAUX = ['', 'Application', 'Entraînement', 'Type examen']

function el<K extends keyof HTMLElementTagNameMap>(balise: K, classe = '', texte = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(balise)
  if (classe) e.className = classe
  if (texte) e.textContent = texte
  return e
}
function html(classe: string, contenu: string): HTMLDivElement {
  const e = el('div', classe)
  e.innerHTML = nettoyer(contenu)
  return e
}
const nombre = (v: number) => String(v).replace('.', ',').replace('-', '−')

/** Monte une figure (graphique ou construction) ; renvoie le démontage et, pour une construction, son vérificateur. */
function monterFigure(hote: HTMLElement, figure: Figure | undefined, surVerdict?: (reussie: boolean) => void): () => void {
  if (!figure) return () => {}
  if (figure.genre === 'graphique') return monterGraphique(hote, figure.donnees as DonneesGraphique)
  return monterConstruction(hote, figure.donnees as DonneesConstruction, surVerdict)
}

/** Lot 40 : bonnes réponses de suite pendant cette visite (rien de gardé) : à la troisième, le hibou est fier. */
let deSuite = 0

/** Le verdict d'une réponse qu'on vient de donner : le hibou réagit, une phrase le dit. Lu par les lecteurs d'écran. */
export function verdictVivant(juste: boolean, suite: number, essai: boolean, redaction: boolean): HTMLElement {
  const bloc = el('div', `exercice-verdict vivant ${juste ? 'juste' : 'faux'}`)
  bloc.setAttribute('role', 'status')
  const texte = el('div')
  texte.append(el('strong', '', juste ? (suite >= 3 ? `${suite} de suite, bravo !` : 'Oui, bravo !') : redaction ? 'Tu avances.' : 'Presque !'))
  texte.append(el('span', '', essai ? 'Essai du prof : rien n’est enregistré.' : juste ? 'Tu sais le faire.' : 'Lis la correction. Tu le referas demain.'))
  bloc.append(creerHibou(juste ? 'jubile' : 'encourage'), texte)
  if (juste && hibouAnime()) {
    const confettis = el('span', 'confettis')
    confettis.setAttribute('aria-hidden', 'true')
    for (let i = 0; i < 14; i++) confettis.append(el('i'))
    bloc.append(confettis)
  }
  return bloc
}

/**
 * Affiche un exercice dans `hote`. `envoyer` enregistre la réponse et renvoie l'état corrigé ; `indice` renvoie
 * le n-ième indice ; `evaluer` enregistre l'auto-évaluation. Sans `envoyer` (aperçu admin), tout est montré.
 */
export function afficherExercice(
  hote: HTMLElement,
  depart: EtatExercice,
  figures: Figures,
  rendre: Rendre,
  actions: {
    envoyer: (corps: Record<string, unknown>) => Promise<EtatExercice>
    indice: (numero: number) => Promise<{ indice: string; reste: number }>
    evaluer: (niveau: string) => Promise<EtatExercice>
  } | null,
  /** Lot 48 : le Python de la page et l'endroit où garder les brouillons, pour les exercices « programme ». */
  atelier?: { python: Python; cleBrouillon: string },
): () => void {
  let etat = depart
  let demonterAtelier = () => {}
  let demonterFigure = () => {}
  let indicesVus = 0
  let actif = true
  let vientDeRepondre = false

  function dessiner(): void {
    demonterFigure()
    demonterAtelier()
    hote.className = 'exercice'
    hote.replaceChildren()
    const tete = el('div', 'exercice-tete')
    tete.append(el('span', 'exercice-marque', 'Exercice'))
    if (etat.titre) tete.append(el('strong', '', etat.titre))
    if (NIVEAUX[etat.niveau]) tete.append(el('span', `etiquette niveau-${etat.niveau}`, NIVEAUX[etat.niveau]))
    if (etat.source) tete.append(el('span', 'exercice-source', etat.source))
    hote.append(tete, html('exercice-enonce', etat.enonce))

    const construction = etat.reponse.type === 'construction'
    const zoneFigure = el('div')
    const figure = figures[etat.figure]
    if (figure) hote.append(zoneFigure)

    const message = el('p', 'exercice-message')
    message.setAttribute('role', 'alert')
    const erreur = (e: unknown) => { if (actif) message.textContent = e instanceof ErreurApi ? e.message : 'Réponse non envoyée : vérifie ta connexion et réessaie.' }
    const envoyer = (corps: Record<string, unknown>, bouton?: HTMLButtonElement): Promise<void> => {
      if (!actions) return Promise.resolve()
      if (bouton) bouton.disabled = true
      message.textContent = ''
      return actions.envoyer({ ...corps, indices_vus: indicesVus })
        .then((nouveau) => { if (actif) { etat = nouveau; vientDeRepondre = true; dessiner(); vientDeRepondre = false } })
        .catch((e) => { erreur(e); if (bouton) bouton.disabled = false })
    }

    if (etat.repondu || !actions) {
      // Une construction déjà vérifiée n'est pas remontée (l'atelier repartirait de zéro) : « Refaire » la rouvre.
      if (!construction || !actions) demonterFigure = monterFigure(zoneFigure, figure)
      if (!actions && etat.reponse.type === 'programme') hote.append(zoneProgramme(etat.reponse, null))
      hote.append(correction())
    } else {
      demonterFigure = monterFigure(zoneFigure, figure, construction ? (reussie) => { void envoyer({ reussie }) } : undefined)
      hote.append(zoneReponse(envoyer), zoneIndices(erreur), message)
    }
    rendre(hote)
  }

  function zoneProgramme(r: ReponseProgramme, envoyer: ((corps: Record<string, unknown>) => Promise<void>) | null): HTMLElement {
    const zone = el('div', 'exercice-reponse')
    if (!atelier) return zone
    const dernier = typeof depart.donnee === 'object' ? depart.donnee?.code : undefined
    demonterAtelier = monterProgramme(zone, { reponse: r, python: atelier.python, cleBrouillon: atelier.cleBrouillon, dernier, envoyer })
    return zone
  }

  function zoneReponse(envoyer: (corps: Record<string, unknown>, bouton?: HTMLButtonElement) => Promise<void>): HTMLElement {
    if (etat.reponse.type === 'programme') return zoneProgramme(etat.reponse, envoyer)
    const zone = el('div', 'exercice-reponse')
    const r = etat.reponse
    if (r.type === 'choix') {
      let choisi = -1
      const valider = el('button', 'btn', 'Valider ma réponse')
      valider.type = 'button'
      valider.disabled = true
      const liste = el('div', 'exercice-choix')
      liste.setAttribute('role', 'radiogroup')
      r.choix.forEach((texte, i) => {
        const b = el('button', 'exercice-option')
        b.type = 'button'
        b.setAttribute('role', 'radio')
        b.setAttribute('aria-checked', 'false')
        b.innerHTML = nettoyer(texte)
        b.addEventListener('click', () => {
          choisi = i
          liste.querySelectorAll('button').forEach((autre, k) => { autre.setAttribute('aria-checked', String(k === i)) })
          valider.disabled = false
        })
        liste.append(b)
      })
      valider.addEventListener('click', () => { void envoyer({ choix: choisi }, valider) })
      zone.append(liste, valider)
    } else if (r.type === 'nombre') {
      const ligne = el('label', 'exercice-nombre')
      ligne.append(el('span', '', 'Ta réponse'))
      const champ = el('input')
      champ.type = 'text'
      champ.inputMode = 'decimal'
      champ.autocomplete = 'off'
      champ.maxLength = 30
      ligne.append(champ)
      if (r.unite) ligne.append(el('span', 'exercice-unite', r.unite))
      const valider = el('button', 'btn', 'Valider ma réponse')
      valider.type = 'button'
      const go = () => { if (champ.value.trim()) void envoyer({ nombre: champ.value }, valider) }
      valider.addEventListener('click', go)
      champ.addEventListener('keydown', (e) => { if (e.key === 'Enter') go() })
      zone.append(ligne, valider)
    } else if (r.type === 'redaction') {
      zone.append(el('p', 'exercice-conseil', 'Rédige sur ta feuille, comme le jour de l’examen. La correction s’ouvre quand tu as fini.'))
      const fini = el('button', 'btn', 'J’ai fini, voir la correction')
      fini.type = 'button'
      fini.addEventListener('click', () => { void envoyer({ fait: true }, fini) })
      zone.append(fini)
    } else {
      zone.append(el('p', 'exercice-conseil', 'Construis la figure avec les outils, puis appuie sur « Vérifier ».'))
    }
    return zone
  }

  function zoneIndices(erreur: (e: unknown) => void): HTMLElement {
    const zone = el('div', 'exercice-indices')
    if (!etat.nombre_indices || !actions) return zone
    const bouton = el('button', 'btn-lien', 'Un indice')
    bouton.type = 'button'
    bouton.addEventListener('click', () => {
      bouton.disabled = true
      actions.indice(indicesVus + 1).then(({ indice, reste }) => {
        if (!actif) return
        indicesVus += 1
        const bloc = html('exercice-indice', indice)
        zone.insertBefore(bloc, bouton)
        rendre(bloc)
        if (reste > 0) { bouton.disabled = false; bouton.textContent = 'Un autre indice' } else bouton.remove()
      }).catch((e) => { erreur(e); bouton.disabled = false })
    })
    zone.append(bouton)
    return zone
  }

  function correction(): HTMLElement {
    const zone = el('div', 'exercice-correction')
    const r = etat.reponse
    if (actions && vientDeRepondre && typeof etat.juste === 'boolean') {
      deSuite = etat.juste ? deSuite + 1 : 0
      zone.append(verdictVivant(etat.juste, deSuite, Boolean(etat.essai), r.type === 'redaction'))
    } else if (actions && etat.juste === true) zone.append(el('p', 'exercice-verdict juste', etat.essai ? 'Juste (essai du prof : rien n’est enregistré).' : 'Juste.'))
    else if (actions && etat.juste === false) zone.append(el('p', 'exercice-verdict faux', r.type === 'redaction' ? 'À retravailler : l’exercice reviendra dans tes révisions.' : 'Pas encore. Lis la correction : l’exercice reviendra demain.'))
    if (r.type === 'choix') {
      const liste = el('div', 'exercice-choix')
      r.choix.forEach((texte, i) => {
        const ligne = html(`exercice-option fige${i === etat.bonne ? ' bonne' : ''}${i === etat.donnee && i !== etat.bonne ? ' mauvaise' : ''}`, texte)
        if (i === etat.bonne) ligne.prepend(el('span', 'sr-only', 'Bonne réponse : '))
        liste.append(ligne)
        const retour = etat.retours?.[i]
        if (retour && (i === etat.donnee || !actions)) liste.append(html('exercice-retour', retour))
      })
      zone.append(liste)
    } else if (r.type === 'nombre' && etat.valeur !== undefined) {
      if (actions && typeof etat.donnee === 'number') zone.append(el('p', '', `Ta réponse : ${nombre(etat.donnee)}${r.unite ? ` ${r.unite}` : ''}`))
      zone.append(el('p', 'exercice-attendu', `Réponse attendue : ${nombre(etat.valeur)}${r.unite ? ` ${r.unite}` : ''}`))
    }
    if (r.type === 'programme' && typeof etat.donnee === 'object' && etat.donnee?.code) {
      zone.append(el('p', 'lab', 'Ton programme'), el('pre', 'prog-ecran', etat.donnee.code))
    }
    if (etat.correction) {
      zone.append(el('p', 'lab', 'Correction'), html('exercice-corrige', etat.correction))
    }
    if (r.type === 'redaction' && etat.bareme) {
      zone.append(el('p', 'lab', 'Ce que le correcteur attend'))
      const liste = el('ul', 'exercice-bareme')
      for (const ligne of etat.bareme) {
        const li = el('li')
        li.append(el('span', '', ligne.intitule), el('span', 'points', `${nombre(ligne.points)} pt`))
        liste.append(li)
      }
      zone.append(liste)
      if (actions && !etat.auto && !etat.essai) {
        zone.append(el('p', 'exercice-conseil', 'Compare avec ta copie, ligne par ligne. Qu’as-tu réussi ?'))
        const boutons = el('div', 'exercice-auto')
        for (const [niveau, texte] of [['tout', 'Tout juste'], ['partie', 'En partie'], ['rien', 'Pas encore']] as const) {
          const b = el('button', 'btn btn-secondaire', texte)
          b.type = 'button'
          b.addEventListener('click', () => {
            boutons.querySelectorAll('button').forEach((x) => { x.disabled = true })
            actions.evaluer(niveau).then((nouveau) => { if (actif) { etat = nouveau; vientDeRepondre = true; dessiner(); vientDeRepondre = false } })
              .catch(() => { boutons.querySelectorAll('button').forEach((x) => { x.disabled = false }) })
          })
          boutons.append(b)
        }
        zone.append(boutons)
      }
    }
    if (actions && (etat.juste !== null || etat.auto || etat.essai)) {
      const refaire = el('button', 'btn-lien', 'Refaire cet exercice')
      refaire.type = 'button'
      refaire.addEventListener('click', () => { etat = { ...depart, repondu: false }; indicesVus = 0; dessiner() })
      zone.append(refaire)
    }
    return zone
  }

  dessiner()
  return () => { actif = false; demonterFigure(); demonterAtelier() }
}

/**
 * Monte tous les exercices et graphiques d'une étape. `apercu` : la liste complète (aperçu admin d'une version) ;
 * `contexte` : la classe (réponses enregistrées) ; ni l'un ni l'autre (vitrine) : l'exercice est seulement annoncé.
 */
export function monterFormat4(
  racine: HTMLElement,
  options: { contexte: ContexteParcours | null; cleEtape?: string; figures?: Figures; apercu?: EtatExercice[]; prefixe?: string },
  rendre: Rendre,
): () => void {
  const figures = options.figures ?? {}
  const demontages: (() => void)[] = []
  let actif = true
  for (const genre of ['graphique', 'construction'] as const) {
    racine.querySelectorAll<HTMLElement>(`[data-composant="${genre}"]`).forEach((hote) => {
      const figure = figures[hote.dataset.cle ?? '']
      if (!figure || figure.genre !== genre) { hote.textContent = ''; return }
      demontages.push(monterFigure(hote, figure))
    })
  }
  const hotes = Array.from(racine.querySelectorAll<HTMLElement>('[data-composant="exercice"]'))
  if (!hotes.length) return () => { actif = false; demontages.forEach((d) => d()) }
  const { contexte, cleEtape } = options
  const python = new Python()   // rien n'est chargé avant le premier « Exécuter »
  demontages.push(() => python.fermer())
  const placer = (liste: EtatExercice[], avecActions: boolean) => {
    if (!actif) return
    const parCle = new Map(liste.map((x) => [x.cle, x]))
    for (const hote of hotes) {
      const x = parCle.get(hote.dataset.cle ?? '')
      if (!x) { hote.textContent = ''; continue }
      const base = contexte ? `groupes/${contexte.groupe}/parcours/${contexte.slug}/exercices/${x.cle}` : ''
      demontages.push(afficherExercice(hote, x, figures, rendre, avecActions ? {
        envoyer: (corps) => api.post<EtatExercice>(`${base}/reponse/${contexte ? suffixeEssai(contexte) : ''}`, corps),
        indice: (numero) => api.post<{ indice: string; reste: number }>(`${base}/indice/`, { numero }),
        evaluer: (niveau) => api.post<EtatExercice>(`${base}/auto-evaluation/`, { niveau }),
      } : null, { python, cleBrouillon: `atelier:${options.prefixe ?? ''}:${x.cle}` }))
    }
  }
  if (options.apercu) placer(options.apercu, false)
  else if (contexte && cleEtape) {
    for (const hote of hotes) { hote.className = 'exercice'; hote.textContent = 'Chargement de l’exercice…' }
    api.get<{ exercices: EtatExercice[] }>(`groupes/${contexte.groupe}/parcours/${contexte.slug}/etapes/${cleEtape}/exercices/`)
      .then((r) => placer(r.exercices, true))
      .catch(() => { if (actif) for (const hote of hotes) hote.textContent = 'Exercice indisponible pour le moment : recharge la page.' })
  } else {
    for (const hote of hotes) { hote.className = 'exercice'; hote.textContent = 'Exercice : il se fait depuis la classe, une fois connecté.' }
  }
  return () => { actif = false; demontages.forEach((d) => d()) }
}
