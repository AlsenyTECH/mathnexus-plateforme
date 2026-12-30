/**
 * Lot 48 : l'atelier Python d'un exercice (format 5, réponse « programme »).
 *
 * L'élève écrit, exécute autant qu'il veut (rien n'est envoyé), puis teste. Tous les essais réussis : la réponse part au
 * serveur, avec le programme. Après un premier test raté, il peut demander le corrigé : l'exercice reviendra en révision.
 * Tout ce qui vient de Python (affichage, erreurs) entre dans la page en texte, jamais en HTML.
 */
import { AtelierErreur, type ErreurPython, type Python, type Rapport } from './python'

export interface ReponseProgramme {
  type: 'programme'
  depart: string
  entrees: string[]
  cas: { nom: string; attendu: string; entrees?: string[]; appel?: string }[]
  exige: string[]
  interdit: string[]
}

function el<K extends keyof HTMLElementTagNameMap>(balise: K, classe = '', texte = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(balise)
  if (classe) e.className = classe
  if (texte) e.textContent = texte
  return e
}
function bouton(texte: string, classe: string, action: () => void): HTMLButtonElement {
  const b = el('button', classe, texte)
  b.type = 'button'
  b.addEventListener('click', action)
  return b
}

const MOTS: Record<string, string> = {
  SyntaxError: 'erreur d’écriture : Python ne comprend pas la ligne',
  IndentationError: 'erreur de décalage : regarde les espaces au début de la ligne',
  TabError: 'mélange de tabulations et d’espaces au début de la ligne',
  NameError: 'nom inconnu : variable jamais créée, ou mal écrite',
  UnboundLocalError: 'variable utilisée avant d’avoir une valeur',
  TypeError: 'mauvais type : par exemple un texte à la place d’un nombre',
  ValueError: 'bonne sorte de donnée, mais valeur impossible à utiliser',
  ZeroDivisionError: 'division par zéro',
  IndexError: 'position qui n’existe pas dans la liste',
  KeyError: 'clé qui n’existe pas dans le dictionnaire',
  AttributeError: 'cet objet n’a pas ce nom',
  EOFError: 'le programme demande une valeur de plus que celles qui sont tapées',
  ModuleNotFoundError: 'ce module n’existe pas dans cet atelier',
  RecursionError: 'la fonction s’appelle elle-même sans jamais s’arrêter',
}

export function direErreur(e: ErreurPython): HTMLElement {
  const bloc = el('div', 'prog-erreur')
  bloc.append(el('code', '', `${e.type}${e.message ? `: ${e.message}` : ''}`))
  const ligne = e.ligne ? `Ligne ${e.ligne} : ` : ''
  bloc.append(el('p', '', `${ligne}${MOTS[e.type] ?? 'lis le type de l’erreur, puis son message'}.`))
  return bloc
}

const nonLues = (n: number) => `Ton programme n’a pas lu toutes les valeurs : il en reste ${n}.`

export function direRapport(r: Rapport): HTMLElement {
  const bloc = el('div')
  const ok = r.cas.filter((c) => c.ok).length
  bloc.append(el('p', `prog-bilan ${r.reussi ? 'ok' : 'ko'}`, `${ok} essai${ok > 1 ? 's' : ''} sur ${r.cas.length} réussi${ok > 1 ? 's' : ''}`))
  if (r.consigne) bloc.append(el('p', 'prog-bilan ko', r.consigne))
  const liste = el('ul', 'prog-essais')
  for (const c of r.cas) {
    const li = el('li', c.ok ? 'ok' : 'ko')
    li.append(el('strong', '', `${c.ok ? 'Réussi' : 'Raté'} : ${c.nom}`))
    if (!c.ok) {
      li.append(el('div', '', `Attendu : ${c.attendu}`))
      if (c.erreur) li.append(direErreur(c.erreur))
      else {
        li.append(el('div', '', `Obtenu : ${c.obtenu.trim().replace(/\n/g, ' puis ') || 'rien'}`))
        if (c.reste) li.append(el('div', '', nonLues(c.reste)))
      }
    }
    liste.append(li)
  }
  bloc.append(liste)
  return bloc
}

/** Les guillemets et tirets « typographiques » que les téléphones mettent tout seuls : Python ne les comprend pas. */
export const redresser = (t: string) => t.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/—/g, '--').replace(/\u00a0/g, ' ')

/** Ajoute (sens 1) ou retire (sens -1) quatre espaces devant chaque ligne touchée par la sélection. */
export function decaler(texte: string, debut: number, fin: number, sens: 1 | -1): { texte: string; debut: number; fin: number } {
  const a = texte.lastIndexOf('\n', debut - 1) + 1
  const suivante = texte.indexOf('\n', Math.max(debut, fin - 1))
  const b = suivante < 0 ? texte.length : suivante
  const avant = texte.slice(a, b).split('\n')
  const apres = avant.map((l) => (sens > 0 ? `    ${l}` : l.replace(/^ {1,4}/, '')))
  const premier = apres[0].length - avant[0].length
  const total = apres.join('\n').length - (b - a)
  return { texte: texte.slice(0, a) + apres.join('\n') + texte.slice(b), debut: Math.max(a, debut + premier), fin: Math.max(a, fin + total) }
}

function lire(cle: string): string | null { try { return localStorage.getItem(cle) } catch { return null } }
function garder(cle: string, v: string | null): void {
  try { if (v === null) localStorage.removeItem(cle); else localStorage.setItem(cle, v) } catch { /* stockage fermé : tant pis */ }
}

/** Une zone de code avec ses numéros de ligne : les messages d'erreur de Python citent la ligne. */
function editeur(valeur: string, surChange: (v: string) => void): { bloc: HTMLElement; zone: HTMLTextAreaElement; poser: (v: string) => void; decalage: (sens: 1 | -1) => void } {
  const bloc = el('div', 'prog-editeur')
  const numeros = el('pre', 'prog-numeros')
  numeros.setAttribute('aria-hidden', 'true')
  const zone = el('textarea', 'prog-code')
  zone.setAttribute('aria-label', 'Ton programme Python. Tab ajoute quatre espaces ; Échap puis Tab pour sortir.')
  zone.spellcheck = false
  zone.wrap = 'off'
  zone.setAttribute('autocapitalize', 'off')
  zone.setAttribute('autocorrect', 'off')
  zone.autocomplete = 'off'
  zone.maxLength = 20_000
  const suivre = () => {
    const n = zone.value.split('\n').length
    zone.rows = Math.min(Math.max(n + 1, 6), 24)
    numeros.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n')
    numeros.scrollTop = zone.scrollTop
  }
  const change = () => { suivre(); surChange(zone.value) }
  const inserer = (texte: string) => {
    // execCommand garde « Annuler » (Ctrl+Z) ; setRangeText est la solution de repli.
    if (!document.execCommand?.('insertText', false, texte)) { zone.setRangeText(texte, zone.selectionStart, zone.selectionEnd, 'end'); change() }
  }
  const decalage = (sens: 1 | -1) => {
    const d = decaler(zone.value, zone.selectionStart, zone.selectionEnd, sens)
    zone.value = d.texte
    zone.setSelectionRange(d.debut, d.fin)
    zone.focus()
    change()
  }
  let sortir = false
  zone.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { sortir = true; return }
    if (e.key === 'Tab' && !sortir) {
      e.preventDefault()
      if (e.shiftKey || zone.selectionStart !== zone.selectionEnd) decalage(e.shiftKey ? -1 : 1)
      else inserer('    ')
    }
    if (e.key !== 'Shift') sortir = false
  })
  zone.addEventListener('beforeinput', (e) => {
    // « beforeinput » plutôt que la touche Entrée : les claviers de téléphone n'annoncent pas toujours leurs touches.
    if (e.inputType === 'insertLineBreak') {
      const ligne = zone.value.slice(zone.value.lastIndexOf('\n', zone.selectionStart - 1) + 1, zone.selectionStart)
      const retrait = (ligne.match(/^ */)?.[0] ?? '') + (/:\s*$/.test(ligne) ? '    ' : '')
      if (retrait) { e.preventDefault(); inserer(`\n${retrait}`) }
    } else if (e.inputType === 'insertText' && e.data && redresser(e.data) !== e.data) {
      e.preventDefault()
      inserer(redresser(e.data))
    }
  })
  zone.addEventListener('input', change)
  zone.addEventListener('scroll', () => { numeros.scrollTop = zone.scrollTop })
  bloc.append(numeros, zone)
  const poser = (v: string) => { zone.value = v; suivre() }
  poser(valeur)
  return { bloc, zone, poser, decalage }
}

/**
 * Monte l'atelier dans `hote`. `envoyer` enregistre la réponse (renvoie une promesse) ; sans lui (aperçu admin), on peut
 * exécuter et tester, rien n'est enregistré et le corrigé est affiché à côté.
 */
export function monterProgramme(hote: HTMLElement, options: {
  reponse: ReponseProgramme
  python: Python
  /** Où garder le brouillon sur cet appareil ; propre au compte et à l'exercice. */
  cleBrouillon: string
  /** Le dernier programme envoyé (autre appareil), s'il n'y a pas de brouillon ici. */
  dernier?: string
  envoyer: ((corps: { reussie: boolean; code: string; essais: number }) => Promise<unknown>) | null
}): () => void {
  const { reponse: r, python, cleBrouillon, envoyer } = options
  let actif = true
  let essais = 0
  hote.classList.add('programme')

  const ed = editeur(lire(cleBrouillon) ?? (options.dernier || r.depart), (v) => garder(cleBrouillon, v))
  const outils = el('div', 'prog-outils')
  outils.append(
    bouton('Décaler →', 'prog-outil', () => ed.decalage(1)),
    bouton('← Reculer', 'prog-outil', () => ed.decalage(-1)),
    bouton('Recommencer', 'prog-outil', () => {
      if (ed.zone.value !== r.depart && !window.confirm('Effacer ton programme et revenir au code de départ ?')) return
      ed.poser(r.depart)
      garder(cleBrouillon, null)
      resultat.replaceChildren()
    }),
  )

  const clavier = el('textarea', 'prog-code')
  const clavierUtile = r.entrees.length > 0 || r.cas.some((c) => c.entrees?.length)
  const etiquette = el('label', 'prog-clavier', 'Ce que tu tapes au clavier, une valeur par ligne')
  clavier.value = r.entrees.join('\n')
  clavier.rows = Math.min(Math.max(2, r.entrees.length), 8)
  clavier.spellcheck = false
  etiquette.append(clavier)
  const entrees = () => (clavierUtile && clavier.value !== '' ? clavier.value.replace(/\n+$/, '').split('\n') : [])

  const etat = el('span', 'prog-etat')
  etat.setAttribute('role', 'status')
  const resultat = el('div', 'prog-resultat')
  resultat.setAttribute('role', 'region')
  resultat.setAttribute('aria-live', 'polite')
  resultat.setAttribute('aria-label', 'Résultat')
  const executer = bouton('Exécuter', 'btn ghost', () => {
    lancer(python.jouer(ed.zone.value, entrees(), dire), (s) => {
      resultat.append(el('p', 'lab', 'L’écran'), el('pre', 'prog-ecran', s.ecran || '(rien)'))
      if (s.coupe) resultat.append(el('p', 'prog-note', 'La suite de l’affichage est coupée.'))
      if (s.erreur) resultat.append(direErreur(s.erreur))
      else if (s.reste) resultat.append(el('p', 'prog-note', nonLues(s.reste)))
    })
  })
  const tester = bouton('Tester', 'btn', () => {
    const code = ed.zone.value
    lancer(python.tester(code, r, dire), async (rapport) => {
      essais += 1
      resultat.append(direRapport(rapport))
      if (rapport.reussi) {
        if (envoyer) await enregistrer({ reussie: true, code, essais })
        else resultat.append(el('p', 'prog-note', 'Aperçu : rien n’est enregistré.'))
      } else if (envoyer) corrige.hidden = false
    })
  })
  const corrige = bouton('Voir le corrigé', 'btn-lien', () => {
    if (!window.confirm('Voir le corrigé maintenant ? L’exercice reviendra demain dans tes révisions.')) return
    corrige.disabled = true
    void enregistrer({ reussie: false, code: ed.zone.value, essais }).finally(() => { corrige.disabled = false })
  })
  corrige.hidden = true

  function dire(texte: string): void { if (actif) etat.textContent = texte }

  async function enregistrer(corps: { reussie: boolean; code: string; essais: number }): Promise<void> {
    dire('Enregistrement…')
    try { await envoyer?.(corps) } finally { dire('') }
  }

  function lancer<T>(travail: Promise<T>, montrer: (v: T) => void | Promise<void>): void {
    executer.disabled = tester.disabled = true
    travail.then(async (v) => {
      if (!actif) return
      dire('')
      resultat.replaceChildren()
      await montrer(v)
    }).catch((e) => {
      if (!actif) return
      dire('')
      resultat.replaceChildren(el('p', 'prog-bilan ko', e instanceof AtelierErreur ? e.message : 'L’atelier s’est arrêté. Réessaie.'))
    }).finally(() => { executer.disabled = tester.disabled = false })
  }

  const barre = el('div', 'prog-barre')
  barre.append(executer, tester, etat)
  hote.append(ed.bloc, outils)
  if (clavierUtile) hote.append(etiquette)
  hote.append(barre, el('p', 'prog-note', 'La première fois, Python se charge (environ 6\u00a0Mo).'), resultat, corrige)
  return () => { actif = false }
}
