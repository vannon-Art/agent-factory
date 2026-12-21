// Pflichtfaelle fuer den Daemon-Wecker: zieht die Warteschlange sofort nach
// dem Start und danach regelmaessig leer, laeuft nie doppelt und haelt sich
// an ein vernuenftiges Intervall aus der Umgebung.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes } from '../helpers/harness.mjs'
import { createDaemonTicker, tickIntervalFromEnv } from '../../factory/api/daemon-ticker.mjs'

export const required = [
  'api.daemon_ticker.kick_and_interval',
  'api.daemon_ticker.no_overlap_and_error',
  'api.daemon_ticker.env_interval',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

test('api.daemon_ticker.kick_and_interval', async () => {
  let calls = 0
  const ticker = createDaemonTicker({ tick: () => { calls += 1 }, intervalMs: 80 })
  eq(await ticker.kick(), true)
  eq(calls, 1)
  ticker.start()
  await sleep(10)
  eq(calls, 2, 'start stubsst sofort einen Lauf an')
  eq(ticker.active, true)
  await sleep(95)
  ok(calls >= 3, 'Intervall fragt weiter nach')
  ticker.stop()
  eq(ticker.active, false)
  const frozen = calls
  await sleep(60)
  eq(calls, frozen, 'nach stop laeuft nichts mehr')
  includes(read('factory/api/main.mjs'), 'createDaemonTicker(')
  includes(read('factory/api/main.mjs'), 'ticker?.stop?.()')
})

test('api.daemon_ticker.no_overlap_and_error', async () => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  let calls = 0
  const slow = createDaemonTicker({
    tick: () => { calls += 1; return gate },
  })
  const first = slow.kick()
  const second = slow.kick()
  await sleep(5)
  eq(calls, 1, 'waehrend eines Laufs startet kein zweiter')
  release()
  eq(await first, true)
  eq(await second, false)
  const errors = []
  const failing = createDaemonTicker({ tick: () => { throw new Error('klemmt') }, onError: (error) => errors.push(error.message) })
  eq(await failing.kick(), false, 'Fehler wird gemeldet, nicht geworfen')
  eq(errors, ['klemmt'])
})

test('api.daemon_ticker.env_interval', () => {
  eq(tickIntervalFromEnv({}), 4000)
  eq(tickIntervalFromEnv({ FACTORY_TICK_INTERVAL_MS: '1000' }), 1000)
  eq(tickIntervalFromEnv({ FACTORY_TICK_INTERVAL_MS: '250' }), 250)
  eq(tickIntervalFromEnv({ FACTORY_TICK_INTERVAL_MS: '100' }), 4000, 'zu schnell faellt auf 4 s zurueck')
  eq(tickIntervalFromEnv({ FACTORY_TICK_INTERVAL_MS: 'abc' }), 4000)
})
