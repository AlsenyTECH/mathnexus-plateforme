import { describe, expect, it } from 'vitest'
import { messageRappel } from '../utilitaires'

describe('lot 6 : rappels', () => {
  it('message WhatsApp de rappel d’un devoir', () => {
    const m = messageRappel('Série 2', '2026-12-10T18:00:00Z', 'https://app.mathnexus.net/classe/g/devoirs/d')
    expect(m).toMatch(/^Rappel : « Série 2 » est à rendre avant le /)
    expect(m).toContain('https://app.mathnexus.net/classe/g/devoirs/d')
  })
})
