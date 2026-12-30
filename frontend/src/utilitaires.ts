import type { Sommaire } from './api/types'

/** La première étape accessible non validée : là où l'élève doit reprendre. */
export function etapeAReprendre(s: Sommaire): string | null {
  const etapes = s.parties.flatMap((p) => p.etapes).filter((e) => e.accessible)
  return (etapes.find((e) => !e.validee) ?? etapes[0])?.cle ?? null
}

/** Le numéro de chaque étape dans tout le parcours (1, 2, 3… à travers les parties). */
export function numeroterEtapes(s: Sommaire): Record<string, number> {
  const numeros: Record<string, number> = {}
  s.parties.flatMap((p) => p.etapes).forEach((e, i) => (numeros[e.cle] = i + 1))
  return numeros
}

/** Lit une liste collée depuis un tableur : « Prénom ; Nom ; Téléphone » par ligne. */
export function lireListe(texte: string): { prenom: string; nom: string; telephone: string }[] {
  return texte
    .split(/\r?\n/)
    .map((l) => l.split(/[;\t,]/).map((x) => x.trim()))
    .filter((c) => c.length >= 3 && c[0] && c[2])
    .map(([prenom, nom, telephone]) => ({ prenom, nom, telephone }))
}

/** Ce dont la compression a besoin du navigateur ; remplaçable dans les tests (jsdom n'a pas de canvas). */
export interface ImageDecodee { width: number; height: number; close?: () => void }
export interface OutilsImage {
  decoder: (fichier: Blob) => Promise<ImageDecodee>
  encoder: (image: ImageDecodee, largeur: number, hauteur: number, qualite: number) => Promise<Blob | null>
}

const outilsNavigateur: OutilsImage = {
  // « from-image » : la photo est redressée selon son orientation EXIF avant d'être redessinée.
  decoder: (fichier) => createImageBitmap(fichier, { imageOrientation: 'from-image' }),
  encoder: (image, largeur, hauteur, qualite) => {
    const toile = document.createElement('canvas')
    toile.width = largeur
    toile.height = hauteur
    toile.getContext('2d')?.drawImage(image as ImageBitmap, 0, 0, largeur, hauteur)
    return new Promise((ok) => toile.toBlob(ok, 'image/jpeg', qualite))
  },
}

const COTES = [1600, 1280, 1024]
const QUALITES = [0.82, 0.7, 0.6, 0.5]

/**
 * Lot 1h : une photo de copie allégée dans le téléphone avant l'envoi (≈ 300 Ko au lieu de 4 Mo) : moins de
 * données mobiles pour l'élève, un envoi qui aboutit en 3G. On redessine la photo dans un canvas en JPEG
 * (ce qui retire au passage les métadonnées, GPS compris), au plus 1600 px de côté, en baissant d'abord la
 * qualité, puis la taille, jusqu'à passer sous la cible ; sans jamais descendre sous 1024 px ni sous la qualité
 * 0,5 (l'écriture doit rester lisible). Une photo déjà légère, ou que le navigateur ne sait pas lire (HEIC sur
 * certains téléphones), part telle quelle : le serveur la vérifie de toute façon.
 */
export async function compresserImage(
  fichier: File,
  { cible = 300 * 1024, outils = outilsNavigateur }: { cible?: number; outils?: OutilsImage } = {},
): Promise<Blob> {
  if (fichier.size <= cible && fichier.type === 'image/jpeg') return fichier
  let image: ImageDecodee
  try {
    image = await outils.decoder(fichier)
  } catch {
    return fichier
  }
  let meilleur: Blob | null = null
  try {
    for (const cote of COTES) {
      const echelle = Math.min(1, cote / Math.max(image.width, image.height))
      const largeur = Math.round(image.width * echelle)
      const hauteur = Math.round(image.height * echelle)
      for (const qualite of QUALITES) {
        const blob = await outils.encoder(image, largeur, hauteur, qualite)
        if (!blob) continue
        if (!meilleur || blob.size < meilleur.size) meilleur = blob
        if (blob.size <= cible) return blob
      }
      if (echelle === 1) break // déjà plus petite que ce côté : réduire encore n'apporterait rien
    }
  } catch {
    // canvas refusé (mémoire) : on garde ce qu'on a
  } finally {
    image.close?.()
  }
  return meilleur && meilleur.size < fichier.size ? meilleur : fichier
}

/**
 * Un lien WhatsApp avec un message déjà écrit. Sans numéro, WhatsApp demande à qui l'envoyer
 * (un groupe de classe, par exemple). Le numéro est pris au format international, sans « + ».
 */
export function lienWhatsApp(texte: string, telephone?: string | null): string {
  const numero = (telephone ?? '').replace(/\D/g, '')
  return `https://wa.me/${numero}?text=${encodeURIComponent(texte)}`
}

/** L'adresse complète d'une page de l'application (pour la mettre dans un message). */
export function adresse(chemin: string): string {
  return `${window.location.origin}${chemin}`
}

/** « il y a 3 j », « aujourd'hui »… pour une dernière activité. */
export function depuis(iso: string | null): string {
  if (!iso) return 'jamais'
  // Lot 47 : des jours du calendrier, pas des tranches de 24 h (hier soir n'est pas « aujourd'hui »).
  const minuit = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const jours = Math.round((minuit(new Date()) - minuit(new Date(iso))) / 86_400_000)
  if (jours <= 0) return "aujourd'hui"
  if (jours === 1) return 'hier'
  return `il y a ${jours} j`
}

/** Lot 2 : le message à envoyer (WhatsApp) pour distribuer le code d'une classe. */
export function messageCodeClasse(classe: string, code: string, origine = window.location.origin): string {
  const c = encodeURIComponent(code)
  return [
    `Bonjour ! Voici comment rejoindre la classe ${classe} sur MathNexus.`,
    `1. Ouvre ce lien (le code est déjà rempli) : ${origine}/inscription?code=${c}`,
    `2. Remplis le formulaire avec ton numéro de téléphone (et celui d'un parent si tu as moins de 18 ans).`,
    `3. Ton compte sera validé par le prof.`,
    `Code de la classe : ${code}`,
    `Le mode d'emploi (élèves et parents) : ${origine}/guide?code=${c}`,
  ].join('\n')
}

/** Lot 6 : le message WhatsApp que le prof envoie pour rappeler un devoir (au groupe de la classe). */
export function messageRappel(titre: string, dateLimite: string | null, lien: string): string {
  const quand = dateLimite
    ? ` avant le ${new Date(dateLimite).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} à ${new Date(dateLimite).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
    : ''
  return `Rappel : « ${titre} » est à rendre${quand}.\nPour le rendre : ${lien}`
}

/** Lot 9 : lit un barème saisi ligne par ligne, « intitulé ; points » (virgule décimale acceptée). */
export function lireBareme(texte: string): { intitule: string; points: number }[] {
  return texte.split('\n').map((l) => l.trim()).filter(Boolean).map((ligne, i) => {
    const [intitule, points] = ligne.split(/;(?=[^;]*$)/).map((x) => x.trim())
    const n = Number((points ?? '').replace(',', '.'))
    if (!intitule || !points || !Number.isFinite(n) || n <= 0) throw new Error(`Barème, ligne ${i + 1} : écris « intitulé ; points ».`)
    return { intitule, points: n }
  })
}

/** Lot 39 : « +221770000000 » → « +221 77 000 00 00 » (les numéros d'ailleurs restent tels quels). */
export function telephoneLisible(t: string): string {
  const m = /^\+221(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(t)
  return m ? `+221 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : t
}
