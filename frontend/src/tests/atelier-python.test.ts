import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { afficherExercice, type EtatExercice } from '../lecteur/exercice'
import { decaler, direErreur, direRapport, redresser } from '../lecteur/programme'
import { AtelierErreur, Python, type Rapport } from '../lecteur/python'

const reponse = { type: 'programme' as const, depart: 'n = int(input())\n', entrees: ['3'], cas: [{ nom: 'n = 3', attendu: '3', entrees: ['3'] }], exige: [], interdit: [] }
const exercice: EtatExercice = { cle: 'p', titre: 'P', enonce: '<p>Affiche n.</p>', niveau: 1, savoir_faire: '', source: '', figure: '', nombre_indices: 0, reponse, repondu: false }
const rate: Rapport = { consigne: null, reussi: false, cas: [{ nom: 'n = 3', attendu: '3', ok: false, obtenu: '<b>4</b>\n5\n', erreur: null, reste: 1 }] }
const reussi: Rapport = { consigne: null, reussi: true, cas: [{ ...rate.cas[0], ok: true, reste: 0 }] }
const attendre = () => new Promise((r) => setTimeout(r))

function monter(python: Partial<Python>, etat = exercice, avecActions = true) {
  const hote = document.createElement('div')
  document.body.replaceChildren(hote)
  const actions = { envoyer: vi.fn().mockResolvedValue({ ...etat, repondu: true, juste: true, donnee: { code: 'print(3)', essais: 2 }, correction: '<p>Le corrigé.</p>' }), indice: vi.fn(), evaluer: vi.fn() }
  afficherExercice(hote, etat, {}, () => {}, avecActions ? actions : null, { python: python as Python, cleBrouillon: 'atelier:u1:p' })
  const bouton = (t: string) => Array.from(hote.querySelectorAll('button')).find((b) => b.textContent === t)!
  return { hote, actions, bouton, zone: hote.querySelector<HTMLTextAreaElement>('.prog-code')! }
}

beforeEach(() => { localStorage.clear(); vi.spyOn(window, 'confirm').mockReturnValue(true) })

describe('atelier Python', () => {
  it('exécute sans rien envoyer, avec les valeurs du clavier', async () => {
    const jouer = vi.fn().mockResolvedValue({ erreur: { type: 'NameError', ligne: 2, message: "name 'x' is not defined" }, ecran: '<img src=x>', reste: 0, coupe: false })
    const { hote, actions, bouton } = monter({ jouer })
    bouton('Exécuter').click()
    await attendre()
    expect(jouer.mock.calls[0].slice(0, 2)).toEqual([reponse.depart, ['3']])
    expect(hote.querySelector('.prog-ecran')?.textContent).toBe('<img src=x>')   // du texte, jamais du HTML
    expect(hote.querySelector('img')).toBeNull()
    expect(hote.querySelector('.prog-erreur')?.textContent).toContain('Ligne 2')
    expect(actions.envoyer).not.toHaveBeenCalled()
  })

  it('cache le corrigé jusqu’au premier test raté, puis l’enregistre comme raté', async () => {
    const { hote, actions, bouton } = monter({ tester: vi.fn().mockResolvedValue(rate) })
    expect(bouton('Voir le corrigé').hidden).toBe(true)
    bouton('Tester').click()
    await attendre()
    expect(hote.textContent).toContain('Obtenu : <b>4</b> puis 5')
    expect(actions.envoyer).not.toHaveBeenCalled()
    bouton('Voir le corrigé').click()
    await attendre()
    expect(actions.envoyer).toHaveBeenCalledWith({ reussie: false, code: reponse.depart, essais: 1, indices_vus: 0 })
  })

  it('envoie le programme réussi, puis montre le corrigé et le programme', async () => {
    const { hote, actions, bouton, zone } = monter({ tester: vi.fn().mockResolvedValue(reussi) })
    zone.value = 'print(3)'
    zone.dispatchEvent(new Event('input'))
    bouton('Tester').click()
    await attendre()
    expect(actions.envoyer).toHaveBeenCalledWith({ reussie: true, code: 'print(3)', essais: 1, indices_vus: 0 })
    expect(hote.textContent).toContain('Le corrigé.')
    bouton('Refaire cet exercice').click()
    expect(hote.querySelector<HTMLTextAreaElement>('.prog-code')!.value).toBe('print(3)')   // le brouillon est gardé
  })

  it('dit une boucle sans fin et rend les boutons', async () => {
    const { hote, bouton } = monter({ tester: vi.fn().mockRejectedValue(new AtelierErreur('Arrêté après 10 secondes.')) })
    bouton('Tester').click()
    expect(bouton('Tester').disabled).toBe(true)
    await attendre()
    expect(hote.textContent).toContain('Arrêté après 10 secondes.')
    expect(bouton('Tester').disabled).toBe(false)
  })

  it('en aperçu admin, teste sans enregistrer', async () => {
    const { hote, bouton } = monter({ tester: vi.fn().mockResolvedValue(reussi) }, { ...exercice, correction: '<p>Le corrigé.</p>' }, false)
    bouton('Tester').click()
    await attendre()
    expect(hote.textContent).toContain('Aperçu : rien n’est enregistré.')
    expect(hote.textContent).toContain('Le corrigé.')
  })

  it('décale les lignes choisies et redresse les guillemets du téléphone', () => {
    expect(decaler('a\nb\nc', 0, 3, 1)).toEqual({ texte: '    a\n    b\nc', debut: 4, fin: 11 })
    expect(decaler('    a\n  b', 5, 9, -1).texte).toBe('a\nb')
    expect(redresser('print(“l’eau”)')).toBe('print("l\'eau")')
  })

  it('garde les noms venus de Python en texte', () => {
    expect(direErreur({ type: '<i>', ligne: null, message: '<b>' }).querySelector('i, b')).toBeNull()
    expect(direRapport({ ...rate, consigne: '<u>x</u>' }).querySelector('u')).toBeNull()
  })
})

describe('le cadre isolé', () => {
  it('n’a jamais l’origine de l’application, et rien ne se charge avant le premier essai', async () => {
    const lire = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('hors ligne'))
    const python = new Python()
    expect(document.querySelector('iframe')).toBeNull()
    expect(lire).not.toHaveBeenCalled()
    const essai = python.jouer('1', [], () => {})
    await Promise.resolve()
    expect(document.querySelector('iframe')?.getAttribute('sandbox')).toBe('allow-scripts')
    await expect(essai).rejects.toThrow('Vérifie ta connexion')
    expect(document.querySelector('iframe')).toBeNull()
  })

  it('n’a aucun réseau, et Caddy l’isole même ouvert directement', () => {
    const cadre = readFileSync('public/python/cadre.html', 'utf8')
    const regle = /Content-Security-Policy" content="([^"]+)"/.exec(cadre)![1]
    expect(regle).toContain("default-src 'none'")
    expect(regle).not.toMatch(/connect-src|https?:|'self'|\*/)
    const caddy = readFileSync('Caddyfile', 'utf8')
    expect(caddy).toContain(`"sandbox allow-scripts; frame-ancestors 'self'"`)
    expect(caddy).not.toContain('allow-same-origin')
  })
})
