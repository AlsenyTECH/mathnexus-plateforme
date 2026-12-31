import { TexteMath } from './TexteMath'

type Morceau = { type: 'texte' | 'code' | 'bloc'; texte: string }

/** Coupe un message en texte, `code` dans la phrase et blocs de code entre ``` et ```. */
export function decouper(message: string): Morceau[] {
  const morceaux: Morceau[] = []
  const ajouter = (type: Morceau['type'], texte: string) => { if (texte) morceaux.push({ type, texte }) }
  let fin = 0
  // Un bloc (le mot après les ``` est le langage, on ne le montre pas), ou un `code` qui tient sur une ligne.
  for (const m of message.matchAll(/\n*```[^\n`]*\n([\s\S]*?)\n?[ \t]*```\n*|`([^`\n]+)`/g)) {
    ajouter('texte', message.slice(fin, m.index))
    if (m[1] !== undefined) ajouter('bloc', m[1])
    else ajouter('code', m[2])
    fin = m.index + m[0].length
  }
  ajouter('texte', message.slice(fin))
  return morceaux
}

/**
 * Le message d'une conversation (élève, prof ou hibou) : formules et code mis en forme, le reste en texte simple.
 * Tout passe par React comme du texte : un message ne peut pas apporter de HTML. Un « $ » dans du code reste un « $ ».
 */
export function TexteMessage({ texte }: { texte: string }) {
  return decouper(texte).map((m, i) => (
    m.type === 'bloc' ? <pre key={i} tabIndex={0}><code>{m.texte}</code></pre>
      : m.type === 'code' ? <code key={i}>{m.texte}</code>
        : <TexteMath key={i} texte={m.texte} />
  ))
}
