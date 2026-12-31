/** La fiche du hibou et les règles : les promesses faites aux familles sont écrites, et on y arrive depuis la leçon. */
import { readFileSync } from 'node:fs'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { Conditions } from '../pages/Conditions'
import { FicheHibou } from '../pages/FicheHibou'

const texte = (page: React.ReactElement) => render(<MemoryRouter>{page}</MemoryRouter>).container.textContent!

it('la fiche dit que c’est une IA, qu’elle se trompe, et quoi faire en cas de danger', () => {
  const t = texte(<FicheHibou />)
  for (const mot of ['intelligence artificielle', 'peut se tromper', 'mot de passe', 'adulte en qui tu as confiance', 'accord écrit']) expect(t).toContain(mot)
  expect(screen.getByRole('link', { name: 'les règles de MathNexus' })).toHaveAttribute('href', '/conditions')
})

it('les règles nomment l’entreprise, ce qui part, l’accord des parents et la CDP', () => {
  const t = texte(<Conditions />)
  for (const mot of ['Anthropic', 'ta dernière réponse', '30 jours', 'Si tu as moins de 18 ans', 'retirer à tout moment', 'n° 2008-12', 'CDP']) expect(t).toContain(mot)
  expect(screen.getByRole('link', { name: 'comment bien l’utiliser' })).toHaveAttribute('href', '/guide-hibou')
})

it('l’adresse de la fiche n’est pas celle d’un dossier de public/', () => {
  expect(readFileSync('src/App.tsx', 'utf8')).toContain('path="/guide-hibou"')
})
