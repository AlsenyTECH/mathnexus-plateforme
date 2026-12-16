/**
 * Lecteur d'expressions des graphiques (format 4) : « sqrt(x^2-4)/(x-3) », « a*sin(x) ».
 *
 * Même grammaire que le serveur (backend/contenus/paquet.py, analyser_expression) : + - * / ^, parenthèses,
 * nombres à point, sqrt ln exp sin cos tan abs, pi, e, et les variables permises. L'expression est lue caractère
 * par caractère et transformée en une fonction JavaScript faite de petites fonctions emboîtées : à aucun moment
 * le texte n'est exécuté (ni eval, ni new Function), donc un paquet ne peut pas faire tourner de code ici.
 */
export type Valeurs = Record<string, number>
export type Calcul = (v: Valeurs) => number

const FONCTIONS: Record<string, (x: number) => number> = {
  sqrt: Math.sqrt, ln: Math.log, exp: Math.exp, sin: Math.sin, cos: Math.cos, tan: Math.tan, abs: Math.abs,
}
const CONSTANTES: Record<string, number> = { pi: Math.PI, e: Math.E }
const JETON = /\s*(?:(\d+(?:\.\d+)?)|([a-z][a-z0-9_]*)|([-+*/^()]))/y

type Jeton = { sorte: 'n'; valeur: number } | { sorte: 'i' | 'o'; valeur: string }

export class ExpressionInvalide extends Error {}

function decouper(texte: string): Jeton[] {
  const jetons: Jeton[] = []
  let i = 0
  while (i < texte.length && texte.slice(i).trim() !== '') {
    JETON.lastIndex = i
    const m = JETON.exec(texte)
    if (!m) throw new ExpressionInvalide(`caractère inattendu « ${texte.slice(i).trim()[0]} »`)
    if (m[1] !== undefined) jetons.push({ sorte: 'n', valeur: Number(m[1]) })
    else if (m[2] !== undefined) jetons.push({ sorte: 'i', valeur: m[2] })
    else jetons.push({ sorte: 'o', valeur: m[3] })
    i = JETON.lastIndex
  }
  return jetons
}

/** Transforme le texte en fonction de calcul. Lève ExpressionInvalide si le texte n'est pas une expression. */
export function compiler(texte: string, variables: string[] = []): Calcul {
  if (typeof texte !== 'string' || !texte.trim() || texte.length > 200) throw new ExpressionInvalide('expression vide ou trop longue')
  const jetons = decouper(texte)
  let pos = 0
  const est = (valeur: string) => pos < jetons.length && jetons[pos].sorte === 'o' && jetons[pos].valeur === valeur

  function somme(prof: number): Calcul {
    if (prof > 40) throw new ExpressionInvalide('expression trop imbriquée')
    let gauche = produit(prof)
    while (est('+') || est('-')) {
      const plus = jetons[pos++].valeur === '+'
      const a = gauche, b = produit(prof)
      gauche = plus ? (v) => a(v) + b(v) : (v) => a(v) - b(v)
    }
    return gauche
  }
  function produit(prof: number): Calcul {
    let gauche = signe(prof)
    while (est('*') || est('/')) {
      const fois = jetons[pos++].valeur === '*'
      const a = gauche, b = signe(prof)
      gauche = fois ? (v) => a(v) * b(v) : (v) => a(v) / b(v)
    }
    return gauche
  }
  function signe(prof: number): Calcul {
    if (est('-')) { pos++; const a = signe(prof + 1); return (v) => -a(v) }
    if (est('+')) { pos++; return signe(prof + 1) }
    const base = atome(prof)
    if (est('^')) { pos++; const exposant = signe(prof + 1); return (v) => Math.pow(base(v), exposant(v)) }
    return base
  }
  function atome(prof: number): Calcul {
    const j = jetons[pos]
    if (!j) throw new ExpressionInvalide('expression incomplète')
    if (j.sorte === 'n') { pos++; const n = j.valeur; return () => n }
    if (j.sorte === 'i') {
      pos++
      const nom = j.valeur
      if (Object.prototype.hasOwnProperty.call(FONCTIONS, nom)) {
        if (!est('(')) throw new ExpressionInvalide(`« ${nom} » doit être suivi d'une parenthèse`)
        pos++
        const dedans = somme(prof + 1)
        if (!est(')')) throw new ExpressionInvalide('parenthèse non fermée')
        pos++
        const f = FONCTIONS[nom]
        return (v) => f(dedans(v))
      }
      if (variables.includes(nom)) return (v) => v[nom]
      if (Object.prototype.hasOwnProperty.call(CONSTANTES, nom)) { const c = CONSTANTES[nom]; return () => c }
      throw new ExpressionInvalide(`nom inconnu « ${nom} »`)
    }
    if (est('(')) {
      pos++
      const dedans = somme(prof + 1)
      if (!est(')')) throw new ExpressionInvalide('parenthèse non fermée')
      pos++
      return dedans
    }
    throw new ExpressionInvalide(`« ${j.valeur} » inattendu`)
  }

  const calcul = somme(0)
  if (pos !== jetons.length) throw new ExpressionInvalide(`« ${jetons[pos].valeur} » inattendu`)
  return calcul
}

/** Comme compiler, mais une expression illisible donne une fonction qui renvoie NaN (rien n'est dessiné). */
export function compilerOuRien(texte: string | undefined, variables: string[] = []): Calcul {
  try { return compiler(texte ?? '', variables) } catch { return () => NaN }
}
