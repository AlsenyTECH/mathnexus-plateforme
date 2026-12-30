/* Service worker de MathNexus (lot 9), écrit à la main, sans bibliothèque.
   - les pages : réseau d'abord, sinon la dernière page enregistrée (l'application s'ouvre hors ligne) ;
   - /assets/* (noms à empreinte, jamais modifiés) : cache d'abord ;
   - /api/* et tout autre site : JAMAIS en cache (données personnelles, réponses toujours fraîches).
   Changer VERSION à chaque modification de ce fichier pour vider les anciens caches. */
const VERSION = 'mathnexus-v7'   // v7 (lot 48) : l'atelier Python hors du service worker ; v6 (lot 40) : humeurs du hibou, zéro sans barre ; v5 (lot 36) : fonds vidéo des matières ; v4 (lot 35) : le hibou en grand ; v3 (lot 31) : nouvelles polices, hibou
const COQUILLE = ['/', '/manifest.webmanifest', '/logo.svg', '/favicon.svg', '/icone-192.png', '/icone-512.png']

self.strategie = function (url, mode, methode) {
  const u = new URL(url)
  if (methode !== 'GET' || u.origin !== self.location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/gestion/')) return 'reseau'
  if (u.pathname.startsWith('/python/')) return 'reseau'   // sinon le cadre isolé serait gardé comme page d'accueil hors ligne
  if (mode === 'navigate') return 'page'
  if (u.pathname.startsWith('/assets/') || u.pathname.startsWith('/fonts/') || ['/hibou/hibou.jpg', '/hibou/hibou-fond.jpg', '/hibou/hibou-fond-petit.jpg'].includes(u.pathname) || (u.pathname.startsWith('/hibou/humeur-') && u.pathname.endsWith('.jpg')) || (u.pathname.startsWith('/fonds/') && u.pathname.endsWith('.jpg'))) return 'cache-d-abord'
  return 'reseau'
}

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(COQUILLE) }).then(function () { return self.skipWaiting() }))
})

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (noms) {
    return Promise.all(noms.filter(function (n) { return n !== VERSION }).map(function (n) { return caches.delete(n) }))
  }).then(function () { return self.clients.claim() }))
})

self.addEventListener('fetch', function (e) {
  const r = e.request
  const s = self.strategie(r.url, r.mode, r.method)
  if (s === 'reseau') return
  if (s === 'cache-d-abord') {
    e.respondWith(caches.match(r).then(function (trouve) {
      return trouve || fetch(r).then(function (rep) {
        if (rep.ok) { const copie = rep.clone(); caches.open(VERSION).then(function (c) { c.put(r, copie) }) }
        return rep
      })
    }))
    return
  }
  // page : le réseau, et la coquille enregistrée si le réseau manque
  e.respondWith(fetch(r).then(function (rep) {
    if (rep.ok) { const copie = rep.clone(); caches.open(VERSION).then(function (c) { c.put('/', copie) }) }
    return rep
  }).catch(function () { return caches.match('/') }))
})
