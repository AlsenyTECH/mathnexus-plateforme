/**
 * « Bien utiliser le hibou » : la fiche d'une page pour les élèves et leurs parents (publique, imprimable).
 * Elle décrit ce que le hibou fait vraiment (backend/ia/hibou.py) : changer une règle là-bas, c'est la relire ici.
 */
import { Link } from 'react-router-dom'

export function FicheHibou() {
  return (
    <main className="guide">
      <div className="guide-tete">
        <img src="/logo.svg" alt="" width={48} height={48} />
        <div>
          <h1>Bien utiliser le hibou</h1>
          <p className="discret">Pour les élèves et leurs parents</p>
        </div>
        <button type="button" className="btn ghost petit pas-imprime" onClick={() => window.print()}>Imprimer</button>
      </div>
      <section>
        <h2>Qui est le hibou ?</h2>
        <p>Le hibou est une <strong>intelligence artificielle</strong> : un programme, pas une personne. Il connaît la leçon que tu lis et t’aide à la comprendre. Il peut se tromper, même quand il a l’air sûr de lui.</p>
      </section>
      <section>
        <h2>Pour qu’il t’aide bien</h2>
        <ol>
          <li><strong>Essaie d’abord seul</strong>, même si tu n’arrives pas au bout.</li>
          <li><strong>Pose ta question depuis la leçon</strong>, à l’endroit où tu bloques. Il sait où tu es.</li>
          <li><strong>Dis ce que tu as compris et ce qui te bloque.</strong> « Je ne comprends pas pourquoi on change de signe » l’aide plus que « je ne comprends rien ».</li>
          <li><strong>Montre ton brouillon</strong> en photo, bien éclairé et sans ton nom.</li>
          <li><strong>Refais le calcul toi-même</strong> après sa réponse. C’est là que tu apprends.</li>
        </ol>
      </section>
      <section>
        <h2>Ce qu’il ne fait pas</h2>
        <ul>
          <li>Il ne donne pas la solution d’un exercice : il donne un indice, puis la méthode.</li>
          <li>Il ne répond pas pendant un test ou un devoir chronométré.</li>
          <li>Il ne fait pas tes devoirs. Un devoir à rendre, c’est ton travail à toi.</li>
          <li>Il ne parle que de ta leçon.</li>
        </ul>
      </section>
      <section>
        <h2>Si sa réponse te semble bizarre</h2>
        <p>Compare avec ta leçon : <strong>c’est la leçon qui a raison</strong>. Puis touche « Envoyer tout l’échange à mon prof ». Tu n’as rien à réexpliquer, ton prof verra tout.</p>
      </section>
      <section>
        <h2>Ce que tu ne dois jamais lui écrire</h2>
        <ul>
          <li>Ton nom, ton numéro, ton adresse, ton école ou un mot de passe.</li>
          <li>Des informations sur quelqu’un d’autre.</li>
          <li>Une photo où l’on voit une personne.</li>
        </ul>
        <p>Ton prof peut relire tout ce que tu écris au hibou.</p>
      </section>
      <section>
        <h2>Si quelque chose ne va pas dans ta vie</h2>
        <p>Si tu es en danger, si quelqu’un te fait du mal ou si tu te sens très mal, <strong>n’attends pas une réponse ici</strong>. Parles-en tout de suite à un adulte en qui tu as confiance : un parent, un prof, quelqu’un de ta famille.</p>
      </section>
      <section>
        <h2>Pour les parents</h2>
        <p>Votre enfant mineur ne peut parler au hibou qu’avec votre accord écrit. Vous pouvez le retirer quand vous voulez, sans donner de raison : il continuera ses cours et écrira directement à son prof. Ce qui est envoyé et ce qui est gardé est expliqué dans <Link to="/conditions">les règles de MathNexus</Link>.</p>
      </section>
    </main>
  )
}
