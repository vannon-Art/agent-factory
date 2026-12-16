// Gacha: Coins ziehen Agentenkarten, Karten rekrutieren neue Instanzen.
// Starterteam bleibt immer verfügbar (Ziehen ist nie Pflicht). Jeder Zug
// ist atomar: Abbuchung (idempotent je requestId), Pull-Zeile und neue
// persistente Agenteninstanz entstehen in derselben Transaktion —
// schlägt ein Teil fehl, wird nichts gebucht und niemand rekrutiert.

import { createHash } from 'node:crypto'
import { all, get, run, tx } from './db.mjs'
import { nowIso } from './store.mjs'
import { CORE, ROLE_CAST, CAST_ROLES } from '../ui/cast.js'
import { insertAgent } from './agent-repo.mjs'
import { mintCoins, coinView, spendCoins, XP_PER_COIN } from './progression/coins.mjs'
import { emitEvent } from './events/emit.mjs'

export const GACHA_COST = 10

// Kartenpool aus der Cast-Wahrheit: Kernfiguren (Seltenheit core, Gewicht 1)
// und benannte Rollen (standard, Gewicht 3). Keine erfundenen Personas.
export const GACHA_CARDS = Object.freeze([
  ...CORE.map((entry) => Object.freeze({
    key: entry.id,
    personaId: entry.id,
    name: entry.name,
    role: entry.role,
    tone: entry.tone,
    perspective: entry.perspective || null,
    rarity: 'core',
    weight: 1,
  })),
  ...CAST_ROLES
    .filter((role) => !CORE.some((entry) => entry.role === role) && !role.startsWith('legacy-'))
    .map((role) => Object.freeze({
      key: role,
      personaId: role,
      name: ROLE_CAST[role]?.name || role,
      role,
      tone: ROLE_CAST[role]?.tone || null,
      perspective: null,
      rarity: 'standard',
      weight: 3,
    })),
])

function drawCard(seed = '') {
  const total = GACHA_CARDS.reduce((sum, card) => sum + card.weight, 0)
  // Deterministisch aus der Zug-ID: dieselbe ID zieht dieselbe Karte.
  // Zufall bleibt nur in der ID selbst (vom Aufrufer erzeugt); die
  // Ziehung ist nachvollziehbar statt hinter einer Zufallszahl versteckt.
  const ticket = createHash('sha256').update(String(seed)).digest().readUInt32BE(0) % total
  for (const card of GACHA_CARDS) {
    if (ticket < card.weight) return card
    ticket -= card.weight
  }
  return GACHA_CARDS[GACHA_CARDS.length - 1]
}

function pullRow(row) {
  if (!row) return null
  const card = GACHA_CARDS.find((entry) => entry.key === row.card_key)
  return {
    requestId: row.request_id,
    cardKey: row.card_key,
    cardName: card?.name || row.card_key,
    role: row.card_role,
    rarity: row.rarity,
    agentId: row.agent_id,
    cost: row.cost,
    createdAt: row.created_at,
  }
}

export function pullGacha({ requestId } = {}) {
  const id = String(requestId || '').trim().slice(0, 120)
  if (!id) {
    throw Object.assign(new Error('requestId ist Pflicht (Idempotenz-Schlüssel)'), { code: 'bad_request' })
  }
  mintCoins()
  let created = null
  tx(() => {
    const existing = get('SELECT * FROM gacha_pulls WHERE request_id = ?', id)
    if (existing) return
    const card = drawCard(id)
    const spend = spendCoins({
      amount: GACHA_COST,
      requestId: id,
      reason: `Gacha-Zug (${card.name})`,
      role: card.role,
    })
    if (spend.duplicate) return
    const agent = insertAgent(card.role, 'main', null, null, { team: 'gacha' })
    run(
      `INSERT INTO gacha_pulls (request_id, card_key, card_role, rarity, agent_id, cost, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id, card.key, card.role, card.rarity, agent.id, GACHA_COST, nowIso(),
    )
    created = { card, agent }
  }, 'global')
  const row = get('SELECT * FROM gacha_pulls WHERE request_id = ?', id)
  if (created) {
    emitEvent('gacha.pull', {
      requestId: id,
      cardKey: created.card.key,
      cardName: created.card.name,
      role: created.card.role,
      rarity: created.card.rarity,
      agentId: created.agent.id,
      cost: GACHA_COST,
    }, { dedupeKey: `gacha:${id}`, correlationId: `agent:${created.agent.id}` })
  }
  return {
    duplicate: !created,
    pull: pullRow(row),
    balance: coinView(1).balance,
  }
}

export function gachaView(limit = 20) {
  mintCoins()
  const pulls = all(
    'SELECT * FROM gacha_pulls ORDER BY id DESC LIMIT ?',
    Math.max(1, Math.min(100, Number(limit) || 20)),
  ).map(pullRow)
  return {
    cost: GACHA_COST,
    xpPerCoin: XP_PER_COIN,
    balance: coinView(1).balance,
    cards: GACHA_CARDS,
    pulls,
  }
}
