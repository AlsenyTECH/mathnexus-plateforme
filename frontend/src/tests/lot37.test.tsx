import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import { servicesApercu } from '../lecteur/apercuEleve'

/**
 * Lot 37 : en relecture, l'admin passe les tests d'une version « comme un élève ».
 * La correction se fait dans le navigateur (l'admin a déjà le droit de voir les bonnes réponses) :
 * rien n'est envoyé au serveur, aucune tentative n'est créée.
 */

const EVALUATION = {
  cle: 'domaine-sortie', titre: 'Test de sortie', role: 'sortie', consigne: '<p>Une seule réponse.</p>', duree_min: null, seuil: 2,
  questions: [
    { cle: 'q1', type: 'choix_unique', enonce: '<p>Domaine de 1/x ?</p>', choix: ['R', 'R*'], bonnes: [1], points: 1, explication: '<p>On retire 0.</p>' },
    { cle: 'q2', type: 'choix_multiple', enonce: '<p>Polynômes ?</p>', choix: ['x²', '1/x', '3x+1'], bonnes: [0, 2], points: 2, explication: '' },
  ],
}

afterEach(() => vi.restoreAllMocks())

describe('lot 37 : passer un test en relecture comme un élève', () => {
  it('lit l’évaluation de la version et ne montre aucune bonne réponse avant la fin', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue(EVALUATION)
    const s = servicesApercu('v1', () => {})
    const accueil = await s.charger('domaine-sortie')
    expect(get).toHaveBeenCalledWith('admin/contenus/versions/v1/evaluations/domaine-sortie/')
    expect(accueil).toMatchObject({ total: 3, nombre_questions: 2, en_cours: null, tentatives: [] })
    const t = await s.commencer('domaine-sortie')
    expect(JSON.stringify(t)).not.toMatch(/bonnes|explication|On retire/)
    expect(t.terminee).toBe(false)
  })

  it('corrige dans le navigateur : tout ou rien par question, seuil, explications', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(EVALUATION)
    const post = vi.spyOn(api, 'post')
    const put = vi.spyOn(api, 'put')
    const s = servicesApercu('v1', () => {})
    await s.charger('domaine-sortie')
    const t = await s.commencer('domaine-sortie')
    await s.repondre(t.id, 'q1', [1], 3000)
    await s.repondre(t.id, 'q2', [0], 5000)
    const fin = await s.terminer(t.id, {})
    expect(fin).toMatchObject({ terminee: true, fin: 'terminee', score: 1, total: 3, reussie: false })
    expect(fin.correction).toEqual([
      { cle: 'q1', bonnes: [1], explication: '<p>On retire 0.</p>', juste: true, points_obtenus: 1 },
      { cle: 'q2', bonnes: [0, 2], explication: '', juste: false, points_obtenus: 0 },
    ])
    expect(post).not.toHaveBeenCalled()
    expect(put).not.toHaveBeenCalled()
    const accueil = await s.charger('domaine-sortie')
    expect(accueil.tentatives).toHaveLength(1)
  })

  it('reprend une tentative en cours sans perdre les réponses', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(EVALUATION)
    const s = servicesApercu('v1', () => {})
    await s.charger('domaine-sortie')
    const t = await s.commencer('domaine-sortie')
    await s.repondre(t.id, 'q1', [0], 1000)
    expect((await s.charger('domaine-sortie')).en_cours).toBe(t.id)
    expect((await s.reprendre(t.id)).reponses.q1).toEqual({ choix: [0], temps_ms: 1000 })
  })
})
