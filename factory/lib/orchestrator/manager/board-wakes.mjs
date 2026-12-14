// Board-Pings: parken statt verlieren. Ein Ping, der im Takt nicht zugestellt
// werden kann, liegt als Liste in `meta` und kommt im naechsten Batch wieder.
import { get, run } from '../../db.mjs'
import { nowIso } from '../../store.mjs'
import { trace } from '../../trace.mjs'
import { WAKE_TYPES, wakesManager } from './activity.mjs'

const PENDING_BOARD_KEY = 'manager_pending_board_wake'

// Ein parkender Ping war bisher genau einer. Zwei Pings in einem Tick hiessen:
// der zweite wurde nie zugestellt. Deshalb ist der Speicher jetzt eine Liste;
// das alte Objekt-Format wird weiter gelesen (Bestandsinstallationen).
function writePendingList(list) {
  if (!list.length) {
    run(`DELETE FROM meta WHERE key = '${PENDING_BOARD_KEY}'`)
    return
  }
  run(
    `INSERT INTO meta(key, value) VALUES ('${PENDING_BOARD_KEY}', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    JSON.stringify(list),
  )
}

export function pendingBoardWakes() {
  let parsed = null
  try { parsed = JSON.parse(get(`SELECT value FROM meta WHERE key = '${PENDING_BOARD_KEY}'`)?.value || 'null') } catch { return [] }
  const list = Array.isArray(parsed) ? parsed : parsed ? [parsed] : []
  const fresh = list.filter((item) => item && item.seq && item.at &&
    Date.now() - new Date(item.at).getTime() <= 7 * 24 * 60 * 60 * 1000)
  if (fresh.length !== list.length) writePendingList(fresh)
  return fresh
}

export function pendingBoardWake() {
  return pendingBoardWakes()[0] || null
}

export function setPendingBoardWake(value) {
  if (!value) return writePendingList([])
  writePendingList(Array.isArray(value) ? value : [value])
}

// Zustellung aller adressierten Board-Pings eines Batches. Der Aufrufer gibt
// die Zustellfunktion; dadurch ist der Pfad ohne Heartbeat, Session und
// Provider testbar. Rueckgabe: wie viele zugestellt wurden, was parkt und bis
// zu welcher seq der Cursor gefahrlos vorlaufen darf.
export async function drainBoardWakes(activity, deliver) {
  const fromActivity = (activity?.rows || [])
    .filter((row) => WAKE_TYPES.has(row.type) && wakesManager(row))
    .map((row) => ({ type: row.type, data: row.data, seq: Number(row.seq), at: row.at }))
  const items = []
  const seen = new Set()
  for (const item of [...fromActivity, ...pendingBoardWakes().map((entry) => ({ ...entry, pending: true }))]) {
    if (!item?.seq || seen.has(item.seq)) continue
    seen.add(item.seq)
    items.push(item)
  }
  const remaining = []
  let delivered = 0
  for (const item of items) {
    let ok = false
    try {
      ok = Boolean(await deliver(item))
    } catch (error) {
      await trace('manager.activity_wake_error', { type: item.type, fehler: error.message, eventSeq: item.seq })
    }
    if (ok) delivered += 1
    else remaining.push({ type: item.type, data: item.data, seq: item.seq, at: item.at || nowIso() })
  }
  setPendingBoardWake(remaining.length ? remaining : null)
  const cursor = Number(activity?.newest) || 0
  // Der Cursor folgt der verarbeiteten Leseseite, nicht der neuesten Zeile:
  // alles bis hierher wurde zugestellt oder liegt in der Pending-Liste. Der
  // naechste Batch holt den Rest; nichts faellt zwischen zwei Ticks heraus.
  if (cursor) {
    run(`INSERT INTO meta(key, value) VALUES ('manager_activity_cursor', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`, String(cursor))
  }
  return { delivered, remaining: remaining.length, cursor }
}
