import { useEffect, useRef } from 'react'
import { rendreFormules } from './maths'

/**
 * Un texte d'une ligne écrit par un prof (question éclair, choix, titre) : inséré comme texte, jamais comme HTML ;
 * KaTeX met en forme les formules entre $ … $ ou \\( … \\).
 */
export function TexteMath({ texte }: { texte: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (ref.current) {
      ref.current.textContent = texte
      rendreFormules(ref.current, { dollars: true })
    }
  }, [texte])
  return <span ref={ref} />
}
