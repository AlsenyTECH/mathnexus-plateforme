/** Les tracés du logo MathNexus (lot 23), partagés par le composant (Logo.tsx) et les fichiers public/logo.svg,
 *  public/favicon.svg. */
export const LOGO = {
  viewBox: '0 0 112 124',
  bleu: '#0e6293',
  centre: [56, 61] as const,
  /** [rx, ry, angle en degrés] : l'orbite verticale, puis les deux orbites inclinées. */
  orbites: [[20, 57, 0], [56, 20, -32], [56, 20, 32]] as const,
  electron: [10.1, 44.8] as const,
  ecusson: 'M56 33.5 76 53V94L56 104.5 36 94V53Z',
  tete: [56, 57.5, 10.5] as const,
  pageGauche: 'M38.6 70C45.6 69 51.2 70.6 54.8 74.6V97.4C50.8 93.6 45.4 92.6 38.6 93.6Z',
  pageDroite: 'M73.4 70C66.4 69 60.8 70.6 57.2 74.6V97.4C61.2 93.6 66.6 92.6 73.4 93.6Z',
  degrade: ['#3fd6ff', '#1a7cff'] as const,
}

/** Le texte du fichier public/logo.svg (et de favicon.svg) : le même symbole, sur une tuile blanche arrondie. */
export function logoEnTexte(): string {
  const [cx, cy] = LOGO.centre
  const orbites = LOGO.orbites.map(([rx, ry, angle]) =>
    `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"${angle ? ` transform="rotate(${angle} ${cx} ${cy})"` : ''}/>`).join('')
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-14 -8 140 140">'
    + '<rect x="-14" y="-8" width="140" height="140" rx="30" fill="#fff"/>'
    + `<defs><linearGradient id="p" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${LOGO.degrade[0]}"/><stop offset="1" stop-color="${LOGO.degrade[1]}"/></linearGradient></defs>`
    + `<g fill="none" stroke="${LOGO.bleu}" stroke-width="3.6" stroke-linejoin="round">${orbites}`
    + `<circle cx="${LOGO.electron[0]}" cy="${LOGO.electron[1]}" r="3.6" fill="#fff"/><path d="${LOGO.ecusson}" fill="#fff"/></g>`
    + `<circle cx="${LOGO.tete[0]}" cy="${LOGO.tete[1]}" r="${LOGO.tete[2]}" fill="${LOGO.bleu}"/>`
    + `<path d="${LOGO.pageGauche}" fill="url(#p)"/><path d="${LOGO.pageDroite}" fill="url(#p)"/></svg>\n`
}
