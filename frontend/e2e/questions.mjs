/**
 * Lots 50 et 51 dans Chrome, derrière le vrai Caddyfile (c'est lui qui ouvre le micro) : l'élève pose une question depuis
 * la leçon (texte, photo, vocal), le hibou répond, le prof reçoit l'échange et répond, l'élève retrouve tout.
 *
 * Préparer (base neuve : le script attend une seule question) : `manage.py preparer_demo`, un compte admin, « etude-de-fonction » et « demo-format-4 » rattachés à la classe,
 * et une fausse API d'IA (IA_URL) si HIBOU=1. Puis GROUPE=<id> node e2e/questions.mjs
 */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const { GROUPE, BASE = 'http://127.0.0.1:8080', ELEVE = '770000001', PROF = '771000000', MDP = 'Cahier-quadrille-2026', CAPTURES = 'e2e/captures', LARGEUR = '360', SOMBRE = '', HIBOU = '1' } = process.env
if (!GROUPE) throw new Error('GROUPE manquant (identifiant affiché par preparer_demo)')
mkdirSync(CAPTURES, { recursive: true })
let n = 0
const etape = (t) => console.log(`${++n}. ${t}`)
const verifier = (cond, msg) => { if (!cond) throw new Error('ÉCHEC : ' + msg) }
const erreurs = []
const navigateur = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
const nom = `${LARGEUR}${SOMBRE ? '-soir' : ''}`

async function entrer(tel) {
  const c = await navigateur.newContext({ viewport: { width: Number(LARGEUR), height: 780 }, deviceScaleFactor: 2, locale: 'fr-FR', colorScheme: SOMBRE ? 'dark' : 'light', permissions: ['microphone'] })
  const p = await c.newPage()
  p.on('pageerror', (e) => erreurs.push(e.message))
  p.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()))
  p.setDefaultTimeout(12_000)
  await p.goto(`${BASE}/connexion`)
  await p.getByLabel('Téléphone ou identifiant').fill(tel)
  await p.getByLabel('Mot de passe', { exact: true }).fill(MDP)
  await p.locator('form button[type=submit]').click()
  await p.waitForURL((u) => !u.pathname.startsWith('/connexion'))
  return p
}
const photo = (p, t) => p.screenshot({ path: `${CAPTURES}/questions-${nom}-${t}.png` })
const deborde = async (p, ou) => verifier(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `la page dépasse de l’écran : ${ou}`)

try {
  const p = await entrer(ELEVE)
  await p.goto(`${BASE}/classe/${GROUPE}/etude-de-fonction/domaine`)
  await p.locator('.lbody h3', { hasText: 'Ce que le domaine annonce' }).evaluate((e) => e.scrollIntoView({ block: 'start' }))
  await p.waitForTimeout(300)
  await photo(p, '1-lecon')
  await p.getByRole('button', { name: 'Une question ?' }).click()
  const boite = p.getByRole('dialog')
  await boite.getByText('Ce que le domaine annonce').waitFor()
  etape('Le panneau s’ouvre sur la partie que l’élève lit')
  await photo(p, '2-panneau')

  await p.getByRole('dialog').getByRole('button', { name: 'Fermer' }).click()
  await p.getByRole('button', { name: 'Une question sur cet exercice' }).nth(1).click()
  await boite.locator('.cible strong', { hasText: 'Exercice 2' }).waitFor()
  etape('Et sur le bon exercice, depuis son propre bouton')

  await boite.getByRole('textbox').fill('Pourquoi les deux domaines sont différents ?')
  await boite.locator('input[type=file]').setInputFiles('public/icone-192.png')
  await boite.getByAltText('Photo 1 à envoyer').waitFor()
  if (HIBOU === '1') {
    await photo(p, '3-redaction')
    await boite.getByRole('button', { name: 'Demander au hibou (IA)' }).click()
    await boite.getByText('Le hibou lit ta question').waitFor()
    await boite.getByText('peut-il être nul').waitFor({ timeout: 20_000 })
    verifier(await boite.locator('.bulle-message.de-hibou .katex').count() >= 2, 'les formules du hibou sont mises en forme')
    await photo(p, '4-hibou')
    etape('Le hibou répond (Celery, Redis), formules comprises')
    await boite.getByRole('button', { name: 'Envoyer tout l’échange à mon prof' }).click()
  } else await boite.getByRole('button', { name: 'Demander à mon prof' }).click()
  await boite.getByText('C’est chez ton prof').waitFor()

  await boite.getByRole('button', { name: 'Vocal' }).click()
  await p.waitForTimeout(2500)
  await photo(p, '5-vocal')
  await boite.getByRole('button', { name: 'Arrêter' }).click()
  const lecteur = boite.locator('.vocal-brouillon audio')
  await lecteur.waitFor()
  const jouable = (l) => l.evaluate((a) => new Promise((ok) => { a.onloadedmetadata = () => ok(true); a.onerror = () => ok(false); a.preload = 'metadata'; a.load() }))
  verifier(await jouable(lecteur), 'le vocal se réécoute avant l’envoi')
  await boite.getByRole('button', { name: 'Envoyer au prof' }).click()
  await boite.locator('.fil-messages audio').waitFor()
  verifier(await jouable(boite.locator('.fil-messages audio')), 'le vocal envoyé se relit')
  etape('Un vocal est enregistré, réécouté et envoyé')
  await deborde(p, 'leçon avec panneau')
  await p.keyboard.press('Escape')
  await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await p.waitForTimeout(300)
  const [a, b] = await Promise.all([p.locator('.pager-suiv').boundingBox(), p.locator('.bouton-question').boundingBox()])
  verifier(a.y + a.height <= b.y || a.x + a.width <= b.x, 'le bouton ne couvre pas « J’ai terminé »')
  await photo(p, '6-fin')

  const q = await entrer(PROF)
  await q.goto(`${BASE}/prof/questions`)
  await q.locator('.liste-questions a').first().waitFor()
  await deborde(q, 'liste du prof')
  await photo(q, '7-prof-liste')
  await q.locator('.liste-questions a').first().click()
  await q.locator('.passage .katex').first().waitFor()
  verifier(await jouable(q.locator('.fil-messages audio').last()), 'le prof peut écouter')
  await q.screenshot({ path: `${CAPTURES}/questions-${nom}-8-prof.png`, fullPage: true })
  await deborde(q, 'question du prof')
  await q.getByRole('textbox').fill('Dans le premier cas, $x+1$ et $x-2$ peuvent être négatifs tous les deux.')
  await q.getByRole('button', { name: 'Répondre' }).click()
  await q.locator('.bulle-message.de-prof .katex').first().waitFor()
  etape('Le prof voit l’endroit, l’échange, la photo, écoute le vocal et répond')
  await q.getByRole('link', { name: 'Voir dans la leçon' }).click()
  await q.locator('.repere-vise').waitFor()
  verifier((await q.locator('.repere-vise').textContent()).includes('Exercice 2'), '« Voir dans la leçon » descend au bon exercice')

  await p.goto(`${BASE}/classe/${GROUPE}/tableau`)
  await p.getByText('1 nouvelle réponse').waitFor()
  await p.getByText('1 nouvelle réponse').scrollIntoViewIfNeeded()
  await photo(p, '9-accueil')
  await p.getByRole('link', { name: /Mes questions/ }).click()
  await p.getByText('Nouvelle réponse').first().waitFor()
  await photo(p, '10-mes-questions')
  await p.locator('.liste-questions a').first().click()
  await p.getByRole('button', { name: 'J’ai compris' }).click()
  await p.getByText('Bravo, c’est compris !').waitFor()
  await deborde(p, 'question de l’élève')
  await photo(p, '11-compris')
  etape('L’élève retrouve la réponse et dit qu’il a compris')

  await p.goto(`${BASE}/classe/${GROUPE}/demo-format-4/domaine-types`)
  await p.locator('.exercice-tete').first().waitFor()
  const boutons = p.getByRole('button', { name: 'Une question sur cet exercice' })
  verifier(await boutons.count() === await p.locator('.exercice').count(), 'un bouton par exercice suivi')
  await boutons.last().click()
  await boite.locator('.cible strong').waitFor()
  await photo(p, '12-exercice-suivi')
  etape('Les exercices suivis ont aussi leur bouton')
  verifier(erreurs.length === 0, 'erreurs dans la console : ' + erreurs.join(' | '))
  console.log('Tout est bon.')
} finally { await navigateur.close() }
