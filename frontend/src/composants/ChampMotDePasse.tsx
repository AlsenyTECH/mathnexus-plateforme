/**
 * Lot 40 : le champ « mot de passe » de toute l'application. On peut l'afficher pour se relire (un élève qui tape
 * sur un petit clavier se trompe souvent), et `regles` coche en direct ce que le mot de passe respecte déjà.
 * Ces règles aident à écrire ; le serveur reste seul juge (longueur, mots de passe trop courants).
 */
import { useState, type InputHTMLAttributes } from 'react'

export function reglesMotDePasse(mdp: string): { texte: string; ok: boolean }[] {
  return [
    { texte: '8 caractères au moins', ok: mdp.length >= 8 },
    { texte: 'Au moins une lettre', ok: /\p{L}/u.test(mdp) },
  ]
}

export function ReglesMotDePasse({ mdp, id }: { mdp: string; id: string }) {
  return (
    <ul className="regles-mdp" id={id}>
      {reglesMotDePasse(mdp).map((r) => (
        <li key={r.texte} className={r.ok ? 'ok' : ''}>
          <span aria-hidden="true">{r.ok ? '✓' : '·'}</span> {r.texte}{r.ok && <span className="sr-only"> : c’est bon</span>}
        </li>
      ))}
    </ul>
  )
}

export function ChampMotDePasse(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [vu, setVu] = useState(false)
  return (
    <span className="champ-mdp">
      <input {...props} type={vu ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      <button type="button" aria-pressed={vu} aria-label={vu ? 'Cacher le mot de passe' : 'Afficher le mot de passe'} onClick={() => setVu(!vu)}>{vu ? 'Cacher' : 'Afficher'}</button>
    </span>
  )
}
