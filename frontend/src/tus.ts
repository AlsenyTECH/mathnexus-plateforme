/**
 * Lot 7 : envoi d'une vidéo directement à Bunny Stream par le protocole TUS, écrit à la main (pas de bibliothèque).
 *
 * TUS en deux gestes : 1) POST qui crée l'envoi (taille totale, signature calculée par notre serveur) et renvoie
 * une adresse ; 2) des PATCH successifs, chacun avec un morceau du fichier et sa position (Upload-Offset).
 * Si un morceau échoue (coupure), on demande au serveur où il en est (HEAD) et on reprend de là, 3 fois au plus.
 * Le fichier ne passe jamais par le serveur de la plateforme.
 */
export interface AutorisationEnvoi {
  endpoint: string
  bibliotheque: string
  video_id: string
  expire: number
  signature: string
}

function base64(texte: string): string {
  let binaire = ''
  new TextEncoder().encode(texte).forEach((octet) => { binaire += String.fromCharCode(octet) })
  return btoa(binaire)
}

export async function envoyerTus(
  fichier: File,
  envoi: AutorisationEnvoi,
  progres: (fraction: number) => void = () => {},
  f: typeof fetch = fetch,
  taille = 8 * 1024 * 1024,
): Promise<void> {
  // Bunny contrôle la signature à chaque requête (POST, PATCH, HEAD), pas seulement à la création.
  const commun = {
    'Tus-Resumable': '1.0.0',
    AuthorizationSignature: envoi.signature,
    AuthorizationExpire: String(envoi.expire),
    VideoId: envoi.video_id,
    LibraryId: envoi.bibliotheque,
  }
  const creation = await f(envoi.endpoint, {
    method: 'POST',
    headers: {
      ...commun,
      'Upload-Length': String(fichier.size),
      'Upload-Metadata': `filetype ${base64(fichier.type || 'video/mp4')},title ${base64(fichier.name)}`,
    },
  })
  const lieu = creation.headers.get('Location')
  if (creation.status !== 201 || !lieu) throw new Error(`Envoi refusé par Bunny (${creation.status}).`)
  const adresse = new URL(lieu, envoi.endpoint).toString()
  let position = 0
  let echecs = 0
  while (position < fichier.size) {
    try {
      const r = await f(adresse, {
        method: 'PATCH',
        headers: { ...commun, 'Upload-Offset': String(position), 'Content-Type': 'application/offset+octet-stream' },
        body: fichier.slice(position, position + taille),
      })
      if (r.status !== 204) throw new Error(`Morceau refusé (${r.status}).`)
      position = Number(r.headers.get('Upload-Offset'))
      echecs = 0
      progres(position / fichier.size)
    } catch (erreur) {
      if (++echecs > 3) throw erreur
      const etat = await f(adresse, { method: 'HEAD', headers: commun }).catch(() => null)
      if (etat?.headers.get('Upload-Offset')) position = Number(etat.headers.get('Upload-Offset'))
    }
  }
  progres(1)
}
