// Format-Hilfen des Debug-Benchmarks: Issue-URL parsen, Trace-Events in
// Zeitachse und Zaehlung ueberfuehren. Aus benchmark.mjs ausgelagert,
// damit Runner und Format je unter der 400-Zeilen-Grenze bleiben.
import { normalizeEvent } from './parser.mjs'
import { dimensionForType, phaseForType } from './config.mjs'

// Der eine Issue-URL-Parser des Baums (`null` bei Fehler). Die werfende
// Variante fuer CLI-Aufrufer lebt in `github/issue-evidence.mjs` und baut
// auf dieser Basis auf — zwei Parser mit gegensaetzlicher Semantik waren
// der Drift, den diese Stelle beendet.
export function parseIssueUrl(input) {
  const text = String(input || '').trim()
  if (!text) return null
  let url
  try { url = new URL(text) } catch { return null }
  if (url.protocol !== 'https:') return null
  if (url.hostname !== 'github.com') return null
  const match = url.pathname.match(/^\/([^/]+)\/([^/]+)\/issues\/(\d+)\/?$/)
  if (!match) return null
  const owner = match[1]
  const repo = match[2]
  const number = Number(match[3])
  return {
    owner,
    repo,
    number,
    key: `${owner}/${repo}#${number}`,
    url: `https://github.com/${owner}/${repo}/issues/${number}`,
  }
}

// "Wann hat was funktioniert": ein Event ist failed, wenn Typ oder Status
// einen Fehler nennen oder der Exit-Code nicht 0 ist. routing.done und
// tool.call sind die Erfolgs-Signale des Systems, job.end mit Exit 0 auch.
// Alles andere ist Rahmen (info) — sichtbar, aber weder gut noch schlecht.
export function eventOutcome(ev) {
  const type = String(ev?.type || '')
  const status = String(ev?.status ?? '')
  const text = `${type} ${status}`.toLowerCase()
  const failed = /fehler|error|deny|violations|failed|blocked/.test(text)
    || (ev?.exit !== null && ev?.exit !== undefined && Number(ev.exit) !== 0)
  if (failed) return 'failed'
  if (/routing\.done|tool\.call/.test(type)) return 'ok'
  if (type === 'job.end') return 'ok'
  return 'info'
}

function compareEvents(a, b) {
  const seqA = Number(a.seq) || 0
  const seqB = Number(b.seq) || 0
  if (seqA !== seqB) return seqA - seqB
  const offA = Number(a.tsOffsetMs) || 0
  const offB = Number(b.tsOffsetMs) || 0
  if (offA !== offB) return offA - offB
  return String(a.ts || '').localeCompare(String(b.ts || ''))
}

// Rohe Trace-Events (DB-Zeilen, Live-Envelopes oder schon normierte
// Events) in eine sortierte Zeitachse plus Zaehlung ueberfuehren.
// Sortiert wird nach seq, dann nach Zeit-Offset — dieselbe Ordnung,
// die auch die Live-Liste der Oberflaeche zeigt.
export function summarizeEvents(rawEvents = []) {
  const rows = Array.isArray(rawEvents) ? rawEvents : []
  // Null ist das frueheste Event der Menge, nicht die erste Zeile: rohe
  // Trace-Zeilen kommen unsortiert an, sonst werden alle Offsets negativ
  // gegen einen falschen Start gerechnet.
  let runStartMs = null
  for (const row of rows) {
    const ts = Date.parse(row?.t || row?.at || row?.ts || '')
    if (Number.isFinite(ts) && (runStartMs === null || ts < runStartMs)) runStartMs = ts
  }
  const events = rows.map((row) => {
    if (row && typeof row === 'object' && 'dimension' in row && 'seq' in row) {
      return {
        ...row,
        dimension: row.dimension || dimensionForType(row.type),
        phase: row.phase || phaseForType(row.type),
      }
    }
    return normalizeEvent(row, { runStartMs })
  }).sort(compareEvents)

  const byType = {}
  const byDimension = {}
  const byPhase = {}
  const byStage = {}
  const counts = {
    providerPicks: 0,
    providerDone: 0,
    fallbacks: 0,
    llmErrors: 0,
    toolCalls: 0,
    hookDenies: 0,
    skillViolationEvents: 0,
    skillViolations: 0,
    tokens: 0,
    durationMs: 0,
  }
  let outcome = null
  const bump = (map, key) => { if (key) map[key] = (map[key] || 0) + 1 }
  for (const ev of events) {
    bump(byType, ev.type)
    bump(byDimension, ev.dimension)
    bump(byPhase, ev.phase)
    bump(byStage, ev.data?.stage || ev.stage)
    if (ev.type === 'routing.pick') counts.providerPicks += 1
    if (ev.type === 'routing.done') counts.providerDone += 1
    if (ev.type === 'routing.fallback') counts.fallbacks += 1
    if (ev.type === 'llm.fehler') counts.llmErrors += 1
    if (ev.type === 'tool.call') counts.toolCalls += 1
    if (ev.type === 'hook.deny') counts.hookDenies += 1
    if (ev.type === 'skill.violations') {
      counts.skillViolationEvents += 1
      const violations = ev.data?.violations
      counts.skillViolations += Array.isArray(violations) ? violations.length : (Number(ev.data?.count) || 0)
    }
    if (typeof ev.tokens === 'number') counts.tokens += ev.tokens
    if (typeof ev.durMs === 'number') counts.durationMs += ev.durMs
    if (ev.type === 'job.end') {
      outcome = { status: ev.status ?? null, exit: ev.exit ?? null, contractOk: ev.data?.contractOk ?? null, seq: ev.seq }
    }
  }

  const timeline = events.slice(-1000).map((ev) => ({
    seq: ev.seq || 0,
    tsOffsetMs: ev.tsOffsetMs ?? null,
    ts: ev.ts || null,
    type: ev.type,
    dimension: ev.dimension,
    phase: ev.phase,
    outcome: eventOutcome(ev),
    jobId: ev.jobId || null,
    status: ev.status ?? null,
    exit: ev.exit ?? null,
    contractOk: ev.data?.contractOk ?? null,
    tool: ev.tool || null,
    model: ev.model || null,
    provider: ev.provider || null,
  }))
  const first = events[0]
  const last = events[events.length - 1]
  return {
    total: events.length,
    byType,
    byDimension,
    byPhase,
    byStage,
    counts,
    firstSeq: first?.seq || 0,
    lastSeq: last?.seq || 0,
    wallMs: typeof first?.tsOffsetMs === 'number' && typeof last?.tsOffsetMs === 'number'
      ? last.tsOffsetMs - first.tsOffsetMs
      : null,
    outcome,
    timeline,
    timelineTruncated: events.length > 1000,
  }
}

