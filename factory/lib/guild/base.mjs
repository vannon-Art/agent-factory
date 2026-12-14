// base.mjs — aus guild.mjs gezogen (Basis 4776aa5).
// Bloecke sind zeilengleich verschoben; nur Importe und Exportliste sind neu.

import path from 'node:path'
import { createHash } from 'node:crypto'
import { FACTORY_DIR, ROOT } from '../store.mjs'

// GUILD_CAP ist die harte Decke, GUILD_TARGET die Groesse, mit der eine neue
// Installation startet: 30 Personen, damit fuer jeden Scope geschultes
// Personal da ist. TEAM_SIZE ist die Room-Mannschaft (maximal 12).
export const GUILD_CAP = 100
export const GUILD_TARGET = 30
export const TEAM_SIZE = 12
export const GUILD_LINE_KINDS = Object.freeze(['status', 'idle', 'stage'])
export const GUILD_CSV_HEADER = 'id,identity_key,provider,model,name,icon,role,tone,skills,status_line,idle_line,stage_line,active,updated_at'

const DATA_DIR = process.env.FACTORY_DATA_DIR
  ? path.resolve(ROOT, process.env.FACTORY_DATA_DIR)
  : path.join(FACTORY_DIR, 'data')
const GUILD_CSV = path.join(DATA_DIR, 'guild-identities.csv')
const MAX_TEXT = 500
function cleanText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT)
}

function digest(value) {
  return createHash('sha1').update(String(value)).digest('hex').slice(0, 20)
}

function hashInt(value) {
  return createHash('sha1').update(String(value)).digest().readUInt32BE(0)
}

function normalized(value) {
  return String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function tokenSet(value) {
  return new Set(normalized(value).split(' ').filter(Boolean))
}

function similarity(a, b) {
  const left = tokenSet(a)
  const right = tokenSet(b)
  if (!left.size && !right.size) return 1
  let shared = 0
  for (const token of left) if (right.has(token)) shared += 1
  return shared / (left.size + right.size - shared || 1)
}

function parseJson(value, fallback = {}) {
  try {
    const parsed = JSON.parse(value || '')
    return parsed && typeof parsed === 'object' ? parsed : fallback
  } catch {
    return fallback
  }
}

export { GUILD_CSV, cleanText, digest, hashInt, normalized, similarity, parseJson }
