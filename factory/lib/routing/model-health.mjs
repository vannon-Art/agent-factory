// Modell-Gesundheit: was ein echter Aufruf ueber ein Modell sagt.
//
// Der Score-Ledger (`scoring/ledger.mjs`) lernt aus **Job**-Ergebnissen. Ein
// Job, der auf Route 2 fertig wird, schreibt seine Zeile fuer Route 2 — die
// Route, die vorher mit HTTP 500 gestorben ist, bleibt ohne Aussage. Live am
// 13.12.2026: `agnes-2.0-flash` beantwortete jeden Aufruf mit
// `500 get_channel_failed` und blieb trotzdem der bestbewertete Kandidat
// (score 1.131 in `routing.model`), weil es fuer dieses Modell nur
// Erfolgs-Jobs gab. Jeder Job verbrannte einen Aufruf und wartete auf den
// Wechsel.
//
// Diese Tabelle ist die fehlende Rueckmeldung: sie zaehlt die Aufrufe, nicht
// die Jobs, und parkt ein Modell nach zwei Fehlschlaegen in Folge. Geparkt
// heisst nicht gesperrt: `rankCandidates` zieht es nach unten, es bleibt aber
// waehlbar, wenn nichts anderes da ist. Ein hartes Filter waere ein Job ohne
// Route — dieser Fehler waere schlimmer als der, den er verhindert.
import { get, run, all, withGlobal } from '../db.mjs'
import { nowIso } from '../store.mjs'

// Ein einzelner 502 ist ein Vorfall beim Provider, kein Modellurteil. Erst der
// zweite Fehlschlag in Folge parkt; ein Erfolg setzt den Zaehler zurueck.
export const HEALTH_FAIL_THRESHOLD = 2
export const HEALTH_PARK_BASE_MS = 30_000
export const HEALTH_PARK_MAX_MS = 300_000

const CACHE_MS = 1000
let cache = { at: 0, value: null }

export const healthKey = (provider, model) => `${provider}:${model}`

// Welcher Status ist ein Urteil ueber das Modell?
//  2xx            -> gesund
//  0 (Netz)       -> Fehlschlag: kein Byte angekommen
//  >= 500         -> Fehlschlag: der Provider hat das Modell nicht bedient
//  4xx            -> kein Urteil: der Request war falsch, nicht das Modell
export function callVerdict(status) {
  const code = Number(status)
  if (code >= 200 && code < 300) return 'ok'
  if (code === 0 || code >= 500) return 'fail'
  return 'none'
}

export function parkMsFor(fails) {
  if (!Number.isFinite(fails) || fails < HEALTH_FAIL_THRESHOLD) return 0
  const step = fails - HEALTH_FAIL_THRESHOLD
  return Math.min(HEALTH_PARK_MAX_MS, HEALTH_PARK_BASE_MS * 2 ** step)
}

// Ein Aufruf, ein Eintrag. Kein Job, kein Contract, keine Rolle: hier steht
// nur, ob das Modell geantwortet hat.
export function noteModelCall({ provider, model, status = 0, error = '' } = {}) {
  if (!provider || !model) return null
  const verdict = callVerdict(status)
  if (verdict === 'none') return null
  const at = Date.now()
  const result = withGlobal(() => {
    const row = get('SELECT fails, oks FROM model_health WHERE provider = ? AND model = ?', provider, model)
    const oks = Number(row?.oks) || 0
    if (verdict === 'ok') {
      run(
        `INSERT INTO model_health(provider, model, fails, oks, last_status, last_error, park_until, updated_at)
         VALUES (?, ?, 0, 1, ?, '', 0, ?)
         ON CONFLICT(provider, model) DO UPDATE SET
           fails = 0, oks = oks + 1, last_status = excluded.last_status,
           last_error = '', park_until = 0, updated_at = excluded.updated_at`,
        provider, model, Number(status), nowIso(),
      )
      return { provider, model, fails: 0, oks: oks + 1, parked: false, parkUntil: 0 }
    }
    const fails = (Number(row?.fails) || 0) + 1
    const parkUntil = at + parkMsFor(fails)
    // Ein Fehlschlag ist kein `ok`: vorher schrieb die INSERT-Zeile `oks = 1`
    // und der erste 500 zaehlte als gesunde Antwort.
    // Der Grund bleibt stehen, wenn der naechste Fehlschlag keinen Text hat:
    // die Zeile ist da, um zu sagen, WARUM geparkt wurde.
    run(
      `INSERT INTO model_health(provider, model, fails, oks, last_status, last_error, park_until, updated_at)
       VALUES (?, ?, ?, 0, ?, ?, ?, ?)
       ON CONFLICT(provider, model) DO UPDATE SET
         fails = excluded.fails, last_status = excluded.last_status,
         last_error = CASE WHEN excluded.last_error <> '' THEN excluded.last_error ELSE model_health.last_error END,
         park_until = excluded.park_until,
         updated_at = excluded.updated_at`,
      provider, model, fails, Number(status), String(error || '').slice(0, 300), parkUntil, nowIso(),
    )
    return { provider, model, fails, oks, parked: parkUntil > at, parkUntil }
  })
  cache.at = 0
  return result
}

// Lesesicht fuer die Rangfolge und die API. Ein Eintrag ohne Parkzeit ist
// gesund; `parked` wird beim Lesen gegen die Uhr gerechnet, nicht gespeichert
// — ein abgelaufener Park ist keine Aussage mehr.
export function modelHealthMap(now = Date.now()) {
  if (cache.value && now - cache.at < CACHE_MS) return cache.value
  const value = withGlobal(() => {
    const out = {}
    for (const row of all('SELECT provider, model, fails, oks, last_status, last_error, park_until, updated_at FROM model_health')) {
      out[healthKey(row.provider, row.model)] = {
        provider: row.provider,
        model: row.model,
        fails: Number(row.fails) || 0,
        oks: Number(row.oks) || 0,
        lastStatus: row.last_status === null ? null : Number(row.last_status),
        lastError: row.last_error || '',
        parkUntil: Number(row.park_until) || 0,
        parked: Number(row.park_until) > now,
        updatedAt: row.updated_at,
      }
    }
    return out
  })
  cache = { at: now, value }
  return value
}

export function modelHealth({ provider, model, now = Date.now() } = {}) {
  return modelHealthMap(now)[healthKey(provider, model)] || null
}

// Nach einem Key-Reload ist ein Modell nicht automatisch wieder gesund: der
// Key war nicht die Ursache eines 500. Ein bewusster Reset bleibt ein eigener
// Befehl, damit ein reparierter Provider nicht durch einen Neustart still
// wieder nach oben rutscht.
export function resetModelHealth({ provider = '', model = '' } = {}) {
  withGlobal(() => {
    if (provider && model) run('DELETE FROM model_health WHERE provider = ? AND model = ?', provider, model)
    else if (provider) run('DELETE FROM model_health WHERE provider = ?', provider)
    else run('DELETE FROM model_health')
  })
  cache.at = 0
  return modelHealthMap()
}
