import { Link, useSearchParams } from 'react-router-dom'

const CODE = /^[A-Z0-9-]{4,40}$/

/**
 * Lot 2 : la fiche d'une page pour les élèves et les parents (publique, imprimable).
 * /guide?code=XXXX y ajoute le code de la classe (seulement s'il a la forme d'un code : rien d'autre n'est affiché).
 */
export function Guide() {
  const [params] = useSearchParams()
  const brut = (params.get('code') ?? '').toUpperCase()
  const code = CODE.test(brut) ? brut : ''
  const lien = `/inscription${code ? `?code=${encodeURIComponent(code)}` : ''}`
  return (
    <main className="guide">
      <div className="guide-tete">
        <span className="logo-mn" aria-hidden="true">Mn</span>
        <div>
          <h1>MathNexus — mode d'emploi</h1>
          <p className="discret">Pour les élèves et leurs parents · https://app.mathnexus.net</p>
        </div>
        <button type="button" className="btn ghost petit pas-imprime" onClick={() => window.print()}>Imprimer</button>
      </div>

      <section>
        <h2>1. S’inscrire</h2>
        <ol>
          <li>Ouvre <Link to={lien}>app.mathnexus.net/inscription</Link> sur ton téléphone.</li>
          <li>Indique ton prénom, ton nom et ton numéro de téléphone (il sert d’identifiant).</li>
          <li>Si tu as moins de 18 ans, indique le téléphone d’un parent : c’est obligatoire.</li>
          <li>Saisis le code de ta classe{code && <> : <strong className="code-classe">{code}</strong></>}.</li>
          <li>Choisis un mot de passe d’au moins 8 caractères. Ton prof valide ensuite ton compte.</li>
        </ol>
      </section>

      <section>
        <h2>2. Rendre un devoir</h2>
        <ol>
          <li>Connecte-toi : tes devoirs sont en haut de la page de ta classe, avec leur date limite.</li>
          <li>Ouvre le devoir, écris ta réponse ou ajoute des photos de ta copie (une photo par page, bien éclairée).</li>
          <li>Appuie sur « Envoyer » : le prof voit ta copie. Un devoir chronométré démarre quand tu appuies sur « Commencer ».</li>
        </ol>
      </section>

      <section>
        <h2>3. Lire sa correction</h2>
        <ol>
          <li>Quand le prof a corrigé, le devoir passe à « Corrigé » : ouvre-le pour voir ta note, son commentaire et la correction.</li>
          <li>Les questions ratées des évaluations reviennent dans ton carnet d’erreurs, pour les revoir à 1, 3 et 7 jours.</li>
        </ol>
      </section>

      <section>
        <h2>Pour les parents</h2>
        <p>Le prof peut vous envoyer un bilan sur WhatsApp. Le compte ne contient que le nécessaire : nom, prénom,
          téléphone de l’élève et d’un parent, ses travaux et ses résultats. Un mot de passe oublié se remplace
          auprès du prof.</p>
      </section>
    </main>
  )
}
