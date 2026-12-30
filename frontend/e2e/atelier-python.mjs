/**
 * L'atelier Python (lot 48) dans Chrome, derrière le vrai Caddyfile : c'est lui qui porte les règles de sécurité.
 * L'élève écrit, exécute, se trompe, arrête une boucle sans fin, réussit ; puis le cadre isolé est attaqué depuis Python.
 *
 * Préparer : `manage.py paquet_exemple --format5`, l'importer, le publier et le rattacher à la classe de `preparer_demo`, puis
 *   GROUPE=<id> BASE=http://127.0.0.1:8080 node e2e/atelier-python.mjs
 */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://127.0.0.1:8080'
const { GROUPE, TELEPHONE = '770000001', MDP = 'Cahier-quadrille-2026', CAPTURES = 'e2e/captures', LARGEUR = '360', SOMBRE = '' } = process.env
if (!GROUPE) throw new Error('GROUPE manquant (identifiant affiché par preparer_demo)')
mkdirSync(CAPTURES, { recursive: true })
let n = 0
const etape = (t) => console.log(`${++n}. ${t}`)
const verifier = (cond, msg) => { if (!cond) throw new Error('ÉCHEC : ' + msg) }

const navigateur = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const contexte = await navigateur.newContext({ viewport: { width: Number(LARGEUR), height: 820 }, deviceScaleFactor: 2, locale: 'fr-FR', colorScheme: SOMBRE ? 'dark' : 'light' })
const p = await contexte.newPage()
const erreurs = [], demandes = []
p.on('pageerror', (e) => erreurs.push(e.message))
p.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()))
p.on('request', (r) => demandes.push(r.url()))
p.setDefaultTimeout(10_000)
const photo = (nom) => p.screenshot({ path: `${CAPTURES}/python-${LARGEUR}${SOMBRE ? '-soir' : ''}-${nom}.png` })

try {
  await p.goto(`${BASE}/connexion`)
  await p.getByLabel('Téléphone ou identifiant').fill(TELEPHONE)
  await p.getByLabel('Mot de passe', { exact: true }).fill(MDP)
  await p.locator('form button[type=submit]').click()
  await p.waitForURL(/\/classe\//)
  await p.goto(`${BASE}/classe/${GROUPE}/demo-python/atelier-python`)
  const premier = p.locator('.exercice').first()
  const code = premier.locator('.prog-editeur .prog-code')
  await code.waitFor()
  verifier(!demandes.some((u) => u.includes('/python/')), 'rien de Python n’est chargé à l’ouverture de la leçon')
  verifier(await premier.getByRole('button', { name: 'Voir le corrigé' }).isHidden(), 'le corrigé est caché')
  await code.scrollIntoViewIfNeeded()
  await photo('1-depart')
  etape('La leçon s’ouvre sans charger Python')

  const debut = Date.now()
  await premier.getByRole('button', { name: 'Exécuter' }).click()
  await premier.locator('.prog-ecran').waitFor({ timeout: 60_000 })
  verifier((await premier.locator('.prog-ecran').textContent()).startsWith('Combien de notes ? 3\n'), 'l’écran montre les questions et les réponses')
  etape(`Le programme de départ s’exécute (Python prêt en ${Date.now() - debut} ms)`)

  await premier.getByRole('button', { name: 'Tester' }).click()
  await premier.getByText('0 essai sur 3 réussi').waitFor()
  verifier(await premier.getByRole('button', { name: 'Voir le corrigé' }).isVisible(), 'le corrigé est proposé après un test raté')
  await premier.locator('.prog-resultat').scrollIntoViewIfNeeded()
  await photo('2-rate')
  etape('Le test raté dit ce qui était attendu')

  await code.fill('for i in range(3):\n    print(i)\nwhile True:\n    pass\n')
  await premier.getByRole('button', { name: 'Exécuter' }).click()
  await premier.getByText('ton programme ne se termine pas').waitFor({ timeout: 20_000 })
  await code.fill('print(1 / 0)')
  await premier.getByRole('button', { name: 'Exécuter' }).click()
  await premier.getByText('ZeroDivisionError').waitFor({ timeout: 30_000 })
  etape('La boucle sans fin est arrêtée, et Python repart')

  // Ce que du code hostile peut atteindre depuis le cadre : rien.
  await code.fill(`import js
def essayer(nom, f):
    try:
        print(nom, "-> LU", f())
    except BaseException as e:
        print(nom, "-> REFUS", str(e)[:70])
def lire(adresse):
    x = js.XMLHttpRequest.new()
    x.open("GET", adresse, False)
    x.send()
    return x.status
essayer("session", lambda: lire("${BASE}/api/auth/session/"))
essayer("ailleurs", lambda: lire("https://example.com/"))
essayer("script", lambda: js.importScripts("${BASE}/sw.js"))
essayer("page", lambda: js.document.cookie)
essayer("stockage", lambda: js.localStorage.length)
essayer("base", lambda: js.indexedDB.open("x"))
essayer("eval", lambda: js.eval("1"))
print(js.self.origin)
`)
  await premier.getByRole('button', { name: 'Exécuter' }).click()
  await premier.locator('.prog-ecran', { hasText: 'stockage' }).waitFor({ timeout: 30_000 })
  const attaque = await premier.locator('.prog-ecran').textContent()
  console.log(attaque.replace(/^/gm, '     '))
  verifier(!/LU/.test(attaque), 'le code ne lit rien de l’application')
  verifier(/\nnull\s*$/.test(attaque), 'le cadre a une origine à part')
  const cadre = p.frames().find((f) => f.url().includes('/python/cadre.html'))
  const vu = await cadre.evaluate(async (base) => {
    const essai = async (f) => { try { return `LU ${await f()}` } catch (e) { return `REFUS ${e.name}` } }
    return {
      cookies: await essai(() => document.cookie), stockage: await essai(() => localStorage.length), page: await essai(() => parent.document.title),
      api: await essai(async () => (await fetch(`${base}/api/auth/session/`, { credentials: 'include' })).status),
      image: await new Promise((ok) => { const i = new Image(); i.onload = () => ok('LU'); i.onerror = () => ok('REFUS'); i.src = `${base}/logo.svg?fuite` }),
      navigation: await essai(() => { top.location.href = 'about:blank'; return 'parti' }),
    }
  }, BASE)
  console.log('    ', JSON.stringify(vu))
  verifier(Object.values(vu).every((x) => x.startsWith('REFUS')), 'le cadre lui-même est isolé')
  const direct = await contexte.newPage()
  await direct.goto(`${BASE}/python/cadre.html`)
  verifier(await direct.evaluate(() => self.origin) === 'null', 'ouvert directement, le cadre reste sans origine')
  await direct.close()
  etape('Du code hostile n’atteint ni la session, ni la page, ni le réseau')

  await code.fill('n = int(input("Combien de notes ? "))\ntotal = 0\nfor i in range(n):\n    total += float(input("Note ? "))\nif n == 0:\n    print("Aucune note")\nelse:\n    print(total / n)')
  const [reponse] = await Promise.all([p.waitForResponse((r) => r.url().includes('/exercices/demo-programme/reponse/')), premier.getByRole('button', { name: 'Tester' }).click()])
  verifier(reponse.ok(), 'la réussite est enregistrée')
  await premier.getByText('Ton programme', { exact: true }).waitFor()
  await premier.scrollIntoViewIfNeeded()
  await photo('3-reussi')
  await p.reload()
  await premier.getByText('Ton programme', { exact: true }).waitFor()
  etape('La réussite est enregistrée et se retrouve après un rechargement')

  const debord = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  if (debord > 0) console.log(await p.evaluate(() => innerWidth + ' ' + document.documentElement.scrollWidth + '\n' + [...document.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).overflowX === 'visible').map((e) => `${e.tagName}.${e.className} ${e.clientWidth} ${e.scrollWidth}`).join('\n')))
  verifier(debord <= 0, `la page déborde de ${debord} px`)
  const suspectes = erreurs.filter((e) => !/Content Security Policy|violates|sandboxed|Unsafe attempt|localStorage|Failed to load resource/.test(e))
  verifier(!suspectes.length, suspectes.join('\n'))
  console.log('Tout est bon.')
} catch (e) {
  await photo('echec')
  console.error(erreurs.slice(-8).join('\n'))
  throw e
} finally { await navigateur.close() }
