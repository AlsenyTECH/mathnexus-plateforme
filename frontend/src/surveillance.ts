/**
 * Lot 1g : les erreurs JavaScript vues par les élèves remontent au serveur (/api/erreurs-client/), qui les
 * journalise et les passe à Sentry s'il est branché. Sans bibliothèque : un écouteur sur « error » et sur
 * « unhandledrejection » (promesse rejetée sans catch). Jamais l'adresse complète (un code de classe peut être
 * dans l'adresse), cinq erreurs au plus par chargement de page (une boucle d'erreurs ne doit pas inonder le
 * serveur, qui limite aussi de son côté).
 */
type Envoyer = (url: string, init: RequestInit) => Promise<Response>

const sansParametres = (s: string) => s.split('?')[0].split('#')[0]

export function installerRemonteeErreurs({
  cible = window as EventTarget,
  envoyer = (url: string, init: RequestInit) => fetch(url, init),
  page = () => window.location.pathname,
  maximum = 5,
}: { cible?: EventTarget; envoyer?: Envoyer; page?: () => string; maximum?: number } = {}): () => void {
  let envoyees = 0

  function remonter(message: string, source = '', ligne = 0) {
    if (envoyees >= maximum || !message) return
    envoyees += 1
    const corps = { message: message.slice(0, 500), source: sansParametres(source).slice(0, 300), ligne, page: sansParametres(page()).slice(0, 300) }
    void envoyer('/api/erreurs-client/', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps), credentials: 'omit', keepalive: true,
    }).catch(() => {})
  }

  const surErreur = (e: Event) => {
    const ev = e as ErrorEvent
    remonter(String(ev.message ?? ''), String(ev.filename ?? ''), Number(ev.lineno ?? 0))
  }
  const surRejet = (e: Event) => {
    const raison = (e as PromiseRejectionEvent).reason
    remonter(raison instanceof Error ? `${raison.name}: ${raison.message}` : String(raison))
  }
  cible.addEventListener('error', surErreur)
  cible.addEventListener('unhandledrejection', surRejet)
  return () => {
    cible.removeEventListener('error', surErreur)
    cible.removeEventListener('unhandledrejection', surRejet)
  }
}
