// Klick-Durchlauf: jeder Hauptknopf muss am laufenden Dev-Server etwas
// Sichtbares tun. Der Host ist `npm run dev:ui` (Quellen aus `factory/web`),
// nicht das gebaute Bundle; die API kommt ueber den Proxy aus `vite.config.js`
// von einem eigenen Wegwerf-Daemon.
//
// Kein Skip, kein Umgebungs-Ausweg: fehlt Chromium, ist der Lauf rot mit
// Befehl. Ein Klick ohne pruefbare Wirkung ist ein Befund, keine Notiz.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { applyBrowserLibs } from '../tools/browser-libs.mjs'
import { freePort, startDaemon } from './daemon-fixture.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.ui-klick')
const results = []
const ok = (name, detail = '') => { results.push({ name, ok: true }); console.log(`PASS  ${name}${detail ? '  — ' + detail : ''}`) }
const fail = (name, detail = '') => { results.push({ name, ok: false }); console.log(`FAIL  ${name}${detail ? '  — ' + detail : ''}`) }
const must = (condition, message) => { if (!condition) throw new Error(message) }

applyBrowserLibs()

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitFor(check, { timeoutMs = 25000, intervalMs = 100 } = {}) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() >= deadline) return null
    await sleep(intervalMs)
  }
}

async function startDevHost(apiBase, port) {
  const child = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: ROOT,
    env: { ...process.env, FACTORY_DEV_API: apiBase },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  child.stdout.on('data', (chunk) => { log += chunk })
  child.stderr.on('data', (chunk) => { log += chunk })
  const base = `http://127.0.0.1:${port}`
  // Es gibt kein `index.html` im Repo. Der Dev-Host muss die vorhandene
  // L4-Seite ausliefern; `/` ist bei Vite leer und war deshalb nie bereit.
  const entry = base + '/factory/ui/l4.html'
  const ready = await waitFor(async () => {
    if (child.exitCode !== null) return false
    try {
      const response = await fetch(entry, { signal: AbortSignal.timeout(1000) })
      const html = await response.text()
      return response.ok && html.includes('/ui/l4-boot.js')
    // Testaufbau: ein noch nicht gestarteter Port ist der Wartezustand.
    } catch { return false }
  }, { timeoutMs: 60000 })
  if (!ready) throw new Error(`Dev-Server nicht bereit: exit=${child.exitCode} entry=${entry} log=${JSON.stringify(log.slice(-600))}`)
  return {
    base,
    entry,
    async stop() {
      if (child.exitCode === null) child.kill('SIGTERM')
      await Promise.race([new Promise((resolve) => child.once('exit', resolve)), sleep(3000)])
      if (child.exitCode === null) child.kill('SIGKILL')
    },
  }
}

async function seed(apiBase) {
  const post = (route, body) => fetch(apiBase + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then((res) => res.json())
  const session = await post('/api/sessions', { name: 'Klickprobe' })
  const thread = await post('/api/board', { body: 'Offener Punkt der Klickprobe', mentions: '', sessionId: session.id })
  // Der Vorgang haengt an der Session: der Status ist sessiongebunden, ein
  // Vorgang ohne Kapitel waere in der Liste unsichtbar.
  const job = await post('/api/jobs', { role: 'thinker', task: 'Klickprobe: Akte oeffnen', sessionId: session.id })
  // Drei Instanzen derselben Rolle: genau der Fall, in dem die Buehne vorher
  // dreimal dasselbe Etikett zeigte. `parallel` erlaubt die Wiederholung.
  const twins = []
  for (let i = 0; i < 3; i += 1) {
    twins.push(await post('/api/agents', { role: 'static-analyst', owner: 'main', parallel: true }))
  }
  if (!session?.id || !thread?.id || !job?.id) throw new Error('Seed unvollstaendig: Session, Thread und Vorgang muessen entstehen')
  if (twins.some((a) => !a?.id) || new Set(twins.map((a) => a.id)).size !== 3) throw new Error('Seed unvollstaendig: drei Instanzen derselben Rolle muessen entstehen')
  return { session, thread, job, twins }
}

const visible = (page, selector) => waitFor(async () => page.locator(selector).first().isVisible().catch(() => false))
const count = (page, selector) => page.locator(selector).count()
const textOf = (page, selector) => page.locator(selector).first().innerText().catch(() => '')
const textIn = async (page, selector) => waitFor(async () => {
  const value = await textOf(page, selector)
  return value ? value : null
})
// Die Oberflaeche setzt viele Ueberschriften in Grossbuchstaben (CSS). Der
// Test prueft den Inhalt, nicht die Schreibweise.
const includesCI = (haystack, needle) => String(haystack || '').toLowerCase().includes(String(needle).toLowerCase())

// Jeder Fall startet auf einer frischen Seite: kein Rest aus dem Vorgaenger.
const cases = [
  ['shell.laedt', async (page) => {
    must(await visible(page, '#l4-root'), 'Leitstand nicht gerendert')
    must(await count(page, '.rail-tab') === 3, 'drei Register erwartet')
  }],
  ['register.buero', async (page) => {
    await page.locator('.rail-tab', { hasText: 'Chat' }).click()
    must(await visible(page, '#p-orch-chat'), 'Buero-Pane nicht sichtbar')
    must(await page.locator('.rail-tab', { hasText: 'Chat' }).getAttribute('aria-selected') === 'true', 'Register nicht als gewaehlt markiert')
  }],
  ['register.forum', async (page) => {
    await page.locator('.rail-tab', { hasText: 'Forum' }).click()
    must(await visible(page, '#p-board'), 'Forum-Pane nicht sichtbar')
  }],
  ['register.verlauf', async (page) => {
    await page.locator('.rail-tab', { hasText: 'Verlauf' }).click()
    must(await visible(page, '.monitor-subnav'), 'Unterregister nicht sichtbar')
    must(await visible(page, '#p-ledger'), 'Vorgaenge-Pane nicht sichtbar')
  }],
  ['monitor.vorgaenge', async (page) => {
    await page.locator('.rail-tab', { hasText: 'Verlauf' }).click()
    await page.locator('.monitor-subtab', { hasText: 'Vorgänge' }).click()
    must(await visible(page, '#p-ledger'), 'Vorgaenge-Pane nicht sichtbar')
  }],
  ['monitor.strom', async (page) => {
    await page.locator('.rail-tab', { hasText: 'Verlauf' }).click()
    await page.locator('.monitor-subtab', { hasText: 'Strom' }).click()
    must(await visible(page, '#p-trace'), 'Strom-Pane nicht sichtbar')
  }],
  ['monitor.kapitel', async (page) => {
    await page.locator('.rail-tab', { hasText: 'Verlauf' }).click()
    await page.locator('.monitor-subtab', { hasText: 'Kapitel' }).click()
    must(await visible(page, '#p-chats'), 'Kapitel-Pane nicht sichtbar')
  }],
  ['buehne.gilde', async (page) => {
    await page.locator('#stage-view-router').click()
    await page.locator('#stage-view-swarm').click()
    must(await visible(page, '.pn-node'), 'Gilden-Buehne zeigt keine Figur')
  }],
  ['buehne.instanzen', async (page) => {
    // Die Buehne zeigt hoechstens sechs Figuren und sortiert nach Arbeit; die
    // fuenf Legacy-Agenten sind nicht pensionierbar und nehmen die Plaetze.
    // Fuer diesen Fall wird deshalb die Agentenliste der Statusantwort auf die
    // drei echten Instanzen gesetzt — Seed ueber den Daemon, definierter
    // Bildschirmzustand fuer die Beschriftung. Alles andere bleibt live.
    const twins = seeded.twins.map(({ id, role, owner, state, jobs, tokens }) => ({ id, role, owner, state, jobs, tokens }))
    // Der Store fragt `/api/status?sessionId=…`; das Muster muss den Query mitnehmen.
    await page.route('**/api/status*', async (route) => {
      const response = await route.fetch()
      const payload = await response.json()
      payload.agents = twins
      await route.fulfill({ response, json: payload })
    })
    await page.reload({ waitUntil: 'networkidle' })
    const nodes = page.locator('.pn-node[data-role="static-analyst"]')
    must(await waitFor(async () => (await nodes.count()) === 3, { timeoutMs: 10000 }), `drei Instanzen erwartet, gesehen: ${await nodes.count()}`)
    const plates = await nodes.evaluateAll((els) => els.map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()))
    must(plates.every((plate) => includesCI(plate, 'Sitz')), 'Sitz fehlt auf der Plakette: ' + plates.join(' | '))
    must(new Set(plates).size === 3, 'Plaketten sind nicht unterscheidbar: ' + plates.join(' | '))
    const titles = await nodes.evaluateAll((els) => els.map((el) => el.getAttribute('title') || ''))
    must(titles.every((title) => includesCI(title, 'Runenleserin')), 'Rollenetikett fehlt im Titel: ' + titles.join(' | '))
    must(!plates.some((plate) => includesCI(plate, 'static-analyst')), 'Rollenschluessel auf der Plakette: ' + plates.join(' | '))
    const basis = await textOf(page, '.baseline-pill')
    must(includesCI(basis, 'Basis:'), 'Basis-Etikett fehlt: ' + basis)
    must(!includesCI(basis, 'unbekannt'), 'Basis ist unbekannt: ' + basis)
    await page.screenshot({ path: path.join(ROOT, 'artifacts', 'ui-klick', 'klone-1440.png') })
    // Der Klick oeffnet die Akte genau dieser Figur, nicht die ihrer Doppelgaengerin.
    await nodes.nth(1).click()
    must(await visible(page, '#drawer.open'), 'Klick auf die zweite Instanz oeffnet keine Akte')
    must(includesCI(await textIn(page, '#drawer'), 'Hana'), 'Akte nennt die Figur der Instanz nicht')
  }],
  ['buehne.routing', async (page) => {
    await page.locator('#stage-view-router').click()
    must(await visible(page, '#smart-router-graph'), 'Routing-Bild nicht sichtbar')
  }],
  ['fokus.und.escape', async (page) => {
    await page.locator('#focus-toggle').click()
    must(await page.locator('#l4-root').getAttribute('data-focus') === 'on', 'Fokus nicht gesetzt')
    await page.keyboard.press('Escape')
    must(await page.locator('#l4-root').getAttribute('data-focus') === 'off', 'Escape loest den Fokus nicht')
  }],
  ['taste.slash', async (page) => {
    await page.keyboard.press('/')
    must(await page.evaluate(() => document.activeElement?.id) === 'task', '/ fokussiert das Auftragsfeld nicht')
  }],
  ['taste.c', async (page) => {
    // Der vorige Fall hat absichtlich `#task` fokussiert. Ein globaler
    // Shortcut gilt nur ausserhalb von Eingabefeldern; sonst wuerde `c`
    // als Text im Auftrag landen.
    await page.evaluate(() => document.activeElement?.blur?.())
    await page.keyboard.press('c')
    must(await page.locator('.rail-tab', { hasText: 'Chat' }).getAttribute('aria-selected') === 'true', 'c wechselt nicht ins Buero')
    must(await waitFor(async () => await page.evaluate(() => document.activeElement?.id) === 'task'), 'c fokussiert das Auftragsfeld nicht')
  }],
  ['taste.2', async (page) => {
    await page.keyboard.press('2')
    must((await page.locator('.monitor-subtab', { hasText: 'Vorgänge' }).getAttribute('class')).includes(' on'), '2 schaltet nicht auf Vorgaenge')
  }],
  ['taste.1', async (page) => {
    await page.keyboard.press('1')
    must(await page.locator('#stage-view-swarm').getAttribute('aria-selected') === 'true', '1 schaltet nicht auf die Gilde')
  }],
  ['taste.5', async (page) => {
    await page.keyboard.press('5')
    must(await page.locator('#stage-view-router').getAttribute('aria-selected') === 'true', '5 schaltet nicht auf Routing')
  }],
  ['taste.p', async (page) => {
    await page.locator('.rail-tab', { hasText: 'Verlauf' }).click()
    await page.locator('.monitor-subtab', { hasText: 'Strom' }).click()
    must((await textOf(page, '#pause')).includes('pausieren'), 'Pause-Knopf nicht im Ruhezustand')
    await page.keyboard.press('p')
    must(await waitFor(async () => (await textOf(page, '#pause')).includes('läuft weiter')), 'p pausiert den Strom nicht')
  }],
  ['taste.r', async (page) => {
    const seen = []
    page.on('request', (request) => { if (request.url().includes('/api/status')) seen.push(request.url()) })
    const before = seen.length
    await page.keyboard.press('r')
    must(await waitFor(() => seen.length > before), 'r loest keinen Status-Abruf aus')
  }],
  ['akte.modelle', async (page) => {
    await page.locator('#config').click()
    must(await visible(page, '#drawer[data-kind="config"]'), 'Modell-Akte oeffnet nicht')
    must((await textIn(page, '#drawer-body'))?.length > 20, 'Modell-Akte bleibt leer')
    await page.keyboard.press('Escape')
    must(await waitFor(async () => !(await page.locator('#drawer').isVisible())), 'Escape schliesst die Akte nicht')
    must(await page.evaluate(() => document.activeElement?.id) === 'config', 'Fokus kehrt nicht zum Ausloeser zurueck')
  }],
  ['akte.verlauf', async (page) => {
    await page.locator('#hist').click()
    must(await visible(page, '#drawer[data-kind="history"]'), 'Verlauf-Akte oeffnet nicht')
    must((await textOf(page, '#drawer-title')).includes('Ruhestand'), 'Verlauf-Akte nennt ihren Zweck nicht')
  }],
  ['akte.leistung', async (page) => {
    await page.locator('#perf-open').click()
    must(await visible(page, '#drawer[data-kind="perf"]'), 'Leistungs-Akte oeffnet nicht')
    must((await textIn(page, '#drawer-body')).includes('FPS'), 'Leistungs-Akte zeigt keinen Messwert')
  }],
  ['akte.vorgaenge', async (page) => {
    await page.locator('.rail-tab', { hasText: 'Verlauf' }).click()
    await page.locator('#jobtable-open').click()
    must(await visible(page, '#drawer[data-kind="jobtable"]'), 'Vorgangs-Akte oeffnet nicht')
    must(includesCI(await textIn(page, '#drawer-body'), 'Phasen'), 'Vorgangs-Akte zeigt keinen Bestand')
  }],
  ['akte.github', async (page) => {
    await page.locator('#sb-github-open').click()
    must(await visible(page, '#drawer[data-kind="github"]'), 'GitHub-Akte oeffnet nicht')
    must((await textIn(page, '#drawer-body')).length > 10, 'GitHub-Akte bleibt leer')
  }],
  ['halle.figur', async (page) => {
    await page.locator('#guild-open').click()
    must(await visible(page, '.gh-window'), 'Halle oeffnet nicht')
    await page.locator('.gh-fig').nth(1).click()
    must(await page.locator('.gh-fig').nth(1).getAttribute('aria-pressed') === 'true', 'Figur wird nicht gewaehlt')
    await page.keyboard.press('Escape')
    must(await waitFor(async () => !(await page.locator('.gh-window').isVisible())), 'Escape schliesst die Halle nicht')
  }],
  ['workspace.dialog', async (page) => {
    await page.locator('.sb-drop').click()
    must(await visible(page, '#workspace-add'), 'Workspace-Auswahl oeffnet nicht')
    must(await waitFor(async () => (await page.locator('#workspace-path').inputValue()).length > 0), 'Pfadfeld bleibt leer')
    await page.keyboard.press('Escape')
    must(await waitFor(async () => !(await page.locator('#workspace-add').isVisible())), 'Escape schliesst die Auswahl nicht')
  }],
  ['buehne.plaudern', async (page) => {
    const before = await textOf(page, '.l4-buehnen-bubble')
    await page.locator('#idle-dialog-open').click()
    must(await waitFor(async () => (await textOf(page, '.l4-buehnen-bubble')) !== before), 'Plaudern aendert den Buehnentext nicht')
  }],
  ['vorgang.akte', async (page) => {
    await page.locator('.rail-tab', { hasText: 'Verlauf' }).click()
    must(await visible(page, '#p-ledger .row[data-job]'), 'kein Vorgang in der Liste')
    await page.locator('#p-ledger .row[data-job]').first().click()
    must(await visible(page, '#drawer[data-kind="job"]'), 'Vorgangs-Akte oeffnet nicht')
    const body = await textIn(page, '#drawer-body')
    must(body.includes('Auftrag'), 'Akte zeigt den Auftrag nicht')
    must(!body.includes('Contract'), 'Akte zeigt rohe Arbeitsregel statt Sprache')
  }],
  ['forum.filter', async (page) => {
    await page.locator('.rail-tab', { hasText: 'Forum' }).click()
    await page.locator('.board-filters .chip', { hasText: 'Offen' }).click()
    must(await page.locator('.board-filters .chip', { hasText: 'Offen' }).getAttribute('aria-selected') === 'true', 'Filter wird nicht gesetzt')
    await page.locator('.board-filters .chip', { hasText: 'Alle' }).click()
    must(await page.locator('.board-filters .chip', { hasText: 'Alle' }).getAttribute('aria-selected') === 'true', 'Filter wird nicht zurueckgesetzt')
  }],
  ['forum.suche', async (page) => {
    await page.locator('.rail-tab', { hasText: 'Forum' }).click()
    must(await waitFor(async () => includesCI(await textOf(page, '#board-count'), 'Thread')), 'Forum meldet keinen Bestand')
    await page.locator('.board-search').fill('Klickprobe')
    must(await waitFor(async () => includesCI(await textOf(page, '#board-count'), 'Treffer')), 'Suche meldet keinen Treffer')
    await page.locator('.board-search-clear').click()
    must(await page.locator('.board-search').inputValue() === '', 'Suche wird nicht geleert')
  }],
  ['forum.thread', async (page) => {
    await page.locator('.rail-tab', { hasText: 'Forum' }).click()
    must(await visible(page, '.thread'), 'kein Thread im Forum')
    await page.locator('.thread').first().click()
    must(await visible(page, '#drawer[data-kind="thread"]'), 'Gespraechs-Akte oeffnet nicht')
    await page.locator('#drawer-body button', { hasText: 'als Ergebnis schließen' }).click()
    must(await waitFor(async () => (await count(page, '#drawer.open')) === 0), 'Schliessen laesst die Akte offen')
    must(await waitFor(async () => includesCI(await textOf(page, '.thread-tag'), 'ergebnis')), 'Thread steht nach dem Schliessen nicht als Ergebnis')
  }],
  ['forum.teamstatus', async (page) => {
    await page.locator('.rail-tab', { hasText: 'Forum' }).click()
    const toggle = page.locator('.board-status-toggle')
    must(await toggle.getAttribute('aria-expanded') === 'false', 'Team-Status startet offen')
    await toggle.click()
    must(await page.locator('.board-status-toggle').getAttribute('aria-expanded') === 'true', 'Team-Status oeffnet nicht')
  }],
  ['kapitel.anlegen', async (page) => {
    await page.locator('.rail-tab', { hasText: 'Verlauf' }).click()
    await page.locator('.monitor-subtab', { hasText: 'Kapitel' }).click()
    await page.locator('#chat-name').fill('Zweite Probe')
    await page.locator('#chat-new button[type="submit"]').click()
    must(await waitFor(async () => (await textOf(page, '#chat-count')).includes('2 ·')), 'Kapitel erscheint nicht in der Liste')
    must(await waitFor(async () => (await textOf(page, '.chatlist')).includes('Zweite Probe')), 'Kapitelname fehlt')
  }],
  ['kapitel.archiv', async (page) => {
    const before = await count(page, '.sb-archiv')
    page.once('dialog', (dialog) => dialog.accept())
    await page.locator('.sb-session .sb-act').first().click()
    must(await waitFor(async () => (await count(page, '.sb-archiv')) === before + 1), 'Archivieren legt kein Archiv-Kapitel an')
    const name = await page.locator('.sb-archiv .sb-title').first().innerText()
    await page.locator('.sb-archiv .sb-act').first().click()
    must(await waitFor(async () => includesCI(await textOf(page, '.sb-session'), name)), 'Wiederherstellen bringt das Kapitel nicht zurueck')
  }],
  ['composer.optionen', async (page) => {
    must(!(await page.locator('#role').isVisible()), 'Optionen stehen ohne Klick offen')
    await page.locator('#composer-more').click()
    must(await visible(page, '#role'), 'Optionen oeffnen nicht')
    must(await visible(page, '#session'), 'Kapitelwahl fehlt')
    await page.locator('#composer-more').click()
    must(await waitFor(async () => !(await page.locator('#role').isVisible())), 'Optionen schliessen nicht')
  }],
  ['composer.ansehen', async (page) => {
    await page.locator('#task').fill('Fasse den Status zusammen')
    must(await waitFor(async () => (await textOf(page, '.dock-mode')).includes('Nächster Schritt')), 'Vorschau sagt nicht, was der Text wird')
  }],
  ['freigaben.leer', async (page) => {
    await page.locator('#release-open').click()
    const answered = await waitFor(async () => {
      const toast = await textOf(page, '.toast')
      return toast.length > 0 || (await page.locator('#release-modal.open').count()) > 0
    })
    must(answered, 'Freigaben antworten weder mit Hinweis noch mit Fenster')
  }],
  ['status.leistung', async (page) => {
    await page.locator('#sb-perf-open').click()
    must(await visible(page, '#drawer[data-kind="perf"]'), 'Status-Karte oeffnet die Leistungsakte nicht')
  }],
  ['telefon.register', async (page) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.reload({ waitUntil: 'networkidle' })
    must(await visible(page, '#l4-root'), 'Leitstand bootet auf dem Telefon nicht')
    const forum = page.locator('.tabs a', { hasText: 'Forum' })
    must(await forum.isVisible(), 'Telefon-Navigation fehlt')
    await forum.click()
    must(await page.locator('.rail-tab', { hasText: 'Forum' }).getAttribute('aria-selected') === 'true', 'Telefon-Navigation wechselt das Register nicht')
    await page.locator('.tabs a', { hasText: 'Chat' }).click()
    must(await page.locator('.rail-tab', { hasText: 'Chat' }).getAttribute('aria-selected') === 'true', 'Telefon-Navigation fuehrt nicht ins Buero')
  }],
  ['daemon.rendert', async (page) => {
    // Der Daemon liefert den gebauten Leitstand selbst. Genau dieser Weg war
    // tot: ein 404 auf ein relativ importiertes Modul brach den Boot ab,
    // waehrend Modulzaehlung und Statuscodes gruen blieben.
    const broken = []
    const pageErrors = []
    page.on('response', (res) => { if (res.status() >= 400) broken.push(res.status() + ' ' + res.url()) })
    page.on('pageerror', (error) => pageErrors.push(String(error.message)))
    for (const [width, height, tag] of [[1440, 900, '1440'], [390, 844, '390']]) {
      await page.setViewportSize({ width, height })
      await page.goto(HTTP.api + '/', { waitUntil: 'domcontentloaded' })
      must(await visible(page, '#l4-root'), `Leitstand am Daemon rendert nicht (${tag} px)`)
      must(await count(page, 'button') > 10, `kein Knopf am Daemon gerendert (${tag} px)`)
      must(await count(page, 'img') > 0, `kein Bild am Daemon gerendert (${tag} px)`)
      must(includesCI(await textOf(page, '.rail-tab'), 'chat'), `Chat-Register fehlt am Daemon (${tag} px)`)
      await page.screenshot({ path: path.join(ROOT, 'artifacts', 'ui-klick', `daemon-${tag}.png`) })
    }
    must(!pageErrors.length, 'pageerror am Daemon: ' + pageErrors.slice(0, 3).join(' | '))
    must(!broken.length, 'fehlende Datei im Daemon: ' + broken.slice(0, 3).join(' | '))
  }],
  ['kein.doppelter.eingang', async (page) => {
    must(await count(page, '#orch-chat-input') === 0, 'zweites Auftragsfeld im Buero')
    must(await count(page, '.dock-nav-btn') === 0, 'zweite Navigation im Dock')
    must(await count(page, '#orch-chat-send') === 0, 'zweiter Senden-Knopf im Buero')
    must(await count(page, '#jobform') === 1, 'genau ein Auftragsfeld erwartet')
  }],
]

const HTTP = await (async () => {
  if (process.env.FACTORY_PREVIEW_URL) {
    const entry = new URL(process.env.FACTORY_PREVIEW_URL).href
    const base = new URL(entry).origin
    const html = await fetch(entry).then((res) => res.text())
    if (!html.includes('/ui/l4-boot.js')) throw new Error('FACTORY_PREVIEW_URL ist nicht der Dev-Host (kein Quell-Boot)')
    return { ui: base, entry, api: process.env.FACTORY_API_URL ? new URL(process.env.FACTORY_API_URL).origin : base, source: 'env:FACTORY_PREVIEW_URL', stop: async () => {} }
  }
  await rm(TMP, { recursive: true, force: true })
  // Der Dev-Port steht vor dem Daemon fest: der Daemon prueft Host und Origin
  // gegen dieselbe Allowlist, und der Proxy reicht beide unveraendert durch.
  const devPort = await freePort()
  const daemon = await startDaemon({
    root: ROOT,
    dataDir: path.join(TMP, 'data'),
    name: 'klick',
    env: {
      FACTORY_WORKERS: '0',
      FACTORY_TOKEN: '',
      FACTORY_TOKEN_REQUIRED: '',
      FACTORY_TEST_MODE: '1',
      FACTORY_EXTRA_ORIGINS: `127.0.0.1:${devPort}`,
    },
  })
  const stopDaemon = daemon.stop.bind(daemon)
  try {
    await daemon.ready()
    const host = await startDevHost(daemon.base, devPort)
    return { ui: host.base, entry: host.entry, api: daemon.base, source: 'dev-server', stop: async () => { await host.stop(); await stopDaemon() } }
  } catch (error) {
    await stopDaemon().catch(() => {})
    throw error
  }
})()

console.log(`[ui-klick] Host ${HTTP.ui} · Quelle ${HTTP.source}`)
const seeded = await seed(HTTP.api)
console.log(`[ui-klick] Saat: ${seeded.session.name}, Thread, Vorgang`)

const browser = await chromium.launch()
try {
  for (const [name, run] of cases) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    // Kalte Vite-Transformationen unter Last brauchen mehr als den 30-s-Default;
    // die Sichtbarkeits-Helfer warten ohnehin auf den gerenderten Zustand.
    page.setDefaultTimeout(90_000)
    const errors = []
    page.on('pageerror', (error) => errors.push(String(error.message)))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    try {
      await page.goto(HTTP.entry, { waitUntil: 'domcontentloaded' })
      must(await visible(page, '#l4-root'), 'Leitstand bootet nicht')
      await sleep(300)
      await run(page)
      // Ein 401 im GitHub-Panel ist der ehrliche Leerzustand ohne Verbindung;
      // der Browser protokolliert jeden 4xx-Resource als Konsolenfehler.
      const real = errors.filter((entry) => !/favicon|WebSocket|HMR|Failed to load resource/i.test(entry))
      must(!real.length, 'Seitenfehler: ' + real.slice(0, 2).join(' | '))
      ok(name)
    } catch (error) {
      const shot = path.join(TMP, `fail-${name}.png`)
      await page.screenshot({ path: shot }).catch(() => {})
      await page.locator('#drawer').isVisible().catch(() => {})
      fail(name, String(error?.message || error).split('\n')[0] + ` [Beleg ${path.relative(ROOT, shot)}]`)
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
  await HTTP.stop()
}

const failed = results.filter((entry) => !entry.ok)
console.log(`\n${results.length - failed.length}/${results.length} Prüfungen grün`)
if (failed.length) {
  console.log('Rot: ' + failed.map((entry) => entry.name).join(', '))
  process.exitCode = 1
}
