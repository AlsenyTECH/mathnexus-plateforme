/**
 * Lot 40 : les conditions d'utilisation, enfin lisibles avant de cocher la case (elle ne menait nulle part).
 * Texte simple et factuel : ce que la plateforme fait réellement aujourd'hui. À relire par Alseny ; à compléter
 * avant l'ouverture au public (formalités CDP, document Dev-app).
 */
import { Link } from 'react-router-dom'

export function Conditions() {
  return (
    <main className="guide">
      <div className="guide-tete">
        <img src="/logo.svg" alt="" width={48} height={48} />
        <div>
          <h1>Les règles de MathNexus</h1>
          <p className="discret">Pour les élèves et leurs parents</p>
        </div>
      </div>
      <section>
        <h2>À quoi sert MathNexus</h2>
        <p>MathNexus sert à suivre des cours, faire des exercices et rendre des devoirs à un prof. Pendant l’essai, tout est gratuit.</p>
      </section>
      <section>
        <h2>Ce que nous gardons sur toi</h2>
        <ul>
          <li>Ton prénom, ton nom et ton numéro de téléphone ; ton e-mail, ta classe et ton établissement si tu les donnes.</li>
          <li>Si tu as moins de 18 ans, le téléphone d’un parent.</li>
          <li>Ton travail : leçons terminées, réponses, notes, copies et photos de copies.</li>
          <li>Pour la sécurité : tes appareils connectés et les actions importantes sur ton compte.</li>
        </ul>
        <p>Nous ne vendons rien et nous n’affichons pas de publicité.</p>
      </section>
      <section>
        <h2>Qui voit ton travail</h2>
        <p>Toi, tes profs et l’administration de MathNexus. Les autres élèves ne voient ni tes notes ni tes copies. Un prof peut envoyer un bilan à ton parent.</p>
      </section>
      <section>
        <h2>Où c’est gardé</h2>
        <p>Sur un serveur situé dans l’Union européenne, avec une sauvegarde chiffrée chaque nuit. Si l’application tombe en panne, un outil de suivi reçoit le détail de l’erreur, sans ton nom.</p>
      </section>
      <section>
        <h2>Ce que tu peux demander</h2>
        <p>Toi ou ton parent pouvez demander à voir tes informations, à les corriger ou à les supprimer. Parles-en à ton prof ou à l’administration de MathNexus. Une copie chiffrée peut rester dans nos sauvegardes jusqu’à un an, puis elle s’efface.</p>
      </section>
      <section>
        <h2>Ce que nous te demandons</h2>
        <ul>
          <li>Garde ton mot de passe pour toi.</li>
          <li>Rends ton propre travail.</li>
          <li>N’envoie que des photos de tes copies.</li>
        </ul>
      </section>
      <p className="pas-imprime"><Link className="btn" to="/inscription">Revenir à l’inscription</Link></p>
    </main>
  )
}
