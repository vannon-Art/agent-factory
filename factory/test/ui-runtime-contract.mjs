// Der UI-Runtime-Vertrag ist nur dann ein Vertrag, wenn er pruefbar ist.
// Dieser Test liest `docs-dataflow/07-ui-runtime-contract.md`, zieht die
// Routentabelle heraus und vergleicht sie mit den Route-Zweigen in
// `factory/server/`. Er startet keinen Daemon und schreibt nichts: die
// Dokumentation und der Server muessen ohne Nebenwirkung zusammenpassen.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const DOC = 'factory/docs-dataflow/07-ui-runtime-contract.md'
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const doc = fs.readFileSync(path.join(ROOT, DOC), 'utf8')
const documented = [...doc.matchAll(new RegExp(`^\\| (${METHODS.join('|')}) \\| \`([^\`]+)\` \\|`, 'gm'))]
  .map((match) => ({ method: match[1], path: match[2] }))

ok('contract.table_present', documented.length >= 25, `${documented.length} Routen dokumentiert`)
ok('contract.sse_documented', documented.some((row) => row.path === '/api/events' && row.method === 'GET'))
ok('contract.trace_documented', documented.some((row) => row.path === '/api/trace' && row.method === 'GET'))

// Alle Route-Zweige einsammeln: `route === '/api/x' && req.method === 'GET'`
// und Praefix-Zweige wie `route.startsWith('/api/jobs/')`.
const sources = [
  'factory/server.mjs',
  ...fs.readdirSync(path.join(ROOT, 'factory/server/routes'))
    .filter((name) => name.endsWith('.mjs'))
    .map((name) => `factory/server/routes/${name}`),
].map((rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8'))

const handlers = new Set()
for (const source of sources) {
  for (const match of source.matchAll(/route\s*(?:===|\.startsWith\()\s*'([^']+)'[\s\S]{0,120}?req\.method === '(GET|POST|PUT|PATCH|DELETE)'/g)) {
    handlers.add(`${match[2]} ${match[1]}`)
  }
  // `/api/health` beantwortet jede Methode; der Zweig prueft bewusst keine.
  if (source.includes("route === '/api/health'")) handlers.add('GET /api/health')
}

const concrete = (routePath) => routePath.replace(/\/:[^/]+/g, '/')
const missing = documented.filter((row) => {
  const target = concrete(row.path)
  return !handlers.has(`${row.method} ${target}`)
})
ok('contract.routes_exist', missing.length === 0,
  missing.map((row) => `${row.method} ${row.path}`).join(', ') || `${handlers.size} Handler im Server`)

// Die Auth-Klammer ist Teil des Vertrags: alles unter /api/ ausser health und
// dem OAuth-Callback braucht den Token.
const server = sources[0]
ok('contract.auth_gate', server.includes("route.startsWith('/api/')") && server.includes("'/api/health'"),
  'Auth-Klammer in server.mjs')
ok('contract.public_only_health', doc.includes('/api/github/oauth/callback') && doc.includes('`/api/health`'),
  'oeffentliche Routen dokumentiert')

// Die dokumentierten Routingfelder muessen im Snapshot stehen.
const calibration = fs.readFileSync(path.join(ROOT, 'factory/lib/routing/calibration.mjs'), 'utf8')
const snapshot = calibration.slice(calibration.indexOf('export function snapshotFor'))
for (const field of ['phase', 'brakeRpm', 'safeRpm', 'confidence']) {
  // `phase` steht als Kurzform im Snapshot (`phase,`), die anderen mit Wert.
  ok(`contract.routing_${field}`, new RegExp(`\\b${field}\\b`).test(snapshot), field)
}

// Phase-1-Ehrlichkeit im Vertrag: keine Vorschau, die den Versand
// nicht steuert; Schnellantworten senden nicht selbst; der Kopf
// zählt Wartende aus einer Quelle; die Queue benennt die Kappung.
const chatSrc = fs.readFileSync(path.join(ROOT, 'factory/web/neu/Chat.jsx'), 'utf8')
ok('contract.chat_no_fake_preview', !chatSrc.includes('Auto-Vorschau:') && !chatSrc.includes('previewIntake'), 'keine Anzeige ohne Steuerung')
ok('contract.chat_quick_prefills_only', /const quick = \(value\) => \{\s*setText\(value\)\s*\}/.test(chatSrc), 'Schnellantworten füllen nur das Feld')
const headerSrc = fs.readFileSync(path.join(ROOT, 'factory/web/neu/AppHeader.jsx'), 'utf8')
ok('contract.header_single_waiting_source', !headerSrc.includes('waitingCount +'), 'keine Doppelzählung')
const queueSrc = fs.readFileSync(path.join(ROOT, 'factory/web/neu/Queue.jsx'), 'utf8')
ok('contract.queue_names_cap', queueSrc.includes('jobsCapped') && queueSrc.includes('jobsTotal'), 'Kappung wird benannt')
const intentSrc = fs.readFileSync(path.join(ROOT, 'factory/web/neu/chat-intent.mjs'), 'utf8')
ok('contract.stop_only_as_command', intentSrc.includes('STOP_WORD') && intentSrc.includes('tokens.length === 1 || named'), 'Stop nur als Befehl')
const appSrc = fs.readFileSync(path.join(ROOT, 'factory/web/neu/NeuApp.jsx'), 'utf8')
const sceneSrc = fs.readFileSync(path.join(ROOT, 'factory/web/neu/Scene.jsx'), 'utf8')
ok('contract.selection_sync', appSrc.includes('selectedJobId') && sceneSrc.includes('onSelectJob') && queueSrc.includes('is-selected'), 'ein Auswahlmodell für Bühne und Queue')
const statusSrc = fs.readFileSync(path.join(ROOT, 'factory/lib/orchestrator/status.mjs'), 'utf8')
ok('contract.progression_unlock', appSrc.includes('firstVerifiedAt') && statusSrc.includes('firstVerifiedAt'), 'Freischaltung an Evidenz gebunden')

if (failed) {
  console.log(`${failed} Vertragspruefung(en) rot`)
  process.exit(1)
}
console.log(`UI-Runtime-Vertrag gruen (${documented.length} Routen, ${handlers.size} Handler)`)
