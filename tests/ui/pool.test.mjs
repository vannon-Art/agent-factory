// Pflichtfaelle fuer die Pool- und Verbrauchssicht der Werkstatt: Modellnamen
// ohne doppeltes Anbieterpraefix, feste Zeilen aus GET /api/pool und lesbare
// Token-/Zeitformate - ohne erfundene Werte.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { formatDuration, formatTokens, modelLabel, normalizePool } from '../../factory/app/client/pool.mjs'

export const required = [
  'ui.pool.model_label_no_double_prefix',
  'ui.pool.normalize_pool_rows',
  'ui.pool.format_tokens_and_duration',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

test('ui.pool.model_label_no_double_prefix', () => {
  eq(modelLabel('nvidia', 'nvidia/nemotron-3.5-super-vl-120b-a12b'), 'nvidia/nemotron-3.5-super-vl-120b-a12b')
  eq(modelLabel('NVIDIA', 'nvidia/modell'), 'nvidia/modell')
  eq(modelLabel('agnes', 'agnes-3.0-flash'), 'agnes/agnes-3.0-flash')
  eq(modelLabel('', 'modell'), 'modell')
  eq(modelLabel('agnes', ''), 'agnes')
  eq(modelLabel('', ''), 'kein Modell')
  const view = read('factory/app/EvolutionView.jsx')
  includes(view, 'modelLabel(')
  notOk(view.includes('view.config.providerId || \'kein Anbieter\'}/{'), 'kein rohes providerId/model-Template mehr')
  includes(view, 'getPool(workspaceId)')
  includes(read('factory/app/client/api.mjs'), "getPool: (workspace) => request(withWorkspaceQuery('/api/pool', workspace))")
  includes(read('factory/app/PoolPanel.jsx'), 'data-testid="evolution-pool"')
})

test('ui.pool.normalize_pool_rows', () => {
  const normalized = normalizePool({
    pool: [
      { id: 'alpha', name: 'Alpha', free: true, available: true, totalKeys: 3, rpmLimit: 40 },
      { id: 'beta', name: '', free: false, available: false, totalKeys: 0 },
    ],
    live: [{ providerId: 'alpha', busy: 2, waiting: 1, slots: [{ slot: 1 }, { slot: 2 }, { slot: 3 }] }],
    usage: [
      { providerId: 'alpha', model: 'alpha-modell', jobs: 2, ok: 1, failed: 1, tokens: 1500, durationMs: 5000 },
    ],
  })
  const [alpha, beta] = normalized.providers
  eq(alpha, {
    id: 'alpha', name: 'Alpha', free: true, available: true, totalKeys: 3, rpmLimit: 40,
    busy: 2, waiting: 1, slots: 3,
  })
  eq(beta, {
    id: 'beta', name: 'beta', free: false, available: false, totalKeys: 0, rpmLimit: null,
    busy: 0, waiting: 0, slots: 0,
  })
  eq(normalized.models, [{
    providerId: 'alpha', model: 'alpha-modell', label: 'alpha/alpha-modell',
    jobs: 2, ok: 1, failed: 1, tokens: 1500, durationMs: 5000,
  }])
  const empty = normalizePool(null)
  eq(empty.providers, [])
  eq(empty.models, [])
})

test('ui.pool.format_tokens_and_duration', () => {
  eq(formatTokens(0), '0')
  eq(formatTokens(950), '950')
  eq(formatTokens(1500), '1.5k')
  eq(formatTokens(2000), '2k')
  eq(formatTokens(2500000), '2.5M')
  eq(formatDuration(0), '0 ms')
  eq(formatDuration(950), '950 ms')
  eq(formatDuration(4000), '4 s')
  eq(formatDuration(65000), '1 min 5 s')
  ok(normalizePool({ pool: 'kaputt', usage: {} }).providers.length === 0, 'falsche Formen werden leer statt erfunden')
})
