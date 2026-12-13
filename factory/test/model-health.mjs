// Modell-Gesundheit: die Rueckmeldung aus echten Aufrufen.
//
// Der Befund, den dieser Test festhaelt (live am 13.12.2026): `agnes-2.0-flash`
// antwortete jeden Aufruf mit HTTP 500 `get_channel_failed` und stand im
// `routing.model` weiter ganz oben (score 1.131), weil der Ledger nur
// Job-Ergebnisse kennt und dieses Modell nie einen Job beendet hatte.
//
// Geprueft wird Verhalten, nicht die eigene Ausgabe:
//   1. Statusdeutung: 2xx gesund, 0/5xx Fehlschlag, 4xx kein Urteil.
//   2. Zwei Fehlschlaege in Folge parken, ein Erfolg loest.
//   3. Die Rangfolge zieht ein geparktes Modell unter jedes gesunde, laesst es
//      aber waehlbar, wenn es der einzige Kandidat ist.
//   4. Ein 4xx setzt den Zaehler nicht zurueck (sonst waere ein kaputter
//      Request eine Entwarnung fuer ein kaputtes Modell).
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Eigene Wegwerf-DB: die Gesundheitszeile ist Prozess- und DB-Zustand.
const TMP = mkdtempSync(path.join(os.tmpdir(), 'model-health-'))
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'factory.db')

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

try {
  const { callVerdict, noteModelCall, modelHealth, parkMsFor, resetModelHealth, HEALTH_PARK_BASE_MS } =
    await import('../lib/routing/model-health.mjs')
  const { rankCandidates } = await import('../lib/routing-policy.mjs')

  ok('health.verdict_2xx', callVerdict(200) === 'ok' && callVerdict(204) === 'ok')
  ok('health.verdict_5xx', callVerdict(500) === 'fail' && callVerdict(503) === 'fail' && callVerdict(0) === 'fail',
    `${callVerdict(500)}/${callVerdict(0)}`)
  ok('health.verdict_4xx', callVerdict(400) === 'none' && callVerdict(429) === 'none' && callVerdict(401) === 'none',
    'Request- und Limitfehler sind kein Modellurteil')

  ok('health.park_threshold', parkMsFor(1) === 0 && parkMsFor(2) === HEALTH_PARK_BASE_MS, `${parkMsFor(1)}/${parkMsFor(2)}`)
  ok('health.park_grows', parkMsFor(3) === HEALTH_PARK_BASE_MS * 2 && parkMsFor(50) === 300000,
    `${parkMsFor(3)}/${parkMsFor(50)}`)

  const first = noteModelCall({ provider: 'agnes', model: 'agnes-2.0-flash', status: 500, error: '{"error":{"code":"get_channel_failed"}}' })
  ok('health.first_fail_not_parked', first.fails === 1 && first.parked === false, JSON.stringify(first))
  const second = noteModelCall({ provider: 'agnes', model: 'agnes-2.0-flash', status: 500 })
  ok('health.second_fail_parks', second.fails === 2 && second.parked === true && second.parkUntil > Date.now(),
    `${second.fails} fails, park ${second.parkUntil - Date.now()} ms`)

  const read = modelHealth({ provider: 'agnes', model: 'agnes-2.0-flash' })
  ok('health.persisted_read', read?.fails === 2 && read.lastStatus === 500 && read.lastError.includes('get_channel_failed'),
    `${read?.fails}/${read?.lastStatus}`)

  // Ein 4xx ist kein Urteil: der Zaehler bleibt stehen, das Modell bleibt geparkt.
  const neutral = noteModelCall({ provider: 'agnes', model: 'agnes-2.0-flash', status: 400 })
  ok('health.4xx_is_not_a_verdict', neutral === null && modelHealth({ provider: 'agnes', model: 'agnes-2.0-flash' }).fails === 2)

  // Verschiedene Modelle sind getrennte Eintraege: derselbe Provider, anderes Modell.
  noteModelCall({ provider: 'agnes', model: 'agnes-2.5-flash', status: 200 })
  ok('health.per_model', modelHealth({ provider: 'agnes', model: 'agnes-2.5-flash' }).parked === false)

  // Rangfolge: geparkt verliert gegen gesund, bleibt aber waehlbar.
  const pool = [
    { providerId: 'agnes', model: { id: 'agnes-2.0-flash', contextWindow: 512000 }, keyCount: 7, freeSlots: 100 },
    { providerId: 'nvidia', model: { id: 'nvidia/nemotron-3.5-lightning-30b-a3b', contextWindow: 131072 }, keyCount: 2, freeSlots: 90 },
  ]
  const health = {
    'agnes:agnes-2.0-flash': { fails: 2, parkUntil: Date.now() + 30000 },
  }
  const ranked = rankCandidates(pool, { scope: 'planning', health })
  ok('health.parked_loses', ranked[0].providerId === 'nvidia',
    `${ranked[0].providerId}:${ranked[0].model.id} ${ranked[0].score} vor ${ranked[1].providerId} ${ranked[1].score}`)
  ok('health.parked_reason', ranked[1].reasons.parked === true && ranked[1].reasons.parkPenalty === 0.6,
    JSON.stringify({ parked: ranked[1].reasons.parked, penalty: ranked[1].reasons.parkPenalty }))

  const only = rankCandidates([pool[0]], { scope: 'planning', health })
  ok('health.parked_still_routable', only.length === 1 && only[0].reasons.parked === true,
    'kein Job ohne Route: geparkt bleibt der letzte Kandidat')

  // Abgelaufener Park ist keine Aussage mehr.
  const expired = rankCandidates(pool, {
    scope: 'planning',
    health: { 'agnes:agnes-2.0-flash': { fails: 2, parkUntil: Date.now() - 1000 } },
  })
  ok('health.park_expires', expired.find((entry) => entry.providerId === 'agnes').reasons.parked === false)

  // Ein Erfolg loest den Park: sonst waere ein einmal geparktes Modell fuer
  // immer unten, auch nach 100 sauberen Antworten.
  noteModelCall({ provider: 'agnes', model: 'agnes-2.0-flash', status: 200 })
  const healed = modelHealth({ provider: 'agnes', model: 'agnes-2.0-flash' })
  ok('health.success_clears', healed.fails === 0 && healed.parked === false && healed.oks === 1,
    `${healed.fails} fails, ${healed.oks} oks`)

  const cleared = resetModelHealth({ provider: 'agnes' })
  ok('health.reset', !cleared['agnes:agnes-2.0-flash'] && modelHealth({ provider: 'agnes', model: 'agnes-2.0-flash' }) === null)
} finally {
  // Aufraeumen: ein nicht geoeffneter Store ist kein Fehler; der Temp-Ordner ist das Ziel.
  try { const { closeDb } = await import('../lib/db.mjs'); closeDb() } catch {}
  rmSync(TMP, { recursive: true, force: true })
}

if (failed) {
  console.error(`${failed} Modell-Gesundheits-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Modell-Gesundheit gruen')
