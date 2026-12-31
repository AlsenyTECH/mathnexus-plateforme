/** Messages d'une conversation : code et formules mis en forme, jamais de HTML ; le zéro vient de la police du texte. */
import { readdirSync, readFileSync } from 'node:fs'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { decouper, TexteMessage } from '../lecteur/TexteMessage'

describe('le texte d’un message', () => {
  it('sépare le texte, le code dans la phrase et les blocs', () => {
    expect(decouper('Dans `for i in range(1, 4):`, lis :\n\n```python\nfor n in [12, 8]:\n    print(n)\n```\n\nVoilà.')).toEqual([
      { type: 'texte', texte: 'Dans ' }, { type: 'code', texte: 'for i in range(1, 4):' }, { type: 'texte', texte: ', lis :' },
      { type: 'bloc', texte: 'for n in [12, 8]:\n    print(n)' }, { type: 'texte', texte: 'Voilà.' },
    ])
  })
  it('laisse un accent grave seul et un bloc jamais fermé tels quels', () => {
    expect(decouper('un ` seul')).toEqual([{ type: 'texte', texte: 'un ` seul' }])
    expect(decouper('```\nx = 1').map((m) => m.texte).join('')).toBe('```\nx = 1')
  })
  it('met les formules en forme, sauf dans le code, et n’insère aucun HTML', () => {
    const { container } = render(<TexteMessage texte={'$x^2$ puis `echo $A $B` <img src=x>\n```\n<script>alert(1)</script>\n```'} />)
    expect(container.querySelectorAll('.katex')).toHaveLength(1)
    expect(container.querySelector('code')!.textContent).toBe('echo $A $B')
    expect(container.querySelector('pre')!.textContent).toBe('<script>alert(1)</script>')
    expect(container.querySelector('img, script')).toBeNull()
  })
})

it('la police du texte est d’un seul tenant : aucun caractère servi par un fichier à part', () => {
  const css = readFileSync('src/style/theme.css', 'utf8')
  expect(css).not.toContain('unicode-range')
  for (const [, nom] of css.matchAll(/url\(\/fonts\/([^)]+)\)/g)) expect(readdirSync('public/fonts')).toContain(nom)
})
