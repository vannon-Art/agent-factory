// Coin-Ledger: Agent Coins entstehen aus echten XP (4 XP = 1 Coin),
// je Rolle geminted. Der Zielstand der Rolle steht im ref_key
// (`mint:role:<rolle>:<ziel>`), dadurch ist erneutes Minten nach Replay
// oder Neustart idempotent — eine XP-Zeile kann nie zweimal praegen.
// Ausgaben (spaetere Zuege) sind negative Eintraege mit eigenem
// Belegschluessel; der Kontostand ist immer die Summe des Ledgers.

import { all, get, run, tx } from '../db.mjs'
import { nowIso } from '../store.mjs'

export const XP_PER_COIN = 4

function balanceNow() {
  return Number(get('SELECT COALESCE(SUM(amount), 0) AS s FROM coin_ledger')?.s || 0)
}

function mintedByRole() {
  const minted = new Map()
  for (const row of all("SELECT role, COALESCE(SUM(amount), 0) AS minted FROM coin_ledger WHERE kind = 'mint' GROUP BY role")) {
    minted.set(row.role, Number(row.minted || 0))
  }
  return minted
}

// Praegt den Fehlbetrag je Rolle bis floor(xp / 4). Laeuft im globalen
// Store wie das XP-Ledger; gibt die Zahl neuer Eintraege zurueck.
export function mintCoins() {
  let minted = 0
  tx(() => {
    const roleRows = all(
      'SELECT role, COALESCE(SUM(xp_delta), 0) AS xp FROM progression_ledger GROUP BY role',
    )
    const already = mintedByRole()
    let balance = balanceNow()
    for (const row of roleRows) {
      const xp = Math.max(0, Number(row.xp || 0))
      const target = Math.floor(xp / XP_PER_COIN)
      const delta = target - Number(already.get(row.role) || 0)
      if (delta <= 0) continue
      balance += delta
      const latest = get(
        'SELECT agent_id, source_key FROM progression_ledger WHERE role = ? ORDER BY created_at DESC, id DESC LIMIT 1',
        row.role,
      )
      const res = run(
        `INSERT OR IGNORE INTO coin_ledger
         (ref_key, kind, amount, balance_after, role, agent_id, ref_id, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        `mint:role:${row.role}:${target}`,
        'mint',
        delta,
        balance,
        row.role,
        latest?.agent_id || null,
        latest?.source_key || null,
        `${XP_PER_COIN} XP = 1 Coin (Rolle ${row.role}, ${xp} XP)`,
        nowIso(),
      )
      if (res.changes) minted += 1
      else balance -= delta
    }
  }, 'global')
  return minted
}

// Atomare Abbuchung: Belegschluessel `spend:<requestId>` macht Wiederholung
// wirkungslos (zweiter Aufruf meldet duplicate statt erneut zu buchen),
// der Kontostand kann nie negativ werden. Laeuft in der umgebenden
// Transaktion mit, wenn der Aufrufer bereits eine geoeffnet hat.
export function spendCoins({ amount, requestId, reason = '', role = null, agentId = null } = {}) {
  const ref = `spend:${String(requestId || '').trim()}`
  if (!String(requestId || '').trim()) {
    throw Object.assign(new Error('requestId ist Pflicht (Idempotenz-Schlüssel)'), { code: 'bad_request' })
  }
  const value = Math.trunc(Number(amount || 0))
  if (!Number.isFinite(value) || value <= 0) {
    throw Object.assign(new Error('Betrag ist ungültig'), { code: 'bad_request' })
  }
  return tx(() => {
    const existing = get('SELECT * FROM coin_ledger WHERE ref_key = ?', ref)
    if (existing) return { entry: existing, charged: 0, duplicate: true }
    const balance = balanceNow()
    if (balance < value) {
      throw Object.assign(
        new Error(`Zu wenig Coins: ${balance} vorhanden, ${value} nötig`),
        { code: 'coins_insufficient', status: 402 },
      )
    }
    run(
      `INSERT INTO coin_ledger
       (ref_key, kind, amount, balance_after, role, agent_id, ref_id, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ref, 'spend', -value, balance - value, role, agentId, String(requestId), reason, nowIso(),
    )
    return { entry: get('SELECT * FROM coin_ledger WHERE ref_key = ?', ref), charged: value, duplicate: false }
  }, 'global')
}

export function coinView(limit = 20) {
  const totals = get(
    `SELECT COALESCE(SUM(amount), 0) AS balance,
            COALESCE(SUM(CASE WHEN kind = 'mint' THEN amount ELSE 0 END), 0) AS minted,
            COALESCE(SUM(CASE WHEN kind = 'spend' THEN amount ELSE 0 END), 0) AS spent
     FROM coin_ledger`,
  ) || {}
  const entries = all(
    'SELECT id, kind, amount, balance_after, role, agent_id, ref_id, reason, created_at FROM coin_ledger ORDER BY id DESC LIMIT ?',
    Math.max(1, Math.min(100, Number(limit) || 20)),
  ).map((row) => ({
    id: row.id,
    kind: row.kind,
    amount: row.amount,
    balanceAfter: row.balance_after,
    role: row.role,
    agentId: row.agent_id,
    refId: row.ref_id,
    reason: row.reason,
    createdAt: row.created_at,
  }))
  return {
    balance: Number(totals.balance || 0),
    minted: Number(totals.minted || 0),
    spent: Number(totals.spent || 0),
    xpPerCoin: XP_PER_COIN,
    entries,
  }
}
