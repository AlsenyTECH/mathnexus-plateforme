import banc from '../partages/banc.py?raw'

/**
 * Lot 48 : Python dans la page, sans danger pour le compte de l'élève.
 *
 * Le code tourne dans un cadre isolé (public/python/cadre.html) : `sandbox="allow-scripts"` lui donne une origine à part,
 * donc ni cookies, ni stockage, ni accès à cette page ; sa règle de sécurité lui retire tout le réseau. C'est pourquoi
 * c'est cette page qui lit Python (6 Mo, gardés par le navigateur) et le lui passe par message.
 * Rien n'est chargé tant que l'élève n'a pas appuyé sur « Exécuter » ou « Tester ».
 */

export const DOSSIER = '/python/pyodide-0.26.4/'
// Tailles une fois décompressées : elles servent à dire où en est le chargement.
const FICHIERS: Record<string, number> = {
  'pyodide.js': 14_761, 'pyodide.asm.js': 1_229_099, 'pyodide-lock.json': 106_335,
  'python_stdlib.zip': 2_341_872, 'pyodide.asm.wasm': 10_088_051,
}
const TOTAL = Object.values(FICHIERS).reduce((a, b) => a + b, 0)
const PATIENCE = 90_000   // démarrage de Python compris, sur un téléphone lent

export interface ErreurPython { type: string; ligne: number | null; message: string }
export interface Ecran { erreur: ErreurPython | null; ecran: string; reste: number; coupe: boolean }
export interface Essai { nom: string; attendu: string; ok: boolean; obtenu: string; erreur: ErreurPython | null; reste: number }
export interface Rapport { consigne: string | null; cas: Essai[]; reussi: boolean }
type Dire = (etat: string) => void

/** Une phrase à montrer telle quelle à l'élève. */
export class AtelierErreur extends Error {}

async function lire(nom: string, avance: (octets: number) => void): Promise<ArrayBuffer> {
  const r = await fetch(DOSSIER + nom)
  if (!r.ok) throw new Error(`${nom} : ${r.status}`)
  if (!r.body) return r.arrayBuffer()
  const lecteur = r.body.getReader()
  const morceaux: Uint8Array<ArrayBuffer>[] = []
  for (;;) {
    const { done, value } = await lecteur.read()
    if (done) break
    morceaux.push(value)
    avance(value.length)
  }
  return new Blob(morceaux).arrayBuffer()
}

async function lireTout(dire: Dire): Promise<Record<string, ArrayBuffer | string>> {
  let recus = 0
  const avance = (octets: number) => {
    recus += octets
    dire(`Chargement de Python : ${Math.min(99, Math.round((100 * recus) / TOTAL))} %`)
  }
  const noms = Object.keys(FICHIERS)
  const contenus = await Promise.all(noms.map((nom) => lire(nom, avance)))
  return { banc, ...Object.fromEntries(noms.map((nom, i) => [nom, contenus[i]])) }
}

/** Un Python par page, partagé par tous les ateliers de la leçon. */
export class Python {
  private cadre: HTMLIFrameElement | null = null
  private ouverture: Promise<void> | null = null
  private suite: Promise<unknown> = Promise.resolve()
  private numero = 0
  private arreter: (() => void) | null = null

  private ouvrir(dire: Dire): Promise<void> {
    if (this.ouverture) return this.ouverture
    dire('Chargement de Python…')
    const cadre = document.createElement('iframe')
    cadre.setAttribute('sandbox', 'allow-scripts')   // jamais allow-same-origin : c'est toute la protection
    cadre.title = 'Python'
    cadre.className = 'python-cadre'
    cadre.setAttribute('aria-hidden', 'true')
    cadre.tabIndex = -1
    this.cadre = cadre
    const pret = new Promise<void>((ok, ko) => {
      const minuteur = setTimeout(() => { fin(); ko(new Error('cadre muet')) }, PATIENCE)
      const ecouter = (e: MessageEvent) => {
        if (e.source === cadre.contentWindow && e.data?.type === 'cadre-pret') { fin(); ok() }
      }
      const fin = () => { clearTimeout(minuteur); window.removeEventListener('message', ecouter) }
      window.addEventListener('message', ecouter)
    })
    cadre.src = '/python/cadre.html'
    document.body.append(cadre)
    this.ouverture = Promise.all([lireTout(dire), pret]).then(([fichiers]) => {
      // '*' : le cadre a une origine à part, sans nom. Ces fichiers sont publics.
      cadre.contentWindow?.postMessage({ type: 'fichiers', fichiers }, '*')
    }).catch(() => {
      this.fermer()
      throw new AtelierErreur('Python n’a pas pu se charger. Vérifie ta connexion, puis réessaie.')
    })
    return this.ouverture
  }

  private async demander(demande: object, dire: Dire): Promise<unknown> {
    await this.ouvrir(dire)
    const fenetre = this.cadre?.contentWindow
    if (!fenetre) throw new AtelierErreur('L’atelier a été fermé.')
    dire('Exécution…')
    const id = ++this.numero
    const reponse = await new Promise<{ json?: unknown; arrete?: unknown; panne?: unknown }>((ok, ko) => {
      const fin = () => { clearTimeout(minuteur); window.removeEventListener('message', ecouter); this.arreter = null }
      const minuteur = setTimeout(() => { fin(); this.fermer(); ok({ panne: 'silence' }) }, PATIENCE)
      const ecouter = (e: MessageEvent) => {
        if (e.source !== fenetre || e.data?.type !== 'reponse' || e.data.id !== id) return
        fin()
        ok(e.data)
      }
      this.arreter = () => { fin(); ko(new AtelierErreur('L’atelier a été fermé.')) }
      window.addEventListener('message', ecouter)
      fenetre.postMessage({ type: 'executer', id, demande: JSON.stringify(demande) }, '*')
    })
    if (reponse.arrete) {
      throw new AtelierErreur(`Arrêté après ${Number(reponse.arrete)} secondes : ton programme ne se termine pas. Cherche une boucle qui tourne sans fin.`)
    }
    if (typeof reponse.json !== 'string') throw new AtelierErreur('Python s’est arrêté. Essaie encore une fois.')
    return JSON.parse(reponse.json)
  }

  /** Une demande à la fois : deux ateliers de la même page attendent leur tour. */
  private enFile<T>(demande: object, dire: Dire): Promise<T> {
    const tour = this.suite.then(() => this.demander(demande, dire)) as Promise<T>
    this.suite = tour.catch(() => {})
    return tour
  }

  jouer(code: string, entrees: string[], dire: Dire): Promise<Ecran> {
    return this.enFile({ fonction: 'jouer', args: [code, entrees] }, dire)
  }

  tester(code: string, r: { cas: unknown[]; exige: string[]; interdit: string[]; entrees: string[] }, dire: Dire): Promise<Rapport> {
    return this.enFile({ fonction: 'rapport', args: [code, r.cas, r.exige, r.interdit, r.entrees] }, dire)
  }

  fermer(): void {
    this.arreter?.()
    this.cadre?.remove()
    this.cadre = null
    this.ouverture = null
  }
}
