/** Lot 49 : la « Vue élève » du prof prévient le serveur, qui n'enregistre alors rien ; « Mes études » n'ajoute rien. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import { servicesEvaluation } from '../lecteur/composants'
import { monterFormat4, type EtatExercice } from '../lecteur/exercice'

const EXERCICE = {
  cle: 'x', type: 'choix', titre: 'X', enonce: '<p>?</p>', niveau: 1, savoir_faire: '', nombre_indices: 0, repondu: false,
  reponse: { type: 'choix', choix: ['a', 'b'] },
} as unknown as EtatExercice

beforeEach(() => { vi.restoreAllMocks(); document.body.innerHTML = '' })

describe.each([[true, '?vue=eleve'], [undefined, '']])('vueEleve = %s', (vueEleve, suffixe) => {
  const contexte = { groupe: 'g', slug: 's', vueEleve }

  it('test : l’adresse dit s’il faut enregistrer', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({})
    const post = vi.spyOn(api, 'post').mockResolvedValue({})
    const s = servicesEvaluation(contexte, () => {})
    await s.charger('t')
    await s.commencer('t')
    expect(get).toHaveBeenCalledWith(`groupes/g/parcours/s/evaluations/t/${suffixe}`)
    expect(post).toHaveBeenCalledWith(`groupes/g/parcours/s/evaluations/t/tentatives/${suffixe}`)
  })

  it('exercice : l’adresse dit s’il faut enregistrer', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ exercices: [EXERCICE] })
    const post = vi.spyOn(api, 'post').mockResolvedValue({ ...EXERCICE, repondu: true, juste: true, bonne: 0 })
    document.body.innerHTML = '<div id="r"><div data-composant="exercice" data-cle="x"></div></div>'
    monterFormat4(document.getElementById('r')!, { contexte, cleEtape: 'e' }, () => {})
    await vi.waitFor(() => expect(document.querySelector('.exercice button, .exercice input')).not.toBeNull())
    document.querySelector<HTMLElement>('.exercice input, .exercice [role="radio"], .exercice-choix button')?.click()
    for (const b of document.querySelectorAll<HTMLButtonElement>('.exercice button')) if (/r[ée]pon|v[ée]rif|valid/i.test(b.textContent ?? '')) b.click()
    await vi.waitFor(() => expect(post).toHaveBeenCalled())
    expect(post.mock.calls[0][0]).toBe(`groupes/g/parcours/s/exercices/x/reponse/${suffixe}`)
  })
})
