/** Lot 29 : atelier de géométrie — le modèle (outils), la vérification et la vue. */
import { describe, expect, it, vi } from 'vitest'
import { Atelier, dessinerConstruction, monterConstruction, verifier, type DonneesConstruction, type Objet } from '../lecteur/construction'

const base: DonneesConstruction = {
  titre: 'La médiatrice de [AB]', consigne: '<p>Construis la médiatrice.</p><script>alert(1)</script>', fenetre: [0, 10, 0, 8], grille: true, tolerance: 0.15,
  outils: ['point', 'segment', 'droite', 'milieu', 'perpendiculaire', 'parallele', 'cercle', 'angle'],
  donnes: [{ type: 'point', nom: 'A', x: 2, y: 3 }, { type: 'point', nom: 'B', x: 8, y: 3 }, { type: 'point', nom: 'C', x: 4, y: 6 }, { type: 'segment', de: 'A', a: 'B' }],
  attendus: [{ type: 'milieu', de: 'A', a: 'B' }, { type: 'mediatrice', de: 'A', a: 'B' }],
}
const avec = (attendus: DonneesConstruction['attendus']): DonneesConstruction => ({ ...base, attendus })
const oks = (d: DonneesConstruction, a: Atelier) => verifier(d, a.objets).map((r) => r.ok)

describe('outils de l’atelier', () => {
  it('milieu puis équerre : la médiatrice est trouvée', () => {
    const a = new Atelier(base)
    expect(oks(base, a)).toEqual([false, false])
    a.choisir('milieu'); a.toucher([2.1, 3.1]); a.toucher([7.9, 2.9])   // accroche A et B
    expect(oks(base, a)).toEqual([true, false])
    a.choisir('perpendiculaire'); a.toucher([6, 3.1]); a.toucher([5, 3])   // le segment [AB], puis le milieu
    expect(oks(base, a)).toEqual([true, true])
  })
  it('une droite penchée ou à côté du milieu n’est pas la médiatrice', () => {
    const a = new Atelier(base)
    a.choisir('droite'); a.toucher([5, 3]); a.toucher([6, 7])   // passe par le milieu mais pas perpendiculaire
    a.toucher([6, 0]); a.toucher([6, 7])                          // perpendiculaire mais pas au milieu
    expect(oks(avec([{ type: 'mediatrice', de: 'A', a: 'B' }]), a)).toEqual([false])
  })
  it('segment de longueur donnée, compas avec un rayon, parallèle, angle', () => {
    const d = avec([{ type: 'segment', de: 'A', longueur: 5 }, { type: 'cercle', centre: 'A', rayon: 3 },
      { type: 'parallele', a: ['A', 'B'], par: 'C' }, { type: 'angle', sommet: 'A', cote: 'B', mesure: 60 }])
    const a = new Atelier(d)
    a.choisir('segment'); a.longueur = 5; a.toucher([2, 3]); a.toucher([2, 4])   // 5 unités vers le haut
    a.choisir('cercle'); a.longueur = 3; a.toucher([2, 3])
    a.choisir('parallele'); a.toucher([5, 3]); a.toucher([4, 6])
    expect(oks(d, a)).toEqual([true, true, true, false])
    a.choisir('angle'); a.angle = 60; a.toucher([2, 3]); a.toucher([8, 3])
    expect(oks(d, a)).toEqual([true, true, true, true])
    a.angle = 45
    const b = new Atelier(d); b.choisir('angle'); b.angle = 45; b.toucher([2, 3]); b.toucher([8, 3])
    expect(oks(d, b)[3]).toBe(false)   // 45° n'est pas 60°
  })
  it('triangle 3-4-5 tracé au segment', () => {
    const d = avec([{ type: 'triangle', cotes: [3, 4, 5] }])
    const a = new Atelier(d)
    a.choisir('segment'); a.toucher([1, 1]); a.toucher([5, 1]); a.toucher([5, 1]); a.toucher([5, 4]); a.toucher([5, 4]); a.toucher([1, 1])
    expect(oks(d, a)).toEqual([true])
    expect(verifier(d, new Atelier(d).objets)[0].ok).toBe(false)   // les objets donnés seuls ne suffisent pas
  })
  it('annuler retire le dernier tracé, recommencer rend la figure de départ', () => {
    const a = new Atelier(base), depart = a.objets.length
    a.choisir('point'); a.toucher([1.2, 1.3])
    expect(a.objets[a.objets.length - 1]).toMatchObject({ type: 'point', p: [1, 1.5] })   // ramené au demi-carreau
    a.choisir('cercle'); a.toucher([2, 3]); a.toucher([4, 3])
    a.annuler(); expect(a.objets.some((o) => o.type === 'cercle')).toBe(false)
    a.recommencer(); expect(a.objets.length).toBe(depart); expect(a.peutAnnuler()).toBe(false)
  })
  it('ce qui est donné ne compte pas comme tracé par l’élève', () => {
    const d = avec([{ type: 'segment', de: 'A', longueur: 6 }])   // [AB] mesure 6 mais il est donné
    expect(verifier(d, new Atelier(d).objets)[0].ok).toBe(false)
  })
})

describe('vue de l’atelier', () => {
  it('même échelle sur les deux axes, noms échappés, consigne nettoyée', () => {
    const objets: Objet[] = [{ type: 'point', p: [2, 3], nom: 'A&', donne: true }, { type: 'cercle', c: [2, 3], r: 1 }]
    const { svg, hauteur } = dessinerConstruction(base, objets)
    expect(hauteur).toBe(512)   // 8 unités × 64 px
    expect(svg).toContain('r="64"'); expect(svg).not.toContain('A&')
    const hote = document.createElement('div')
    monterConstruction(hote, base)
    expect(hote.querySelector('script')).toBeNull()
    expect(hote.querySelectorAll('.construction-outil').length).toBe(8)
    expect(hote.querySelector('[aria-pressed="true"]')?.textContent).toBe('Point')
  })
  it('« Vérifier » dit ce qui manque ; l’exercice reçoit le verdict', () => {
    const verdict = vi.fn(), hote = document.createElement('div')
    monterConstruction(hote, base, verdict)
    const bouton = (texte: string) => Array.from(hote.querySelectorAll('button')).find((b) => b.textContent?.startsWith(texte))!
    bouton('Vérifier').click()
    expect(hote.textContent).toContain('Manque : Le milieu de [AB]'); expect(verdict).not.toHaveBeenCalled()
    bouton('Je n’y arrive pas').click()
    expect(verdict).toHaveBeenCalledWith(false)
  })
})
