/**
 * Lot 50 : enregistrer un message vocal d'une minute au plus, avec le MediaRecorder du navigateur (aucune dépendance).
 *
 * MP4/AAC d'abord, quand le téléphone sait l'écrire : c'est le format que tous savent relire, iPhone compris. Sinon
 * WebM/Opus (Android, ordinateur). Le micro est coupé dès l'arrêt : la pastille du téléphone doit s'éteindre.
 */
export const DUREE_MAX_S = 60
const FORMATS = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']

export interface Vocal { fichier: Blob; duree: number }

export function vocalPossible(): boolean {
  return typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)
}

export function choisirFormat(accepte: (f: string) => boolean = (f) => MediaRecorder.isTypeSupported(f)): string | undefined {
  return FORMATS.find(accepte)
}

/** Pourquoi le micro n'a pas démarré, dit simplement. */
export function raisonMicro(e: unknown): string {
  const nom = (e as { name?: string } | null)?.name
  if (nom === 'NotAllowedError') return 'Le micro est bloqué. Autorise-le dans les réglages du navigateur, puis réessaie.'
  if (nom === 'NotFoundError') return 'Aucun micro trouvé sur cet appareil.'
  return 'Le micro ne démarre pas. Écris ta question, ou envoie une photo.'
}

/** Démarre tout de suite. `arreter` rend le vocal ; `annuler` jette tout. S'arrête seul à la minute (`surFin`). */
export async function enregistrer(surFin: () => void): Promise<{ arreter: () => Promise<Vocal>; annuler: () => void }> {
  const flux = await navigator.mediaDevices.getUserMedia({ audio: true })
  const couper = () => flux.getTracks().forEach((t) => t.stop())
  let machine: MediaRecorder
  try {
    machine = new MediaRecorder(flux, { mimeType: choisirFormat(), audioBitsPerSecond: 32_000 })
  } catch (e) {
    couper()
    throw e
  }
  const morceaux: Blob[] = []
  machine.ondataavailable = (e) => { if (e.data.size) morceaux.push(e.data) }
  const debut = Date.now()
  let duree = 0
  const fini = new Promise<void>((ok) => { machine.onstop = () => { duree = (Date.now() - debut) / 1000; couper(); ok() } })
  const minuterie = window.setTimeout(() => { if (machine.state !== 'inactive') machine.stop(); surFin() }, DUREE_MAX_S * 1000)
  machine.start()
  const stop = () => { window.clearTimeout(minuterie); if (machine.state !== 'inactive') machine.stop() }
  return {
    arreter: async () => {
      stop()
      await fini
      return { fichier: new Blob(morceaux, { type: machine.mimeType }), duree: Math.min(duree, DUREE_MAX_S) }
    },
    annuler: stop,
  }
}
