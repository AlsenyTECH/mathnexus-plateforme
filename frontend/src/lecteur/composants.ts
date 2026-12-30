import { api, ErreurApi } from '../api/client'
import { monter as monterEvaluation, type Services } from '../partages/evaluation.js'
import '../partages/evaluation.css'
import { servicesApercu } from './apercuEleve'
import { nettoyer } from './nettoyage'

/**
 * Le registre des composants : chaque <… data-composant="nom"> d'une étape reçoit le module
 * qui le fait vivre, avec l'interface commune monter(element, donnees, services) → demonter.
 *
 * Les composants partagés (src/partages/) ne savent rien de la plateforme : c'est ici qu'on leur
 * branche l'API. Les autres valeurs de data-composant (qcm, atelier, animateur, mesure, sage,
 * venus des paquets au format 1) restent sous leur forme statique ; « bouton » et « case »
 * relèvent des évaluations à barème (evaluation.ts).
 */

/** Où se trouve l'étape affichée : nécessaire pour retrouver ses évaluations sur le serveur. */
export interface ContexteParcours {
  groupe: string
  slug: string
  /** Lot 49 : « Vue élève » du prof ou de l'admin. Le serveur n'enregistre rien, même dans une classe où il est élève. */
  vueEleve?: boolean
}

/** À ajouter aux adresses des exercices et des tests. */
export function suffixeEssai(contexte: ContexteParcours): string {
  return contexte.vueEleve ? '?vue=eleve' : ''
}

/** Les services de l'évaluation, branchés sur l'API Django (réponses gardées sur le serveur). */
export function servicesEvaluation(contexte: ContexteParcours, rendre: (el: HTMLElement) => void): Services {
  const base = `groupes/${contexte.groupe}/parcours/${contexte.slug}/evaluations`
  const essai = suffixeEssai(contexte)
  return {
    charger: (cle) => api.get(`${base}/${cle}/${essai}`),
    commencer: (cle) => api.post(`${base}/${cle}/tentatives/${essai}`),
    reprendre: (id) => api.get(`tentatives/${id}/`),
    repondre: (id, question, choix, temps_ms) => api.put(`tentatives/${id}/reponses/${question}/`, { choix, temps_ms }),
    terminer: (id, temps) => api.post(`tentatives/${id}/terminer/`, { temps }),
    nettoyer,
    rendre,
    // 409 : la tentative est déjà terminée (échéance passée, ou terminée dans un autre onglet)
    estClose: (erreur) => erreur instanceof ErreurApi && erreur.statut === 409,
  }
}

/** Monte les composants d'une étape. Sans contexte (aperçu, vitrine), l'évaluation est seulement annoncée. */
export function monterComposants(
  racine: HTMLElement,
  contexte: ContexteParcours | null,
  rendre: (el: HTMLElement) => void,
): () => void {
  const demontages: (() => void)[] = []
  racine.querySelectorAll<HTMLElement>('[data-composant="evaluation"]').forEach((element) => {
    const cle = element.dataset.cle ?? ''
    if (!contexte) {
      element.className = 'evd'
      element.textContent = 'Évaluation : elle se passe depuis la classe, une fois connecté.'
      return
    }
    demontages.push(monterEvaluation(element, { cle }, servicesEvaluation(contexte, rendre)))
  })
  // Lot 7 : vidéo Bunny Stream. L'adresse du lecteur porte un jeton signé à durée limitée, délivré par le serveur
  // après le contrôle des droits ; la vidéo elle-même ne passe jamais par la plateforme.
  racine.querySelectorAll<HTMLElement>('[data-composant="video"]').forEach((element) => {
    const guid = element.dataset.video ?? ''
    element.className = 'video-bunny'
    if (!contexte || !/^[A-Za-z0-9-]{1,64}$/.test(guid)) {
      element.textContent = 'Vidéo : elle se regarde depuis la classe.'
      return
    }
    let actif = true
    element.textContent = 'Chargement de la vidéo…'
    api.get<{ url: string; titre: string }>(`groupes/${contexte.groupe}/parcours/${contexte.slug}/videos/${guid}/`)
      .then(({ url, titre }) => {
        if (!actif || !url.startsWith('https://iframe.mediadelivery.net/')) return
        const cadre = document.createElement('iframe')
        // Avant « src » : le site n'envoie rien aux autres domaines (Referrer-Policy: same-origin), or Bunny vérifie
        // quel site affiche le lecteur (« Allowed referrers »). On lui donne le domaine seul, pas la page.
        cadre.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin')
        cadre.src = url
        cadre.title = titre
        cadre.loading = 'lazy'
        cadre.allow = 'encrypted-media; picture-in-picture; fullscreen'
        cadre.allowFullscreen = true
        element.replaceChildren(cadre)
      })
      .catch(() => { if (actif) element.textContent = 'Vidéo bientôt disponible.' })
    demontages.push(() => { actif = false })
  })
  return () => demontages.forEach((demonter) => demonter())
}

/**
 * Lot 9 : aperçu admin — chaque évaluation affichée en lecture seule, bonnes réponses cochées, explications.
 * Lot 37 : `eleve` — l'évaluation se passe comme un élève, corrigée dans le navigateur, sans rien enregistrer.
 */
export function monterApercus(racine: HTMLElement, version: string, rendre: (el: HTMLElement) => void, eleve = false): () => void {
  if (eleve) {
    const services = servicesApercu(version, rendre)
    const demontages = Array.from(racine.querySelectorAll<HTMLElement>('[data-composant="evaluation"]'))
      .map((element) => monterEvaluation(element, { cle: element.dataset.cle ?? '' }, services))
    return () => demontages.forEach((demonter) => demonter())
  }
  let actif = true
  racine.querySelectorAll<HTMLElement>('[data-composant="evaluation"]').forEach((element) => {
    const cle = element.dataset.cle ?? ''
    element.className = 'evd apercu-evaluation'
    element.textContent = 'Chargement de l’évaluation…'
    api.get<{ titre: string; duree_min: number | null; seuil: number | null; questions: { enonce: string; choix: string[]; bonnes: number[]; points: number; explication: string }[] }>(
      `admin/contenus/versions/${version}/evaluations/${cle}/`,
    ).then((ev) => {
      if (!actif) return
      const parts = [`<p class="lab">Aperçu : ${ev.titre.replace(/[<>&]/g, '')}${ev.duree_min ? ` · ${ev.duree_min} min` : ''}${ev.seuil !== null ? ` · seuil ${ev.seuil}` : ''}</p><ol>`]
      for (const q of ev.questions) {
        parts.push(`<li>${q.enonce}<ul>${q.choix.map((c, i) => `<li class="${q.bonnes.includes(i) ? 'bonne' : ''}">${q.bonnes.includes(i) ? '✓ ' : ''}${c}</li>`).join('')}</ul>${q.explication ? `<div class="explication">${q.explication}</div>` : ''}</li>`)
      }
      parts.push('</ol>')
      element.innerHTML = nettoyer(parts.join(''))
      rendre(element)
    }).catch(() => { if (actif) element.textContent = `Évaluation « ${cle} » : aperçu indisponible.` })
  })
  return () => { actif = false }
}
