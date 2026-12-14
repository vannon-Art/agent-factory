// Statische Routing-Matrix: keine Modellaufrufe, keine Secrets, kein Netz.
// Vergleicht Arbeitsreihenfolgen und Worker-Zahlen mit derselben Politik, die
// der Daemon fuer die Provider-/Modellwahl benutzt.
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { classifyTask, rankCandidates, vectorScore } from '../lib/routing-policy.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const config = JSON.parse(await readFile(path.join(ROOT, 'factory', 'config.json'), 'utf8'))
const providers = JSON.parse(await readFile(path.join(ROOT, 'factory', 'providers', 'index.json'), 'utf8'))
const failures = []
const rows = []

function assert(name, condition, detail = '') {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failures.push(name)
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const freeProviders = providers.filter((p) => p.free && !p.retired && p.id !== 'ollama' && p.id !== 'lmstudio')
const baseProviders = freeProviders.slice(0, 3).map((p, index) => ({
  providerId: p.id,
  model: { id: p.defaultModel, contextWindow: p.contextWindow, free: true },
  keys: index === 0 ? 2 : 1,
  rpm: p.rpmLimit || 20,
}))

function simulate({ workers, order, providers: pool, scores = {} }) {
  let assigned = {}
  let active = 0
  let maxActive = 0
  let blocked = 0
  const used = new Set()
  for (const role of order) {
    const scope = classifyTask(role, role)
    const candidates = pool.map((p) => {
      const already = assigned[p.providerId] || 0
      return {
        providerId: p.providerId,
        model: p.model,
        keyCount: p.keys,
        freeSlots: Math.max(0, p.keys * p.rpm - already),
      }
    })
    const ranked = rankCandidates(candidates, { scope, scores, assigned })
    const winner = ranked.find((candidate) => candidate.freeSlots > 0)
    if (!winner) {
      blocked += 1
      continue
    }
    assigned[winner.providerId] = (assigned[winner.providerId] || 0) + 1
    used.add(winner.providerId)
    active += 1
    maxActive = Math.max(maxActive, active)
    if (active >= workers) active = 0
  }
  return { workers, maxActive, blocked, providersUsed: used.size, assigned }
}

const orders = {
  'plan-first': ['thinker', 'code-researcher', 'crosscheck', 'test-agent', 'gate', 'crosscheck'],
  'research-first': ['code-researcher', 'thinker', 'crosscheck', 'test-agent', 'gate', 'crosscheck'],
  'test-first': ['test-agent', 'thinker', 'code-researcher', 'crosscheck', 'gate', 'crosscheck'],
}

for (const workers of [1, Number(config.workers) || 3, 6]) {
  for (const [orderName, order] of Object.entries(orders)) {
    const result = simulate({ workers, order, providers: baseProviders })
    rows.push({ workers, order: orderName, ...result })
    if (workers === 3 && orderName === 'plan-first') {
      assert('matrix.spread', result.providersUsed >= 2, `${result.providersUsed} Provider bei 3 Workern`)
      assert('matrix.no_429', result.blocked === 0, `${result.blocked} blockierte Jobs`)
      assert('matrix.parallel', result.maxActive >= 3, `max ${result.maxActive} aktiv`)
    }
  }
}

const learned = {
  [`general|${baseProviders[1].providerId}|${baseProviders[1].model.id}`]: {
    attempts: 8,
    vector: { quality: 0.95, reliability: 0.95, speed: 0.9, efficiency: 0.9, availability: 0.9 },
  },
  [`general|${baseProviders[0].providerId}|${baseProviders[0].model.id}`]: {
    attempts: 8,
    vector: { quality: 0.2, reliability: 0.2, speed: 0.2, efficiency: 0.2, availability: 0.2 },
  },
}
const learnedRank = rankCandidates(baseProviders.map((p) => ({
  providerId: p.providerId,
  model: p.model,
  keyCount: p.keys,
  freeSlots: p.keys * p.rpm,
})), { scope: 'general', scores: learned })
assert('matrix.learning', learnedRank[0].providerId === baseProviders[1].providerId, learnedRank[0].providerId)
assert('matrix.vector', vectorScore(learnedRank[0].reasons.vector) > 0.8, String(learnedRank[0].quality))

assert('matrix.config.workers', Number(config.workers) === 3, String(config.workers))
assert('matrix.config.providers', baseProviders.every((p) => p.model.id && p.rpm > 0), baseProviders.map((p) => p.providerId).join(','))

console.log('\n## Konfigurationsvergleich (statisch)')
console.table(rows.map((row) => ({
  workers: row.workers,
  order: row.order,
  maxActive: row.maxActive,
  providers: row.providersUsed,
  blocked: row.blocked,
})))
if (failures.length) {
  console.error(`\n${failures.length} Routing-Pruefung(en) rot: ${failures.join(', ')}`)
  process.exit(1)
}
console.log(`\n${rows.length} Szenarien · ${failures.length} Fehler · getestete Worker: 1/${config.workers}/6`)
