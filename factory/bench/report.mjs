// Auswertung: beide Seiten jedes Paars, Fehlerklassen, Hit-Zones und Hebel.
// Keine Gesamtnote. Jede Zahl bleibt getrennt; ein Intervall, das die Null
// enthaelt, ist "nicht belegt".
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { bootstrapCI, excludesZero, intervalLabel, mean, requiredRuns, sd, wilson, format } from './stats.mjs'
import { MECHANISMS } from './mechanisms.mjs'
import { errorInfo } from './errors.mjs'

export function readHistory(file) {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    return Array.isArray(data.runs) ? data : { version: 1, runs: [] }
  } catch {
    return { version: 1, runs: [] }
  }
}

function aggregate(calls, outcomes) {
  const tokens = outcomes.reduce((sum, entry) => sum + (Number(entry.tokens) || 0), 0)
  const priced = outcomes.every((entry) => Number.isFinite(entry.costUsd))
  const cost = priced ? outcomes.reduce((sum, entry) => sum + entry.costUsd, 0) : null
  const truePass = outcomes.filter((entry) => entry.truePass).length
  const falsePass = outcomes.filter((entry) => entry.falsePass).length
  const reported = outcomes.filter((entry) => entry.reportedComplete).length
  const ms = outcomes.reduce((sum, entry) => sum + (Number(entry.ms) || 0), 0)
  return {
    n: outcomes.length,
    calls: calls.filter((entry) => !entry.cacheHit).length,
    cacheHits: calls.filter((entry) => entry.cacheHit).length,
    truePass,
    falsePass,
    reportedComplete: reported,
    passRate: outcomes.length ? truePass / outcomes.length : null,
    falsePassRate: outcomes.length ? falsePass / outcomes.length : null,
    tokens,
    tokensPerTruePass: truePass ? tokens / truePass : null,
    ms,
    msPerTruePass: truePass ? ms / truePass : null,
    costUsd: cost,
    costPerTruePass: cost !== null && truePass ? cost / truePass : null,
    unpricedCalls: priced ? 0 : outcomes.length,
  }
}

function paired(outcomes, armId) {
  const baseline = new Map()
  const arm = new Map()
  for (const entry of outcomes) {
    const key = `${entry.taskId}#${entry.repetition}`
    if (entry.arm === 'baseline') baseline.set(key, entry)
    if (entry.arm === armId) arm.set(key, entry)
  }
  return [...arm.entries()].filter(([key]) => baseline.has(key)).map(([key, value]) => ({ key, base: baseline.get(key), arm: value }))
}

function metric(pairs, pick) {
  const values = pairs.map((pair) => pick(pair))
  return { delta: mean(values), spread: sd(values), ci: bootstrapCI(values, { seed: 7 }), n: values.length }
}

function leverFor(arm, outcomes) {
  const meta = arm.mechanisms.length === 1 ? MECHANISMS.find((entry) => entry.id === arm.mechanisms[0]) : null
  const pairs = paired(outcomes, arm.id)
  const pass = metric(pairs, (pair) => Number(pair.arm.truePass) - Number(pair.base.truePass))
  const falsePass = metric(pairs, (pair) => Number(pair.base.falsePass) - Number(pair.arm.falsePass))
  const tokens = metric(pairs, (pair) => Number(pair.base.tokens) - Number(pair.arm.tokens))
  const calls = metric(pairs, (pair) => Number(pair.base.calls) - Number(pair.arm.calls))
  const ms = metric(pairs, (pair) => Number(pair.base.ms) - Number(pair.arm.ms))
  const verdict = judgeLever({ arm, pass, falsePass, tokens, calls })
  const required = {
    pass: requiredRuns(pass.spread, pass.delta),
    falsePass: requiredRuns(falsePass.spread, falsePass.delta),
    tokens: requiredRuns(tokens.spread, tokens.delta),
    calls: requiredRuns(calls.spread, calls.delta),
  }
  const neededBy = required[verdict.basis] !== undefined && required[verdict.basis] !== null
    ? verdict.basis
    : ['pass', 'falsePass', 'tokens', 'calls'].find((key) => required[key] !== null) || null
  const needed = neededBy ? required[neededBy] : null
  return {
    arm: arm.id,
    label: arm.label,
    mechanisms: arm.mechanisms,
    pairs: pairs.length,
    pass,
    falsePass,
    tokens,
    calls,
    ms,
    requiredRuns: needed,
    requiredBy: neededBy,
    required,
    basis: verdict.basis || null,
    enoughRuns: needed === null ? null : pairs.length >= needed,
    proven: excludesZero(pass.ci),
    verdict: verdict.verdict,
    verdictReason: verdict.reason,
    executable: meta ? meta.    executable: meta ? meta.executable : true,
  }
}

function judgeLever({ arm, pass, falsePass, tokens, calls }) {
  const meta = arm.mechanisms.length === 1 ? MECHANISMS.find((entry) => entry.id === arm.mechanisms[0]) : null
  if (meta && meta.executable === false) {
    return { verdict: 'wirkungslos', reason: 'keine ausfuehrbare Wirkung auf Routing, Gate oder Skript-Wahl' }
  }
  if (excludesZero(pass.ci) && pass.ci.high < 0) return { verdict: 'streichen', reason: 'Pass-Rate faellt belegt', basis: 'pass' }
  if (excludesZero(pass.ci) && pass.ci.low > 0) return { verdict: 'behalten', reason: 'Pass-Rate steigt belegt', basis: 'pass' }
  if (excludesZero(falsePass.ci) && falsePass.ci.low > 0) return { verdict: 'behalten', reason: 'Falsch-Paesse sinken belegt', basis: 'falsePass' }
  const resource = excludesZero(calls.ci) && calls.ci.low > 0 ? { reason: 'Calls sinken belegt', basis: 'calls' } : excludesZero(tokens.ci) && tokens.ci.low > 0 ? { reason: 'Tokens sinken belegt', basis: 'tokens' } : null
  if (resource && !(excludesZero(pass.ci) && pass.ci.high < 0)) return { verdict: 'behalten', reason: resource.reason, basis: resource.basis }
  if (arm.mechanisms.includes('relation') && pass.delta === 0 && falsePass.delta === 0) {
    return { verdict: 'umbauen', reason: 'kein bestaetigter Hinweis im Vorlauf; Wirkung nicht belegt', basis: null }
  }
  if (pass.delta === 0 && falsePass.delta === 0 && tokens.delta === 0 && calls.delta === 0) {
    return { verdict: 'streichen', reason: 'kein messbarer Unterschied' }
  }
  return { verdict: 'umbauen', reason: 'Intervall enthaelt die Null; Wirkung nicht belegt', basis: null }
}

function cellTable({ rows, rowOf, colOf, valueOf }) {
  const counts = new Map()
  let total = 0
  let samples = 0
  for (const row of rows) {
    const rowKey = rowOf(row)
    const colKey = colOf(row)
    const value = valueOf(row)
    if (!rowKey || !colKey || !value) continue
    const key = `${rowKey}\u0000${colKey}`
    counts.set(key, (counts.get(key) || 0) + value)
    total += value
    samples += 1
  }
  const cells = [...counts.entries()].map(([key, value]) => {
    const [row, col] = key.split('\u0000')
    return { row, col, value }
  })
  const average = counts.size ? [...counts.values()].reduce((sum, value) => sum + value, 0) / counts.size : 0
  const top = cells.sort((a, b) => b.value - a.value).slice(0, 10).map((cell) => ({
    ...cell,
    share: total ? cell.value / total : 0,
    heat: average ? cell.value / average : 0,
  }))
  return { total, cells: counts.size, average, top }
}

export function hitZones(calls, outcomes) {
  const taskError = cellTable({
    rows: calls.map((call) => ({ task: call.taskId, error: call.errorClass })),
    rowOf: (row) => row.task,
    colOf: (row) => row.error,
    valueOf: () => 1,
  })
  const taskMechanism = cellTable({
    rows: outcomes.map((entry) => ({ task: entry.taskId, arm: entry.arm, defect: entry.truePass ? 0 : 1 })),
    rowOf: (row) => row.task,
    colOf: (row) => row.arm,
    valueOf: (row) => row.defect,
  })
  const errorMechanism = cellTable({
    rows: calls.map((call) => ({ error: call.errorClass, arm: call.arm })),
    rowOf: (row) => row.error,
    colOf: (row) => row.arm,
    valueOf: () => 1,
  })
  return {
    taskXError: { ...taskError, columns: 'Aufgabe x Fehlerklasse' },
    taskXMechanism: { ...taskMechanism, columns: 'Aufgabe x Mechanismus' },
    errorXMechanism: { ...errorMechanism, columns: 'Fehlerklasse x Mechanismus' },
  }
}

function trendFor(zone, before) {
  if (!before) return 'neu'
  const top = zone?.top?.[0]
  if (!top) return 'unveraendert'
  const old = (before.top || []).find((cell) => cell.row === top.row && cell.col === top.col)
  if (!old) return 'wandert'
  if (top.value > old.value) return 'heisser'
  if (top.value < old.value) return 'kuehler'
  return 'stabil'
}

export function buildResult({ run, calls, outcomes, history }) {
  const previous = history.runs[history.runs.length - 1] || null
  const zones = hitZones(calls, outcomes)
  const trends = {
    taskXError: trendFor(zones.taskXError, previous?.hitZones?.taskXError),
    taskXMechanism: trendFor(zones.taskXMechanism, previous?.hitZones?.taskXMechanism),
    errorXMechanism: trendFor(zones.errorXMechanism, previous?.hitZones?.errorXMechanism),
  }
  const byArm = Object.fromEntries(run.arms.map((arm) => {
    const armCalls = calls.filter((call) => call.arm === arm.id)
    const armOutcomes = outcomes.filter((entry) => entry.arm === arm.id)
    return [arm.id, aggregate(armCalls, armOutcomes)]
  }))
  const levers = run.arms.filter((arm) => arm.id !== 'baseline').map((arm) => leverFor(arm, outcomes))
  const errorCounts = {}
  for (const call of calls) {
    if (!call.errorClass) continue
    if (!errorCounts[call.errorClass]) errorCounts[call.errorClass] = { count: 0, calls: 0, byArm: {}, byOutcome: {}, costUsd: 0, ms: 0, repaired: 0 }
    const entry = errorCounts[call.errorClass]
    entry.count += 1
    entry.calls = (entry.calls || 0) + 1
    entry.byArm[call.arm] = (entry.byArm[call.arm] || 0) + 1
    entry.costUsd += Number(call.costUsd) || 0
    entry.ms += Number(call.latencyMs) || 0
    if (outcomes.some((outcome) => outcome.taskId === call.taskId && outcome.repetition === call.repetition && outcome.arm === call.arm && outcome.truePass && outcome.calls > call.attempt)) entry.repaired += 1
  }
  for (const outcome of outcomes) {
    if (!outcome.errorClass) continue
    if (!errorCounts[outcome.errorClass]) errorCounts[outcome.errorClass] = { count: 0, calls: 0, byArm: {}, byOutcome: {}, costUsd: 0, ms: 0, repaired: 0 }
    const entry = errorCounts[outcome.errorClass]
    entry.byOutcome[outcome.arm] = (entry.byOutcome[outcome.arm] || 0) + 1
  }
  // Auch Arme mit null Fehlern in dieser Klasse stehen in der Spalte: sonst
  // sieht "senkt" aus, als gaebe es keinen Hebel, obwohl ein Arm die Klasse
  // vollstaendig beseitigt.
  for (const entry of Object.values(errorCounts)) {
    for (const arm of run.arms) entry.byOutcome[arm.id] = entry.byOutcome[arm.id] || 0
  }
  const changes = levers
    .filter((lever) => lever.verdict !== 'wirkungslos')
    .map((lever) => ({ arm: lever.arm, verdict: lever.verdict, reason: lever.verdictReason, proven: lever.proven || excludesZero(lever.falsePass.ci) || excludesZero(lever.calls.ci), passDelta: lever.pass.delta, falsePassDelta: lever.falsePass.delta, tokensDelta: lever.tokens.delta }))
    .sort((a, b) => Number(b.proven) - Number(a.proven) || b.passDelta - a.passDelta || b.falsePassDelta - a.falsePassDelta || b.tokensDelta - a.tokensDelta)
  const unmeasured = []
  if (run.mode !== 'live') unmeasured.push('Live-Modus nicht gelaufen; Mock misst keine Modellqualitaet.')
  if ((run.historyRuns || 0) === 0) unmeasured.push('Relation-Hinweis: kein Vorlauf mit bestaetigtem Fehler, Wirkung ungeprüft.')
  for (const arm of levers) {
    if (arm.executable === false) unmeasured.push(`${arm.arm}: wirkungslos (keine ausfuehrbare Wirkung).`)
    if (arm.enoughRuns === false) unmeasured.push(`${arm.arm}: zu wenige Laeufe fuer den Unterschied; mindestens ${arm.requiredRuns} je Arm.`)
  }
  for (const armId of run.aborted || []) unmeasured.push(`${armId}: Budget-Stopp, Rest ungeprüft.`)
  if (run.mode === 'live' && (run.priceSource || '') === 'keine Preistabelle') unmeasured.push('Preise unbekannt; USD pro Pass ist nicht messbar.')
  return {
    ...run,
    finishedAt: new Date().toISOString(),
    calls,
    outcomes,
    arms: byArm,
    errors: errorCounts,
    hitZones: zones,
    hitZoneTrend: trends.taskXError,
    hitZoneTrends: trends,
    levers,
    changes,
    unmeasured,
  }
}

const pct = (value) => (value === null || value === undefined ? 'n/a' : `${(value * 100).toFixed(1)} %`)
const num = (value) => (value === null || value === undefined ? 'n/a' : format(value))
const usd = (value) => (value === null || value === undefined ? 'n/a' : `$${Number(value).toFixed(4)}`)

function zoneTable(zone) {
  const rows = zone.top.length
    ? zone.top.map((cell) => `| ${cell.row} | ${cell.col} | ${cell.value} | ${pct(cell.share)} | ${num(cell.heat)} |`)
    : ['| — | — | 0 | 0 % | n/a |']
  return [`| ${zone.columns.split(' x ')[0]} | ${zone.columns.split(' x ')[1]} | absolut | Anteil | Hitze |`, '| --- | --- | ---: | ---: | ---: |', ...rows].join('\n')
}

export function summaryMarkdown(result) {
  const arms = Object.entries(result.arms)
  const order = ['baseline', 'gate', 'all']
  const pairs = arms
    .filter(([id]) => id === 'baseline' || id === 'gate' || id === 'all' || id.startsWith('solo:'))
    .sort(([a], [b]) => (order.indexOf(a) === -1 ? 99 : order.indexOf(a)) - (order.indexOf(b) === -1 ? 99 : order.indexOf(b)))
  const lines = [
    `# Benchmark-Metrik — ${result.runId}`,
    '',
    `Stand: ${result.finishedAt}`,
    `Modus: **${result.mode}**, Aufgaben: ${result.taskCount} (Version ${result.taskSetVersion}, Hash ${result.taskSetHash}), Wiederholungen je Arm: ${result.runsPerArm}, Modell: \`${result.model}\`, Seed: ${result.seed}.`,
    '',
    'Kein Gesamtwert. Jede Messgroesse steht getrennt; Falsch-Paesse sind eine eigene Zahl.',
    result.mode === 'mock' ? 'Mock-Zeiten sind Prozess-Overhead, keine Modelllatenz. Mock misst keine Modellqualitaet.' : 'Live-Zeiten enthalten Netz und Provider. Nicht gemeldete Preise bleiben `n/a`.',
    '',
    '## Beide Seiten jedes Paars',
    '',
    '| Arm | n | echter Pass | Falsch-Pass | gemeldet fertig | Tokens | Calls | ms | USD | USD/Pass |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...pairs.map(([id, entry]) => `| \`${id}\` | ${entry.n} | ${entry.truePass} (${pct(entry.passRate)}) | ${entry.falsePass} | ${entry.reportedComplete} | ${entry.tokens} | ${entry.calls} | ${num(entry.ms)} | ${usd(entry.costUsd)} | ${usd(entry.costPerTruePass)} |`),
    '',
    '## Fehlerklassen',
    '',
    '| Klasse | reparierbar | Calls | senkt | repariert | ms | USD | Arme |',
    '| --- | --- | ---: | --- | ---: | ---: | ---: | --- |',
    ...Object.entries(result.errors).sort((a, b) => b[1].count - a[1].count).map(([id, entry]) => {
      const meta = errorInfo(id)
      const best = Object.entries(entry.byOutcome || entry.byArm).sort((a, b) => a[1] - b[1])[0]
      const baseline = (entry.byOutcome || entry.byArm).baseline ?? 0
      const lowered = best && best[1] < baseline ? `${best[0]} (${best[1]})` : '—'
      return `| ${id} | ${meta?.repairable ? 'ja' : 'nein'} | ${entry.calls ?? entry.count} | ${lowered} | ${entry.repaired} | ${num(entry.ms)} | ${usd(entry.costUsd)} | ${Object.entries(entry.byArm).map(([arm, count]) => `${arm}:${count}`).join(', ')} |`
    }),
    '',
    '## Hit-Zones (Top 10 je Tabelle)',
    '',
    '### Aufgabe x Fehlerklasse',
    '',
    zoneTable(result.hitZones.taskXError),
    '',
    `Trend Aufgabe x Fehlerklasse: **${result.hitZoneTrends?.taskXError || 'neu'}**.`,
    '',
    '### Aufgabe x Mechanismus',
    '',
    zoneTable(result.hitZones.taskXMechanism),
    '',
    `Trend Aufgabe x Mechanismus: **${result.hitZoneTrends?.taskXMechanism || 'neu'}**.`,
    '',
    '### Fehlerklasse x Mechanismus',
    '',
    zoneTable(result.hitZones.errorXMechanism),
    '',
    `Trend Fehlerklasse x Mechanismus: **${result.hitZoneTrends?.errorXMechanism || 'neu'}**.`,
    '',
    '## Hebel',
    '',
    '| Arm | Pass Δ | 95-%-KI | Falsch-Pass Δ | Tokens/Pass Δ | nötig | Urteil |',
    '| --- | ---: | --- | ---: | ---: | ---: | --- |',
    ...result.levers.map((lever) => `| \`${lever.arm}\` | ${num(lever.pass.delta)} | ${intervalLabel(lever.pass.ci)} | ${num(lever.falsePass.delta)} | ${num(lever.tokens.delta)} | ${lever.requiredRuns === null ? 'nicht bestimmbar' : `${lever.requiredRuns} (${lever.requiredBy})`} | **${lever.verdict}** — ${lever.verdictReason} |`),
    '',
    '## Änderungen in Reihenfolge des belegten Einflusses',
    '',
    ...(result.changes.length ? result.changes.map((change, index) => `${index + 1}. \`${change.arm}\` — ${change.verdict}${change.proven ? '' : ' (nicht belegt)'}: ${change.reason}`) : ['Keine belegte Änderung.']),
    '',
    '## Ungeprüft',
    '',
    ...(result.unmeasured.length ? result.unmeasured.map((entry) => `- ${entry}`) : ['- nichts als bestanden markiert.']),
    '',
    '## Repro',
    '',
    '```',
    result.command,
    '```',
    '',
    'Maschinenlesbar: `result.json` neben dieser Datei.',
    '',
  ]
  return `${lines.join('\n')}\n`
}

export function writeResult(result, { outDir, summary } = {}) {
  const dir = path.join(outDir, result.runId)
  mkdirSync(dir, { recursive: true })
  const jsonPath = path.join(dir, 'result.json')
  const mdPath = path.join(dir, 'summary.md')
  writeFileSync(jsonPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
  writeFileSync(mdPath, summary || summaryMarkdown(result), 'utf8')
  return { dir, jsonPath, mdPath }
}

export function appendHistory(file, result) {
  const history = readHistory(file)
  history.runs.push({
    runId: result.runId,
    at: result.finishedAt,
    taskSetVersion: result.taskSetVersion,
    taskSetHash: result.taskSetHash,
    mode: result.mode,
    hitZones: result.hitZones,
  })
  history.runs = history.runs.slice(-20)
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(history, null, 2)}\n`, 'utf8')
  return history
}
