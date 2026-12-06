/**
 * Lot 9 : application installable hors ligne (service worker écrit à la main : public/sw.js) et notifications
 * des rappels. Sans serveur de « push » (il faudrait une dépendance et des clés VAPID : prévu pour la V3), la
 * notification apparaît quand l'application est ouverte (même en arrière-plan) : à l'ouverture, puis toutes les
 * 30 minutes, les nouveaux rappels non lus sont montrés une seule fois chacun.
 */
import { api } from './api/client'
import type { Rappel } from './api/types'

export function enregistrerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
}

const CLE = 'mathnexus:rappels-montres'

function dejaMontres(): string[] {
  try { return JSON.parse(localStorage.getItem(CLE) ?? '[]') as string[] } catch { return [] }
}

export async function notifierRappels(charger: () => Promise<Rappel[]> = () => api.get<Rappel[]>('mes-rappels/')): Promise<number> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return 0
  const montres = dejaMontres()
  const nouveaux = (await charger()).filter((r) => !r.lu && !montres.includes(r.id))
  const enregistrement = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined
  for (const r of nouveaux) {
    const options = { body: r.texte, icon: '/icone-192.png', tag: r.id, data: { lien: r.lien } }
    if (enregistrement) await enregistrement.showNotification('MathNexus', options)
    else new Notification('MathNexus', options)
  }
  try { localStorage.setItem(CLE, JSON.stringify([...montres, ...nouveaux.map((r) => r.id)].slice(-200))) } catch { /* stockage refusé */ }
  return nouveaux.length
}

export function surveillerRappels(): () => void {
  void notifierRappels().catch(() => {})
  const id = window.setInterval(() => void notifierRappels().catch(() => {}), 30 * 60 * 1000)
  return () => window.clearInterval(id)
}
