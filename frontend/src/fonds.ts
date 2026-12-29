/**
 * Lot 36 : les fonds vidéo des bandeaux, par matière (choix d'Alseny : de vraies vidéos plutôt que des dessins).
 *
 * Chaque vidéo est un clip de 5 s sans son, joué aller puis retour (10 s, en boucle), rangé dans public/fonds/ en six fichiers :
 * <nom>.webm, .mp4, .jpg (1280 × 720) et <nom>-petit.webm, .mp4, .jpg (640 × 360, téléphone et 3G),
 * plus <nom>-anime.webp (lot 45 : montrée si le téléphone refuse la vidéo).
 * Une matière qui n'est pas dans cette table garde son dessin animé : on ajoute une ligne quand un clip arrive.
 * `mots` : des morceaux du nom de la matière, sans accents ni majuscules (« Sciences physiques », « Physique-chimie »).
 */
export const FONDS_VIDEO: { fichier: string; mots: string[] }[] = [
  { fichier: 'sciences-physiques', mots: ['physi', 'chimie'] },
  // Suite du lot 36 (29/12, clips vidIQ) : figures de géométrie, puce et circuits, réseau et cadenas.
  { fichier: 'reseaux-securite', mots: ['reseau', 'securite', 'crypto'] },
  { fichier: 'informatique', mots: ['informatique', 'algorithm', 'programm'] },
  { fichier: 'mathematiques', mots: ['math'] },
]

const simple = (texte: string) => texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Le nom du fichier vidéo d'une matière, ou null si elle n'en a pas encore. */
export function fondVideo(matiere: string): string | null {
  const m = simple(matiere)
  if (!m) return null
  return FONDS_VIDEO.find((f) => f.mots.some((mot) => m.includes(mot)))?.fichier ?? null
}
