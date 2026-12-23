import { describe, expect, it, vi } from 'vitest'
import { compiler, ExpressionInvalide } from '../lecteur/expression'
import { dessiner, ecrire, graduations, lectures, morceaux, monterGraphique, type DonneesGraphique } from '../lecteur/graphique'
import { afficherExercice, type EtatExercice } from '../lecteur/exercice'

const rendre = () => {}

describe('expressions des graphiques', () => {
  it('calcule comme attendu', () => {
    expect(compiler('sqrt(x^2-4)/(x-3)', ['x'])({ x: 4 })).toBeCloseTo(Math.sqrt(12))
    expect(compiler('-x^2', ['x'])({ x: 3 })).toBe(-9)
    expect(compiler('2^-1')({})).toBe(0.5)
    expect(compiler('a*sin(pi/2)+e^0', ['a'])({ a: 3 })).toBeCloseTo(4)
    expect(compiler('ln(x)', ['x'])({ x: -1 })).toBeNaN()
  })
  it.each(['2x', 'alert(1)', 'x.constructor', 'window', 'x;1', 'sin x', '1+', '(x', 'constructor', '__proto__', 'toString(x)'])(
    'refuse « %s » : jamais de code', (texte) => { expect(() => compiler(texte, ['x'])).toThrow(ExpressionInvalide) })
})

describe('graphique', () => {
  const d: DonneesGraphique = {
    titre: 'Où f existe-t-elle ?', fenetre: [-7, 9, -6, 8],
    curseurs: [{ nom: 't', min: -6.5, max: 8.5, pas: 0.05, init: 4.5, etiquette: 'x' }],
    courbes: [{ expr: 'sqrt(x^2-4)/(x-3)', couleur: 'bleu' }],
    droites: [{ x: '3', couleur: 'rouge', pointille: true, etiquette: 'x = 3 <b>' }],
    zones: [{ de: -2, a: 2, sorte: 'interdit' }],
    points: [{ x: 't', y: 'sqrt(t^2-4)/(t-3)', couleur: 'rouge' }],
    lectures: [{ etiquette: 'f(x)', expr: 'sqrt(t^2-4)/(t-3)' }],
  }
  it('gradue rond et écrit à la française', () => {
    expect(graduations(-7, 9)).toEqual([-6, -4, -2, 0, 2, 4, 6, 8])
    expect(ecrire(2.5)).toBe('2,5'); expect(ecrire(-3)).toBe('−3'); expect(ecrire(Infinity)).toBe('+∞'); expect(ecrire(NaN)).toBe('n’existe pas')
  })
  it('lève le crayon là où la fonction n’existe pas et à l’asymptote', () => {
    const f = (x: number) => Math.sqrt(x * x - 4) / (x - 3)
    const parts = morceaux(f, d.fenetre)
    expect(parts.length).toBe(3)   // x ≤ −2 ; 2 ≤ x < 3 ; x > 3
    expect(parts[0][parts[0].length - 1][0]).toBeLessThanOrEqual(-2)
    expect(parts[1][0][0]).toBeGreaterThanOrEqual(2)
  })
  it('dessine courbe, zone, droite, point et échappe les étiquettes', () => {
    const svg = dessiner(d, { t: 4.5 })
    expect(svg.match(/<polyline/g)?.length).toBe(3)
    expect(svg).toContain('g-interdit'); expect(svg).toContain('stroke-dasharray'); expect(svg).toContain('x = 3 &lt;b&gt;')
    expect(svg).not.toContain('<b>'); expect(svg).toContain('class="g-point"')
    expect(dessiner(d, { t: 0 })).toContain('g-absent')   // hors du domaine : rond vide
    expect(lectures(d, { t: 0 })).toBe('x = 0 · f(x) = n’existe pas')
  })
  it('le curseur redessine et met la lecture à jour', () => {
    const hote = document.createElement('div')
    monterGraphique(hote, d)
    expect(hote.querySelector('svg')?.getAttribute('aria-label')).toBe('Où f existe-t-elle ?')
    const curseur = hote.querySelector('input')!
    curseur.value = '5'
    curseur.dispatchEvent(new Event('input'))
    expect(hote.querySelector('.graphique-lecture')?.textContent).toBe('x = 5 · f(x) = 2,291')
  })
})

describe('exercice suivi', () => {
  const choix: EtatExercice = {
    cle: 'c', titre: 'Domaine', enonce: '<p>Quel domaine ?</p><img src=x onerror=alert(1)>', niveau: 1, savoir_faire: '', source: 'Bac 2025',
    figure: '', nombre_indices: 1, reponse: { type: 'choix', choix: ['A', 'B'] }, repondu: false,
  }
  const corrige: EtatExercice = { ...choix, repondu: true, juste: false, donnee: 1, bonne: 0, retours: ['', '<p>Tu as oublié la racine.</p>'], correction: '<p>La correction.</p>' }
  const actions = () => ({
    envoyer: vi.fn().mockResolvedValue(corrige),
    indice: vi.fn().mockResolvedValue({ indice: '<p>Deux conditions.</p>', reste: 0 }),
    evaluer: vi.fn(),
  })

  it('ne montre aucune correction avant la réponse, puis le retour du choix fait', async () => {
    const hote = document.createElement('div'), a = actions()
    afficherExercice(hote, choix, {}, rendre, a)
    expect(hote.textContent).toContain('Bac 2025'); expect(hote.textContent).not.toContain('correction')
    expect(hote.querySelector('img')?.getAttribute('onerror')).toBeNull()   // HTML du paquet nettoyé
    const valider = Array.from(hote.querySelectorAll('button')).find((b) => b.textContent === 'Valider ma réponse')!
    expect(valider.disabled).toBe(true)   // il faut choisir d'abord
    hote.querySelectorAll<HTMLButtonElement>('.exercice-option')[1].click()
    hote.querySelector<HTMLButtonElement>('.btn-lien')!.click()
    await vi.waitFor(() => expect(hote.textContent).toContain('Deux conditions.'))
    valider.click()
    await vi.waitFor(() => expect(hote.querySelector('[role="status"]')?.textContent).toContain('Presque !'))
    expect(hote.querySelector('.humeur-encourage')).toBeTruthy()   // lot 40 : le hibou encourage
    expect(a.envoyer).toHaveBeenCalledWith({ choix: 1, indices_vus: 1 })
    expect(hote.textContent).toContain('Tu as oublié la racine.'); expect(hote.textContent).toContain('La correction.')
    expect(hote.querySelector('.exercice-option.bonne')?.textContent).toContain('A')
    Array.from(hote.querySelectorAll('button')).find((b) => b.textContent === 'Refaire cet exercice')!.click()
    expect(hote.textContent).not.toContain('La correction.')
  })

  it('rédaction : barème après « J’ai fini », puis auto-évaluation', async () => {
    const redaction: EtatExercice = { ...choix, reponse: { type: 'redaction' }, nombre_indices: 0 }
    const apres: EtatExercice = { ...redaction, repondu: true, juste: null, auto: null, bareme: [{ intitule: 'La condition est écrite', points: 0.5 }], correction: '<p>Corrigé.</p>' }
    const a = { envoyer: vi.fn().mockResolvedValue(apres), indice: vi.fn(), evaluer: vi.fn().mockResolvedValue({ ...apres, auto: 'partie', juste: false }) }
    const hote = document.createElement('div')
    afficherExercice(hote, redaction, {}, rendre, a)
    expect(hote.textContent).not.toContain('La condition est écrite')
    Array.from(hote.querySelectorAll('button')).find((b) => b.textContent?.startsWith('J’ai fini'))!.click()
    await vi.waitFor(() => expect(hote.textContent).toContain('La condition est écrite'))
    expect(a.envoyer).toHaveBeenCalledWith({ fait: true, indices_vus: 0 })
    Array.from(hote.querySelectorAll('button')).find((b) => b.textContent === 'En partie')!.click()
    await vi.waitFor(() => expect(hote.textContent).toContain('Tu avances.'))
    expect(a.evaluer).toHaveBeenCalledWith('partie')
  })

  it('nombre : envoie la saisie telle quelle (le serveur lit la virgule)', async () => {
    const nombre: EtatExercice = { ...choix, reponse: { type: 'nombre', unite: 'cm' }, nombre_indices: 0 }
    const a = { envoyer: vi.fn().mockResolvedValue({ ...nombre, repondu: true, juste: true, donnee: 2.5, valeur: 2.5, correction: '<p>ok</p>' }), indice: vi.fn(), evaluer: vi.fn() }
    const hote = document.createElement('div')
    afficherExercice(hote, nombre, {}, rendre, a)
    hote.querySelector('input')!.value = '2,5'
    Array.from(hote.querySelectorAll('button')).find((b) => b.textContent === 'Valider ma réponse')!.click()
    await vi.waitFor(() => expect(hote.querySelector('[role="status"]')?.textContent).toContain('Oui, bravo !'))
    expect(hote.querySelector('.humeur-jubile')).toBeTruthy()
    expect(a.envoyer).toHaveBeenCalledWith({ nombre: '2,5', indices_vus: 0 })
    expect(hote.textContent).toContain('Réponse attendue : 2,5 cm')
  })

  it('aperçu admin : tout est montré, rien ne s’envoie', () => {
    const hote = document.createElement('div')
    afficherExercice(hote, corrige, {}, rendre, null)
    expect(hote.textContent).toContain('La correction.'); expect(hote.textContent).toContain('Tu as oublié la racine.')
    expect(hote.querySelector('button')).toBeNull()
  })
})
