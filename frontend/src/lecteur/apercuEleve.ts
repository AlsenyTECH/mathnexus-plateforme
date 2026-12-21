import { api } from '../api/client'
import type { Accueil, Correction, EtatTentative, ReponseEnregistree, Services } from '../partages/evaluation.js'
import { nettoyer } from './nettoyage'

/**
 * Lot 37 : en relecture d'une version, l'admin passe les tests « comme un élève ».
 *
 * Le composant partagé (partages/evaluation.js) reçoit ici des services qui corrigent DANS LE NAVIGATEUR,
 * comme sur le site public : l'admin a déjà le droit de lire les bonnes réponses (route de l'aperçu, admin
 * seulement). Rien ne part au serveur : aucune tentative n'est créée, rien n'entre dans le carnet ni dans
 * les statistiques. Recharger la page efface tout.
 *
 * Les bonnes réponses restent dans `evaluations` (cette fermeture) et ne passent au composant qu'avec
 * `terminer`, exactement comme le serveur le fait pour un élève.
 */

interface QuestionAdmin {
  cle: string
  type: 'choix_unique' | 'choix_multiple'
  enonce: string
  choix: string[]
  bonnes: number[]
  points: number
  explication: string
}
interface EvaluationAdmin {
  cle: string
  titre: string
  role: string
  consigne: string
  duree_min: number | null
  seuil: number | null
  questions: QuestionAdmin[]
}
interface TentativeLocale {
  id: string
  cle: string
  commencee: Date
  terminee: Date | null
  reponses: Record<string, ReponseEnregistree>
  correction?: Correction[]
  score: number | null
}

const exact = (choix: number[] | null, bonnes: number[]) =>
  choix !== null && JSON.stringify([...new Set(choix)].sort()) === JSON.stringify([...bonnes].sort())

export function servicesApercu(version: string, rendre: (el: HTMLElement) => void): Services {
  const evaluations = new Map<string, EvaluationAdmin>()
  const tentatives: TentativeLocale[] = []
  let numero = 0

  async function lire(cle: string): Promise<EvaluationAdmin> {
    const deja = evaluations.get(cle)
    if (deja) return deja
    const ev = await api.get<EvaluationAdmin>(`admin/contenus/versions/${version}/evaluations/${cle}/`)
    evaluations.set(cle, ev)
    return ev
  }
  const total = (ev: EvaluationAdmin) => ev.questions.reduce((s, q) => s + q.points, 0)
  const presentation = (ev: EvaluationAdmin) => ({
    cle: ev.cle, titre: ev.titre, role: ev.role, consigne: ev.consigne, duree_min: ev.duree_min, seuil: ev.seuil,
    total: total(ev), nombre_questions: ev.questions.length,
  })
  const resume = (t: TentativeLocale, ev: EvaluationAdmin) => ({
    id: t.id, commencee_le: t.commencee.toISOString(), terminee_le: t.terminee?.toISOString() ?? null,
    fin: t.terminee ? 'terminee' : null, score: t.score, total: total(ev),
    reussie: t.score === null || ev.seuil === null ? null : t.score >= ev.seuil,
  })
  function etat(t: TentativeLocale): EtatTentative {
    const ev = evaluations.get(t.cle) as EvaluationAdmin
    const restant = ev.duree_min ? Math.max(0, Math.round(ev.duree_min * 60 - (Date.now() - t.commencee.getTime()) / 1000)) : null
    return {
      ...resume(t, ev), evaluation: presentation(ev), secondes_restantes: t.terminee ? null : restant, terminee: !!t.terminee,
      // Sans `bonnes` ni `explication` : ce que l'élève reçoit du serveur.
      questions: ev.questions.map(({ cle, type, enonce, choix, points }) => ({ cle, type, enonce, choix, points })),
      reponses: { ...t.reponses }, ...(t.correction ? { correction: t.correction } : {}),
    }
  }
  function trouver(id: string): TentativeLocale {
    const t = tentatives.find((x) => x.id === id)
    if (!t) throw new Error('Tentative inconnue.')
    return t
  }

  return {
    async charger(cle): Promise<Accueil> {
      const ev = await lire(cle)
      const siennes = tentatives.filter((t) => t.cle === cle)
      return {
        ...presentation(ev), en_cours: siennes.find((t) => !t.terminee)?.id ?? null,
        tentatives: siennes.filter((t) => t.terminee).map((t) => resume(t, ev)),
      }
    },
    async commencer(cle) {
      await lire(cle)
      const t: TentativeLocale = { id: `apercu-${++numero}`, cle, commencee: new Date(), terminee: null, reponses: {}, score: null }
      tentatives.push(t)
      return etat(t)
    },
    async reprendre(id) {
      return etat(trouver(id))
    },
    async repondre(id, question, choix, temps_ms) {
      const t = trouver(id)
      t.reponses[question] = { choix, temps_ms }
      return { temps_ms, secondes_restantes: etat(t).secondes_restantes }
    },
    async terminer(id) {
      const t = trouver(id)
      if (!t.terminee) {
        const ev = evaluations.get(t.cle) as EvaluationAdmin
        t.correction = ev.questions.map((q) => {
          const juste = exact(t.reponses[q.cle]?.choix ?? null, q.bonnes)
          return { cle: q.cle, bonnes: q.bonnes, explication: q.explication, juste, points_obtenus: juste ? q.points : 0 }
        })
        t.score = t.correction.reduce((s, c) => s + c.points_obtenus, 0)
        t.terminee = new Date()
      }
      return etat(t)
    },
    nettoyer,
    rendre,
  }
}
