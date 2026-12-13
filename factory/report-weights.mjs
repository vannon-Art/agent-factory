#!/usr/bin/env node
// Gewichtsreport: die eine Stelle, an der man sieht, ob ein Gewicht wirkt.
// Liest ausschliesslich (SQLite + Dateigroessen), schreibt nichts, braucht
// keinen Provider-Key. Markdown fuer Menschen, --json fuer Maschinen.
import path from 'node:path'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { all } from './lib/db.mjs'
import { parseDigestEvents } from './lib/session-repo.mjs'
import { reasoningMix } from './lib/reasoning.mjs'
import {
  WEIGHT_SCALES, PROMPT_TIERS, promptPlan, estimateTokens, preferenceLabel,
  ESCALATION, escalationLevel, weightCoverage,
} from './lib/weighting.mjs'
import {
  routeRegret, contractRejectRate, contextLossRate, tokensPerJob, weightImpact,
} from './lib/metrics.mjs'
import { TERMINAL_STATES } from './lib/job-ledger.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
if (argv.includes('--help') || argv.includes('-h')) {
  console.log('Gebrauch: npm run weights:report -- [--json] [--since=ISO] [--scope=NAME]')
  process.exit(0)
}
const asJson = argv.includes('--json')
const since = argv.find((arg) => arg.startsWith('--since='))?.split('=')[1] || null
const scope = argv.find((arg) => arg.startsWith('--scope='))?.split('=')[1] || null

const avg = (values) => {
  const list = values.filter((value) => Number.isFinite(value))
  if (!list.length) return null
  return Number((list.reduce((sum, value) => sum + value, 0) / list.length).toFixed(4))
}
const pct = (value) => (value === null ? 'n/a' : `${(value * 100).toFixed(1)} %`)

function jobSample(job) {
  const usage = typeof job.usage === 'string' ? (() => { try { return JSON.parse(job.usage) } catch { return null } })() : job.usage
  const tokens = Number(usage?.total_tokens ?? (Number(usage?.prompt_tokens || 0) + Number(usage?.completion_tokens || 0)))
  return {
    ok: job.status === 'complete' || job.status === 'complete_with_warnings',
    tokens: Number.isFinite(tokens) && tokens >= 0 ? tokens : undefined,
  }
}

// Derselbe Nenner wie das Ledger: `queued`/`running` haben nichts geliefert
// und wuerden jede Rate kuenstlich druecken. Vorher zaehlte der Report sie mit,
// waehrend die UI-Rate nur terminale Jobs kannte — zwei Zahlen fuer eine Frage.
const terminalMarks = [...TERMINAL_STATES].map(() => '?').join(', ')
const jobs = all(
  `SELECT id, role, model, provider, status, exit, error, usage, trimmed, created_at FROM jobs WHERE state IN (${terminalMarks}) ORDER BY created_at DESC LIMIT 5000`,
  ...TERMINAL_STATES,
).filter((job) => (!since || job.created_at >= since) && (!scope || String(job.role || '').startsWith(scope)))

const scores = all('SELECT scope, provider, model, attempts, failures, vector, total_tokens, peak_tokens FROM model_scores')
const models = all('SELECT provider, model, weight, pool, free, price_in, price_out FROM provider_models ORDER BY provider, weight DESC')
const history = all('SELECT id, provider, model, weight, source, created_at FROM weight_history ORDER BY created_at DESC LIMIT 200')
const routingEvents = all("SELECT data FROM events WHERE type = 'routing.model' ORDER BY seq DESC LIMIT 500")
  .map((row) => { try { return JSON.parse(row.data) } catch { return null } })
  .filter(Boolean)

// contextLossRate hatte keine Datenquelle, weil niemand den Digest-Lauf
// protokollierte. Der Report liest jetzt die `session.digest`-Events; fehlen
// sie, bleibt die Kennzahl ehrlich n/a statt 0.
const digestEvents = parseDigestEvents(
  all("SELECT data FROM events WHERE type = 'session.digest' ORDER BY seq DESC LIMIT 500"),
)
// Verworfene Notizen mit Gewicht >= 0.8 stehen im Digest-Payload als
// `droppedHigh`. Ein Literal 0 waere keine Messung: ohne Digest mit diesem
// Feld bleibt der Wert null und die Stufe `unknown`. Payloads aus der Zeit vor
// dem Feld zaehlen nicht als Nullmessung.
const highDropDigests = digestEvents.filter((entry) => entry?.droppedHigh !== null
  && entry?.droppedHigh !== undefined && Number.isFinite(Number(entry.droppedHigh)))
const noteDropHigh = highDropDigests.length
  ? highDropDigests.reduce((sum, entry) => sum + Math.max(0, Number(entry.droppedHigh)), 0)
  : null

const regrets = routingEvents.map((event) => routeRegret({
  chosen: event.score ?? event.chosen,
  alternatives: Array.isArray(event.alternatives)
    ? event.alternatives.map((entry) => (typeof entry === 'number' ? entry : entry?.score))
    : [],
})).filter((value) => value !== null)

const noteRows = all('SELECT weight FROM session_notes')
const buckets = { niedrig: 0, mittel: 0, hoch: 0 }
for (const row of noteRows) {
  const weight = Number(row.weight) || 0
  if (weight < 0.3) buckets.niedrig += 1
  else if (weight < 0.8) buckets.mittel += 1
  else buckets.hoch += 1
}

const rejects = contractRejectRate(jobs)
const contextLoss = contextLossRate(digestEvents)
const tokenAvg = tokensPerJob(jobs)
const regretAvg = avg(regrets)
const trimmed = jobs.filter((job) => Number(job.trimmed) === 1).length
const trimmedRate = jobs.length ? Number((trimmed / jobs.length).toFixed(4)) : null

// Vorher/Nachher je letzter Gewichtsaenderung. Ohne ausreichende Stichprobe
// bleibt das Urteil "insufficient_samples" — kein Wunschdenken.
const impacts = []
for (const change of history.slice(0, 10)) {
  const related = jobs.filter((job) => job.provider === change.provider && job.model === change.model)
  const before = related.filter((job) => job.created_at < change.created_at).slice(0, 200).map(jobSample)
  const after = related.filter((job) => job.created_at >= change.created_at).slice(0, 200).map(jobSample)
  const result = weightImpact({ before, after }, { minSamples: 5 })
  impacts.push({
    provider: change.provider,
    model: change.model,
    weight: change.weight,
    at: change.created_at,
    source: change.source,
    ...result,
  })
}

// Token-Spotcheck: Skills und Rollen sind die teuersten Dauerbrenner im
// Prompt. Gemessen wird der echte Dateiinhalt, nicht eine Behauptung.
const roleDir = path.join(ROOT, 'factory', 'roles')
const skillDir = path.join(ROOT, 'skill')
const roleNames = (await readdir(roleDir)).filter((name) => name.endsWith('.txt'))
const skillNames = (await readdir(skillDir)).filter((name) => name.endsWith('.md'))
const promptItems = []
for (const name of roleNames) {
  const bytes = Buffer.byteLength(await readFile(path.join(roleDir, name), 'utf8'), 'utf8')
  promptItems.push({ id: `role:${name}`, tier: 'P1', tokens: estimateTokens(bytes), bytes })
}
for (const name of skillNames) {
  const bytes = Buffer.byteLength(await readFile(path.join(skillDir, name), 'utf8'), 'utf8')
  promptItems.push({ id: `skill:${name}`, tier: 'P2', tokens: estimateTokens(bytes), bytes })
}
const promptTotal = promptItems.reduce((sum, item) => sum + item.tokens, 0)
const promptBudget = 8000
const prompt = promptPlan(promptItems, { budgetTokens: promptBudget })

const payload = {
  generatedAt: new Date().toISOString(),
  filter: { since, scope },
  scales: WEIGHT_SCALES,
  coverage: weightCoverage(),
  escalation: Object.entries(ESCALATION).map(([id, spec]) => ({ id, ...spec })),
  metrics: {
    jobs: jobs.length,
    contractRejectRate: rejects,
    routeRegret: regretAvg,
    routingSamples: regrets.length,
    tokensPerJob: tokenAvg,
    trimmedRate,
    contextLossRate: contextLoss,
    digests: digestEvents.length,
    noteBuckets: buckets,
    noteDropHigh,
  },
  levels: {
    contractRejectRate: escalationLevel('contractRejectRate', rejects),
    routeRegret: escalationLevel('routeRegret', regretAvg),
    contextLossRate: escalationLevel('contextLossRate', contextLoss),
    // Ohne Digest mit `droppedHigh` gibt es keine Messung. `escalationLevel`
    // liest `Number(null)` als 0 und meldete dann `ok`; die Stufe wird deshalb
    // hier ausdruecklich auf `unknown` gesetzt, statt eine Nullmessung zu
    // erfinden.
    noteDropHigh: noteDropHigh === null ? 'unknown' : escalationLevel('noteDropHigh', noteDropHigh),
    promptBudgetUse: escalationLevel('promptBudgetUse', prompt.used / Math.max(1, prompt.budget)),
  },
  pool: models,
  scores,
  history,
  impacts,
  prompt: {
    budgetTokens: promptBudget,
    totalTokens: promptTotal,
    used: prompt.used,
    tiers: PROMPT_TIERS,
    dropped: prompt.dropped,
    largest: [...promptItems].sort((a, b) => b.tokens - a.tokens).slice(0, 10),
  },
}

if (asJson) {
  console.log(JSON.stringify(payload, null, 2))
  process.exit(0)
}

const line = (label, value) => console.log(`| ${label} | ${value} |`)
console.log('# Gewichtsreport')
console.log('')
console.log(`Stand: ${payload.generatedAt}${since ? ` · seit ${since}` : ''}${scope ? ` · Scope ${scope}` : ''}`)
console.log('')
console.log('## 1. Skalen — was bedeutet welche Zahl')
console.log('')
console.log('| Skala | Einheit | Bereich | Neutral | Besitzer | Bedeutung |')
console.log('| --- | --- | --- | --- | --- | --- |')
for (const scale of WEIGHT_SCALES) {
  console.log(`| ${scale.id} | ${scale.unit} | ${scale.min}–${scale.max} | ${scale.neutral} | ${scale.owner} | ${scale.meaning} |`)
}
console.log('')
console.log('## 2. Abdeckung — wo wirklich gewichtet wird')
console.log('')
console.log('| Punkt | Zustand | Beleg / Lücke |')
console.log('| --- | --- | --- |')
for (const spot of weightCoverage()) {
  const detail = spot.proof || spot.gap || ''
  const decision = spot.decision ? ` — Entscheidung: ${spot.decision}` : ''
  console.log(`| ${spot.id} | ${spot.state} | ${detail}${decision} |`)
}
console.log('')
console.log('## 3. Kennzahlen')
console.log('')
console.log('| Kennzahl | Wert | Schwelle |')
console.log('| --- | --- | --- |')
console.log(`| Jobs | ${jobs.length} | — |`)
console.log(`| Contract-Ablehnungen | ${pct(rejects)} | warn ${pct(ESCALATION.contractRejectRate.warn)} · eskalieren ${pct(ESCALATION.contractRejectRate.escalate)} |`)
console.log(`| Routing-Regret | ${regretAvg === null ? 'n/a' : regretAvg.toFixed(3)} (${regrets.length} Samples) | warn ${ESCALATION.routeRegret.warn} · eskalieren ${ESCALATION.routeRegret.escalate} |`)
console.log(`| Tokens je erfolgreichem Job | ${tokenAvg === null ? 'n/a' : tokenAvg} | — |`)
console.log(`| Kontext gekürzt | ${pct(trimmedRate)} | — |`)
console.log(`| Kontextverlust im Digest | ${pct(contextLoss)} (${digestEvents.length} Digests) | warn ${pct(ESCALATION.contextLossRate.warn)} · eskalieren ${pct(ESCALATION.contextLossRate.escalate)} |`)
console.log(`| Notizen niedrig/mittel/hoch | ${buckets.niedrig}/${buckets.mittel}/${buckets.hoch} | — |`)
console.log(`| Verworfen mit Gewicht >= 0.8 | ${noteDropHigh === null ? 'n/a' : noteDropHigh} (${highDropDigests.length} Digests) | warn ${ESCALATION.noteDropHigh.warn} · eskalieren ${ESCALATION.noteDropHigh.escalate} · fail ${ESCALATION.noteDropHigh.fail} |`)
console.log('')
console.log('## 4. Gewichtsänderungen und Wirkung')
console.log('')
if (!impacts.length) {
  console.log('Keine Gewichtsänderung protokolliert. Entweder wurde nie eines geändert oder die Historie ist leer.')
} else {
  console.log('| Modell | Gewicht | Zeitpunkt | vorher | nachher | Urteil |')
  console.log('| --- | --- | --- | --- | --- | --- |')
  for (const impact of impacts) {
    const before = `${impact.before.n} Jobs · ${pct(impact.before.successRate)}`
    const after = `${impact.after.n} Jobs · ${pct(impact.after.successRate)}`
    console.log(`| ${impact.provider}/${impact.model} | ${impact.weight} | ${impact.at} | ${before} | ${after} | ${impact.verdict} |`)
  }
  console.log('')
  console.log('Ein Urteil entsteht erst ab 5 Jobs je Seite. Weniger ist eine Anekdote.')
}
console.log('')
console.log('## 5. Prompt-/Token-Spotcheck')
console.log('')
console.log(`Rollen und Skills zusammen: **${promptTotal} Tokens** (Schätzung Bytes/4). Budget im Plan: ${promptBudget}.`)
console.log('')
console.log(`Eingeplant: ${prompt.used}/${promptBudget} Tokens. Verworfen: ${prompt.dropped.length}.`)
console.log('')
console.log('| Größte Blöcke | Tokens |')
console.log('| --- | --- |')
for (const item of payload.prompt.largest) console.log(`| ${item.id} | ${item.tokens} |`)
if (prompt.dropped.length) {
  console.log('')
  console.log(`Budget hätte ${prompt.dropped.length} Blöcke gekürzt: ${prompt.dropped.map((item) => item.id).join(', ')}.`)
}
console.log('')
console.log('## 6. Pool-Gewichte')
console.log('')
if (!models.length) {
  console.log('Kein Modell im Katalog.')
} else {
  console.log('| Provider/Modell | Pool | Gewicht | Wirkung |')
  console.log('| --- | --- | --- | --- |')
  for (const model of models.slice(0, 40)) {
    const label = preferenceLabel(model.weight)
    console.log(`| ${model.provider}/${model.model} | ${model.pool ? 'ja' : 'nein'} | ${model.weight} | ${model.pool ? label.label : '—'} |`)
  }
}
console.log('')
console.log('## 7. Reasoning-Stufen')
console.log('')
const reasoning = reasoningMix()
console.log(`- low=${reasoning.low} · medium=${reasoning.medium} · high=${reasoning.high} · ohne Stufe=${reasoning.other}`)
console.log('- Gezaehlt werden nur Jobs, in denen eine Modellantwort zurueckkam. Alles null heisst: kein Modell im Katalog deklariert `supportsThinking`, dann geht keine Stufe raus.')
console.log('')
console.log('## 8. Nicht gemessen')
console.log('')
console.log('- Kontextverlust wird nur dort gemessen, wo ein `session.digest`-Event geschrieben wird. Fehlt der Aufruf, bleibt die Kennzahl n/a — dann fehlt der Messpunkt, nicht die Zahl.')
console.log('- Embedding-/Vektorähnlichkeit existiert nicht. `embeddingDimensions` ist nur eine deklarierte Capability.')
console.log('- Ein Urteil über Typografie ist hier nicht möglich: das ist eine visuelle Prüfung, kein SQL-Query.')
