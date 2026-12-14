// Empirische Reasoning-Stufe: Heuristik als Startwert, Ledger als Vergleich.
// Die Stichproben sind Jobs, keine Modellaufrufe — und nur solche, in denen eine
// Modellantwort zurueckkam (kein laufender, kein an Auth/Transport gestorbener).
import path from 'node:path'
import { rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.reasoning')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

try {
  const { all, run, closeDb } = await import('../lib/db.mjs')
  const { chooseReasoningEffort, heuristicEffort, reasoningMix, reasoningStats } = await import('../lib/reasoning.mjs')
  const at = new Date(Date.now() - 1000).toISOString()
  const now = new Date().toISOString()
  const add = (id, effort, status, tokens, ms, state = status === 'complete' ? 'complete' : 'failed') => run(
    `INSERT INTO jobs(id, role, task, provider, model, state, status, exit, reasoning_effort,
       started_at, finished_at, usage, created_at)
     VALUES (?, 'thinker', 'Plan und Architektur', 'stub', 'stub-model', ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, state, status, status === 'complete' ? 0 : 1,
    effort, at, new Date(Date.now() - 1000 + ms).toISOString(), JSON.stringify({ prompt_tokens: tokens, completion_tokens: 0 }), now,
  )

  ok('heuristic.planning_high', heuristicEffort({ role: 'thinker', task: 'Plan und Architektur' }) === 'high')
  ok('heuristic.chat_low', heuristicEffort({ role: 'assistant', task: 'Was ist 2+2?' }) === 'low')
  ok('heuristic.deep_high', heuristicEffort({ role: 'editor', task: 'x', shape: 'deep' }) === 'high')
  ok('unsupported_none', chooseReasoningEffort({ role: 'thinker', task: 'Plan', supportsThinking: false }) === '')

  for (let i = 0; i < 3; i += 1) add(`low-${i}`, 'low', 'complete', 100, 100)
  for (let i = 0; i < 3; i += 1) add(`high-${i}`, 'high', 'complete', 1000, 100)
  const stats = reasoningStats({ provider: 'stub', model: 'stub-model' })
  ok('stats.grouped', stats.length === 2 && stats.every((row) => row.attempts === 3), JSON.stringify(stats.map((row) => [row.effort, row.attempts])))
  const chosen = chooseReasoningEffort({ role: 'thinker', task: 'Plan und Architektur', provider: 'stub', model: 'stub-model', supportsThinking: true })
  ok('overthinking.picks_low', chosen === 'low', chosen)
  // Ein laufender Job mit gesetzter Stufe ist keine Stichprobe: er hat noch kein
  // Ergebnis und wuerde die Stufe, die er gerade benutzt, mit Qualitaet 0 belasten.
  add('running-high', 'high', 'running', 99999, 0, 'running')
  const afterRunning = reasoningStats({ provider: 'stub', model: 'stub-model' })
  ok('running_job_not_sampled', afterRunning.every((row) => row.attempts === 3), JSON.stringify(afterRunning.map((row) => [row.effort, row.attempts])))

  // Ein Job, der an Transport, Auth oder Freigabe gestorben ist, sagt nichts
  // ueber die Stufe: er darf die Stichprobe nicht belasten (ein 401 auf `high`
  // ist kein Beleg dafuer, dass `high` nicht lohnt).
  run(`INSERT INTO jobs(id, role, task, provider, model, state, status, exit, reasoning_effort, created_at)
       VALUES ('failed-high', 'thinker', 'Plan und Architektur', 'stub', 'stub-model', 'failed', 'failed', 99, 'high', ?)`, now)
  const afterFailure = reasoningStats({ provider: 'stub', model: 'stub-model' })
  ok('stats.excludes_failed_jobs', afterFailure.every((row) => row.attempts === 3), JSON.stringify(afterFailure.map((row) => [row.effort, row.attempts])))

  // Ohne deklarierte Liste gilt `none|low|high`: `medium` waere geraten und bei
  // genau den Modellen ein 400, fuer die der Clamp existiert.
  ok('clamp.unknown_list_stays_none_low_high',
    chooseReasoningEffort({ role: 'editor', task: 'implementiere das', supportsThinking: true }) === 'low',
    chooseReasoningEffort({ role: 'editor', task: 'implementiere das', supportsThinking: true }))

  // Der Producer, nicht der Test: der Katalog deklariert fuer ein NVIDIA-Modell
  // `supportsThinking` und die erlaubten Stufen (NIM-Referenz). Damit ist die
  // Stufe nicht mehr "gebaut, aber unerreichbar".
  const { getProvider, providerModel } = await import('../lib/providers.mjs')
  const declared = providerModel(getProvider('nvidia'), 'nvidia/nemotron-3.5-super-vl-120b-a12b').capability
  ok('capability.catalog_declares_thinking',
    declared.supportsThinking === true && (declared.reasoningEfforts || []).join(',') === 'none,low,high',
    JSON.stringify({ thinking: declared.supportsThinking, efforts: declared.reasoningEfforts }))

  // Erlaubte Stufen aus der Capability: NVIDIA fuehrt fuer mehrere Modelle
  // `none|low|high`, `medium` waere dort ein 400. Die Wahl muss abbilden.
  // Feste Provider/Modell-Kennung ohne Ledger-Zeilen: sonst entscheidet je nach
  // Cache-Fenster die Stichprobe aus dem Testlauf mit, und der Fall kippt.
  const clampOnly = { provider: 'clamp-stub', model: 'clamp-model', supportsThinking: true }
  const clamped = chooseReasoningEffort({ ...clampOnly, role: 'editor', task: 'implementiere das', allowedEfforts: ['none', 'low', 'high'] })
  ok('effort.clamped_to_allowed', clamped === 'low', clamped)
  const kept = chooseReasoningEffort({ ...clampOnly, role: 'thinker', task: 'Plan und Architektur', allowedEfforts: ['none', 'high'] })
  ok('effort.keeps_allowed_value', kept === 'high', kept)
  // Keine erlaubte Stufe unter der Wahl: Feld weglassen, nicht nach oben ziehen.
  // `low` → `high` waere eine Kostenueberraschung, die niemand beauftragt hat.
  const dropped = chooseReasoningEffort({ ...clampOnly, role: 'assistant', task: 'Hi', allowedEfforts: ['medium', 'high'] })
  ok('effort.drops_when_no_lower_allowed', dropped === '', JSON.stringify(dropped))

  // --- Der Schreibpfad, nicht nur die Auswertung -----------------------------
  // Heuristik und Ledger sind hier belegt; was der Aufruf wirklich sendet und
  // was am Job landet, entscheidet `chat()`. Genau das war offen (R3).
  const { chat } = await import('../lib/llm.mjs')
  const model = {
    id: 'stub-think', baseUrl: 'http://stub.localhost/v1', auth: 'bearer', supportsTools: true,
    maxTokens: 64, contextWindow: 100000, capability: { supportsThinking: true },
  }
  const bodies = []
  globalThis.fetch = async (url, init) => {
    bodies.push(JSON.parse(init.body))
    return new Response(JSON.stringify({
      id: 'stub',
      choices: [{ index: 0, message: { role: 'assistant', content: 'fertig' } }],
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  process.env.AGNES_API_KEY = 'reasoning-chat-fixture'
  run(`INSERT INTO jobs(id, role, task, state, created_at) VALUES (?, 'thinker', 'Plan und Architektur', 'running', ?)`, 'reasoning-chat', now)
  const callOnce = (route, jobId) => chat({
    config: { requestTimeoutMs: 5000 },
    messages: [{ role: 'user', content: 'Plan und Architektur' }],
    routes: [route], maxSteps: 0, limitRpm: 100, role: 'thinker', jobId,
  })
  await callOnce({ providerId: 'agnes', model }, 'reasoning-chat')
  ok('chat.sends_effort_with_capability', (bodies.at(-1) || {}).reasoning_effort === 'high', String((bodies.at(-1) || {}).reasoning_effort))
  const written = all('SELECT reasoning_effort FROM jobs WHERE id = ?', 'reasoning-chat')[0]
  ok('chat.persists_effort_on_job', written?.reasoning_effort === 'high', String(written?.reasoning_effort))
  await callOnce({ providerId: 'agnes', model: { ...model, capability: {} } }, 'reasoning-chat-plain')
  ok('chat.omits_effort_without_capability', !('reasoning_effort' in (bodies.at(-1) || {})), Object.keys(bodies.at(-1) || {}).join(','))

  // Der echte Katalogpfad: NVIDIA deklariert `none|low|high`. `medium` ist dort
  // nicht erlaubt und darf nie auf die Leitung gehen — die Wahl muss innerhalb
  // der deklarierten Liste liegen.
  const nvModel = providerModel(getProvider('nvidia'), 'nvidia/nemotron-3.5-super-vl-120b-a12b')
  process.env.NVIDIA_API_KEY = 'reasoning-nv-fixture'
  await callOnce({ providerId: 'nvidia', model: nvModel }, 'reasoning-chat-nv')
  const nvBody = bodies.at(-1) || {}
  // Ein Leser fuer die Spalte: sonst war `reasoning_effort` ein Tagebuch.
  const mix = reasoningMix()
  ok('mix.counts_scored_jobs', mix.low === 3 && mix.high === 3 && mix.other === 0, JSON.stringify(mix))
  ok('chat.catalog_effort_is_within_allowed',
    ['none', 'low', 'high'].includes(nvBody.reasoning_effort),
    JSON.stringify(nvBody.reasoning_effort))
  closeDb()
} catch (error) {
  failed += 1
  console.log(`FAIL  unerwartet — ${error.stack || error.message}`)
}

await rm(TMP, { recursive: true, force: true })
if (failed) process.exit(1)
console.log('Reasoning-Pruefungen gruen')
