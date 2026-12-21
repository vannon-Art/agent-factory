// Pflichtfaelle fuer den Key-Router mit allen drei Deckeln: RPM (Aufrufe je
// Fenster), TPM (Tokens je Fenster, echte usage nach dem Aufruf) und Inflight
// (gleichzeitige Leases je Key). Die Uhr kommt injiziert, kein Sleep-Warten
// auf echte Fenster.
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { createKeyRouter } from '../../factory/routing/router.mjs'

export const required = [
  'routing.router.inflight_limit_two',
  'routing.router.inflight_default_one',
  'routing.router.rpm_limit_blocks',
  'routing.router.tpm_limit_blocks',
  'routing.router.record_tokens_validation',
  'routing.router.snapshot_counts_without_keys',
]

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const W = 2000

const testRouter = (clock) => createKeyRouter({
  now: () => clock.t,
  env: { FACTORY_RPM_WINDOW_MS: String(W), FACTORY_TEST_MODE: '1' },
})

const routesFor = (provider) => [{
  provider, model: 'm', keys: [{ apiKey: 'geheim-123', keyName: 'K1' }],
}]

const winner = (promise, ms = 25) => Promise.race([promise.then((value) => value), sleep(ms).then(() => null)])

test('routing.router.inflight_limit_two', async () => {
  const clock = { t: 1000 }
  const router = testRouter(clock)
  const routes = routesFor({ id: 'p', inflightLimit: 2 })
  const a = await router.acquireRoute({ routes })
  const b = await router.acquireRoute({ routes })
  eq(a.lease.apiKey, 'geheim-123')
  eq(b.lease.apiKey, 'geheim-123', 'Inflight-Deckel 2 erlaubt zwei Leases auf demselben Key')
  eq(router.stats('p').busy, 1, 'ein Key mit zwei Leases zaehlt einmal')
  // Die dritte Lease steht am Deckel und wartet.
  const pending = router.acquireRoute({ routes })
  eq(await winner(pending), null)
  a.lease.release()
  const third = await winner(pending, 60)
  ok(third && third.lease.apiKey === 'geheim-123', 'nach Freigabe kommt die dritte Lease durch')
  b.lease.release(); third.lease.release()
  eq(router.stats('p').busy, 0)
})

test('routing.router.inflight_default_one', async () => {
  const router = createKeyRouter({ now: () => 1000 })
  const routes = routesFor({ id: 'p' })
  const a = await router.acquireRoute({ routes })
  // Ohne inflightLimit gilt: ein Aufruf je Key.
  eq(await winner(router.acquireRoute({ routes })), null, 'zweite Lease muss warten')
  a.lease.release()
})

test('routing.router.rpm_limit_blocks', async () => {
  const clock = { t: 1000 }
  const router = testRouter(clock)
  const routes = routesFor({ id: 'p', rpmLimit: 1 })
  const a = await router.acquireRoute({ routes })
  a.lease.release()
  // Der Slot ist frei, aber das RPM-Fenster ist voll.
  eq(await winner(router.acquireRoute({ routes })), null)
  clock.t += W + 100
  const next = await winner(router.acquireRoute({ routes }))
  ok(next && next.lease.apiKey === 'geheim-123', 'nach dem Fenster ist der Key wieder frei')
  next.lease.release()
})

test('routing.router.tpm_limit_blocks', async () => {
  const clock = { t: 1000 }
  const router = testRouter(clock)
  const routes = routesFor({ id: 'p', tpmLimit: 100 })
  const a = await router.acquireRoute({ routes })
  ok(router.recordTokens({ providerId: 'p', apiKey: 'geheim-123', tokens: 120 }))
  a.lease.release()
  // Tokens ueber dem Deckel: der Key wartet, bis der Eintrag aus dem Fenster faellt.
  eq(await winner(router.acquireRoute({ routes })), null)
  clock.t += W + 100
  const next = await winner(router.acquireRoute({ routes }))
  ok(next && next.lease.apiKey === 'geheim-123', 'nach dem Token-Fenster ist der Key wieder frei')
  next.lease.release()
})

test('routing.router.record_tokens_validation', () => {
  const router = createKeyRouter({ now: () => 1000 })
  eq(router.recordTokens({ providerId: 'p', apiKey: 'k1', tokens: 0 }), false)
  eq(router.recordTokens({ providerId: 'p', apiKey: 'k1', tokens: -5 }), false)
  eq(router.recordTokens({ providerId: 'p', apiKey: 'k1', tokens: 'quatsch' }), false)
  eq(router.recordTokens({ providerId: 'p', tokens: 10 }), false)
  ok(router.recordTokens({ providerId: 'p', apiKey: 'k1', tokens: 25 }))
})

test('routing.router.snapshot_counts_without_keys', async () => {
  const router = createKeyRouter({ now: () => 1000 })
  const routes = routesFor({ id: 'p' })
  const a = await router.acquireRoute({ routes })
  router.recordTokens({ providerId: 'p', apiKey: 'geheim-123', tokens: 42 })
  const snap = router.snapshot()
  eq(snap.length, 1)
  eq(snap[0].providerId, 'p')
  eq(snap[0].busy, 1)
  eq(snap[0].slots.length, 1)
  eq(snap[0].slots[0].used, 1)
  eq(snap[0].slots[0].tokens, 42)
  notOk(JSON.stringify(snap).includes('geheim-123'), 'Snapshot traegt keine Key-Werte')
  a.lease.release()
})
