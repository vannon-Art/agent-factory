// Drei Stellen fingen Fehler und taten nichts. Ein Kommentar ist kein Beleg:
// jede Stelle loggt jetzt, und dieser Lauf loest den Fehlerpfad je Stelle aus.
//
//   1. `factory/ui/store.js` — ein Abonnent wirft in `notify`.
//   2. `factory/ui/events-client.js` — ein unlesbares Event im Stream.
//   3. `factory/lib/orchestrator/pool.mjs` — die Scoring-Probe scheitert.
//
// Der Gate-Test fuer leere Catches (`catch-hygiene.mjs`) bleibt daneben
// bestehen; hier steht die Zeile, dort der Grund.
import { rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { register } from 'node:module'

const DB = path.join(os.tmpdir(), `catch-logs-${process.pid}.db`)
process.env.FACTORY_DB = DB
process.env.FACTORY_DATA_DIR = path.dirname(DB)
process.env.FACTORY_TOKEN = ''
process.env.FACTORY_TOKEN_REQUIRED = ''
// Hermetik: eine wiederverwendete PID darf keine alten Ereignisse finden —
// sonst zaehlt der Lauf seine eigenen Zeilen doppelt (gemessen im Gate).
for (const suffix of ['', '-wal', '-shm']) rmSync(DB + suffix, { force: true })

register(new URL('./ui-app-loader.mjs', import.meta.url))

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}
const text = (args) => args.map((arg) => (arg instanceof Error ? arg.message : String(arg))).join(' ')

const { createStore } = await import('../ui/store.js')
const { createEventsClient } = await import('../ui/events-client.js')
const { recordOutcomeQuietly } = await import('../lib/orchestrator/pool.mjs')
const { tail } = await import('../lib/trace.mjs')

// --- 1. Store: ein werfender Abonnent hinterlaesst eine Zeile ---------------
const storeLines = []
const originalError = console.error
console.error = (...args) => storeLines.push(text(args))
try {
  const store = createStore({ env: {}, apiFn: async () => ({}) })
  store.subscribe(() => { throw new Error('abonnent kaputt') })
  store.setState({ boardLoaded: true })
} finally {
  console.error = originalError
}
ok('catch.store_subscriber_logged',
  storeLines.some((line) => line.includes('store.notify') && line.includes('abonnent kaputt')),
  storeLines.join(' | ').slice(0, 160) || 'keine Zeile')

// --- 2. Event-Client: ein kaputter Frame hinterlaesst eine Zeile -----------
const source = { addEventListener: () => {}, close: () => {}, onmessage: null }
const client = createEventsClient({
  api: async () => ({ events: [] }),
  EventSourceCtor: function Ctor() { return source },
  onEvent: () => {},
  onConnectionChange: () => {},
})
const clientLines = []
const originalWarn = console.warn
console.warn = (...args) => clientLines.push(text(args))
try {
  await client.start()
  source.onmessage?.({ data: '{kaputt' })
} finally {
  console.warn = originalWarn
  client.stop()
}
ok('catch.events_frame_logged',
  clientLines.some((line) => line.includes('unlesbares Event') && line.includes('{kaputt')),
  clientLines.join(' | ').slice(0, 160) || 'keine Zeile')

// --- 3. Pool: eine gescheiterte Scoring-Probe steht im Trace ----------------
await recordOutcomeQuietly({ id: 'job-catch-log', role: 'editor' }, () => { throw new Error('ledger kaputt') })
const events = await tail(20)
const hit = events.filter((event) => event.type === 'job.outcome_error' && event.jobId === 'job-catch-log')
ok('catch.pool_outcome_logged',
  hit.length === 1 && hit[0].fehler === 'ledger kaputt',
  hit.length ? JSON.stringify(hit[0]).slice(0, 180) : `keine job.outcome_error-Zeile (${events.length} gelesen)`)

console.log(`Catch-Logs: ${failed} Fehler`)
process.exit(failed ? 1 : 0)
