import { describe, expect, it } from 'vitest'
import { monterSequences } from './sequence'
import { nettoyer } from './nettoyage'

function page(html: string): HTMLElement {
  const racine = document.createElement('div')
  racine.innerHTML = nettoyer(html)
  document.body.append(racine)
  return racine
}

const SEQUENCE = `<div class="seq" data-seq="arp" data-composant="sequence">
  <div class="seq-etape"><div class="seq-fig"><svg viewBox="0 0 10 10"><defs><marker id="m-arp-1"><path d="M0 0L10 5L0 10z"/></marker></defs>
    <line x1="0" y1="0" x2="5" y2="5" marker-end="url(#m-arp-1)"/></svg></div><p class="seq-cap"><b>Un</b> — premier</p></div>
  <div class="seq-etape"><div class="seq-fig"><svg viewBox="0 0 10 10"></svg></div><p class="seq-cap"><b>Deux</b> — second</p></div>
  <div class="seq-etape"><div class="seq-fig"><svg viewBox="0 0 10 10"></svg></div><p class="seq-cap"><b>Trois</b> — dernier</p></div>
</div>`

describe('séquences pas à pas', () => {
  it("montre une étape à la fois et avance avec les boutons", () => {
    const r = page(SEQUENCE)
    const demonter = monterSequences(r)
    const etapes = Array.from(r.querySelectorAll<HTMLElement>('.seq-etape'))
    const [prec, suiv] = Array.from(r.querySelectorAll<HTMLButtonElement>('.seq-ctl button'))
    expect(etapes.map((e) => e.hidden)).toEqual([false, true, true])
    expect(prec.disabled).toBe(true)
    expect(r.querySelector('.seq-num')!.textContent).toBe('Étape 1 sur 3')
    suiv.click()
    suiv.click()
    expect(etapes.map((e) => e.hidden)).toEqual([true, true, false])
    expect(suiv.disabled).toBe(true)
    expect(suiv.textContent).toBe('Terminé')
    prec.click()
    expect(etapes.map((e) => e.hidden)).toEqual([true, false, true])
    demonter()
    expect(r.querySelector('.seq-ctl')).toBeNull()
    expect(etapes.every((e) => !e.hidden)).toBe(true)
  })

  it('garde le dessin SVG et ses flèches après le nettoyage', () => {
    const r = page(SEQUENCE)
    expect(r.querySelector('marker#m-arp-1')).not.toBeNull()
    expect(r.querySelector('line')!.getAttribute('marker-end')).toBe('url(#m-arp-1)')
    expect(r.querySelector('.seq-cap b')!.textContent).toBe('Un')
  })

  it("laisse tranquille un bloc d'une seule étape", () => {
    const r = page('<div data-composant="sequence"><div class="seq-etape">seule</div></div>')
    monterSequences(r)
    expect(r.querySelector('.seq-ctl')).toBeNull()
  })
})
