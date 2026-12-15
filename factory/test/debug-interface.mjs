#!/usr/bin/env node
// Developer-Debug-Interface: Gate und Bericht gegen Fixtures.
// Der Bericht ist ein reines Lagebild: Namen und Quellen von Variablen,
// Pfade und Zustaende — niemals Werte. Ein Leak hier waere ein neuer
// Geheimnis-Kanal, deshalb steht der Nicht-Leak-Test an erster Stelle
// der Report-Pruefungen.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { isDebugEnabled, buildDebugReport, DEBUG_ROUTES } from '../lib/debug-status.mjs'
import { readDebugConfig, dimensionForType, phaseForType, DEBUG_DIMENSIONS } from '../lib/debug/config.mjs'
import { normalizeEvent, createParser } from '../lib/debug/parser.mjs'
import { DebugBuffer } from '../lib/debug/buffer.mjs'
import { createDebugRecorder } from '../lib/debug/recorder.mjs'
import { parseIssueUrl, summarizeEvents, createBenchmarkRunner, defaultPredefined } from '../lib/debug/benchmark.mjs'
import { createDebugHandler } from '../server/routes/debug.mjs'
import { resolveDebugPort, startDebugServer } from '../server/debug.mjs'
import { EventEmitter } from 'node:events'
import { systemRoutes } from '../server/routes/system.mjs'

let pass = 0
let fail = 0
const check = (name, ok, detail = '') => {
  if (ok) { pass += 1; console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`) }
  else { fail += 1; console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const FAKE_SECRET = 'FAKE-SECRET-DO-NOT-LEAK-123'
const fixture = mkdtempSync(path.join(os.tmpdir(), 'debug-interface-'))

try {
  // Gate: nur ausdrueckliche Developer-Option schaltet frei.
  check('debug.disabled_by_default', isDebugEnabled({}) === false)
  check('debug.enabled_by_1', isDebugEnabled({ FACTORY_DEBUG: '1' }) === true)
  check('debug.enabled_by_true', isDebugEnabled({ FACTORY_DEBUG: 'true' }) === true && isDebugEnabled({ FACTORY_DEBUG: 'TRUE' }) === true)
  check('debug.strict_values_only', isDebugEnabled({ FACTORY_DEBUG: 'yes' }) === false && isDebugEnabled({ FACTORY_DEBUG: '0' }) === false)
  check('debug.explicit_wins_in_production', isDebugEnabled({ FACTORY_DEBUG: '1', FACTORY_MODE: 'production' }) === true)

  writeFileSync(path.join(fixture, 'package.json'), `${JSON.stringify({ name: 'debug-fixture', version: '9.9.9' }, null, 2)}\n`)
  mkdirSync(path.join(fixture, '.git'))
  writeFileSync(path.join(fixture, '.git', 'HEAD'), 'ref: refs/heads/sammel\n')
  writeFileSync(path.join(fixture, '.git', 'config'), '[core]\n\trepositoryformatversion = 0\n')

  const report = buildDebugReport({
    env: { FACTORY_DEBUG: '1', NVIDIA_API_KEY: FAKE_SECRET },
    rootDir: fixture,
    dbFile: path.join(fixture, 'factory.db'),
    now: new Date('2026-12-15T00:00:00Z'),
  })

  check('debug.report_flag', report.debug === true)
  check('debug.report_generated_at', String(report.generatedAt).startsWith('2026-12-15T00:00:00'))
  check('debug.report_version_from_root', report.version?.name === 'debug-fixture' && report.version?.version === '9.9.9')
  check('debug.report_env_set_without_value', report.env?.names?.NVIDIA_API_KEY?.set === true && report.env?.names?.FACTORY_DEBUG?.set === true)
  check('debug.report_never_leaks_secret_values', !JSON.stringify(report).includes(FAKE_SECRET))
  check('debug.report_missing_db_is_finding_not_crash', report.paths?.dbExists === false)
  check('debug.report_git_branch', report.git?.branch === 'sammel')
  check('debug.report_hooks_issue_when_unset', (report.issues || []).join(' ').includes('hooksPath'))
  check('debug.routes_include_debug', DEBUG_ROUTES.includes('/api/debug'))
  if (process.platform === 'win32') {
    check('debug.windows_secret_default_issue', (report.issues || []).join(' ').includes('/run/secrets'))
  }

  // Worktree: .git ist eine Datei, HEAD im Worktree-Gitdir, hooksPath im commondir.
  const wtRoot = path.join(fixture, 'worktree')
  mkdirSync(wtRoot)
  mkdirSync(path.join(fixture, 'wt-gitdir'))
  mkdirSync(path.join(fixture, 'wt-common'))
  writeFileSync(path.join(wtRoot, '.git'), 'gitdir: ../wt-gitdir\n')
  writeFileSync(path.join(fixture, 'wt-gitdir', 'HEAD'), 'ref: refs/heads/sammel\n')
  writeFileSync(path.join(fixture, 'wt-gitdir', 'commondir'), '../wt-common\n')
  writeFileSync(path.join(fixture, 'wt-common', 'config'), '[core]\n\thooksPath = .githooks\n')
  const wtReport = buildDebugReport({ env: { FACTORY_DEBUG: '1' }, rootDir: wtRoot, dbFile: path.join(fixture, 'factory.db') })
  check('debug.report_worktree_git', wtReport.git?.branch === 'sammel' && wtReport.git?.hooksActive === true && !(wtReport.issues || []).join(' ').includes('hooksPath'), JSON.stringify(wtReport.git))

  // Slice 2: Verdrahtung — Sanitizer fuer Provider/Counts + Routen-Gate.
  const sanitized = buildDebugReport({
    env: { FACTORY_DEBUG: '1' },
    rootDir: fixture,
    providers: [
      { id: 'nvidia', hasKey: true, apiKey: FAKE_SECRET },
      { name: 'ohne-key' },
    ],
    counts: { sessions: 3, note: FAKE_SECRET },
  })
  check('debug.providers_sanitized', JSON.stringify(sanitized.providers) === '[{"id":"nvidia","configured":true},{"id":"ohne-key","configured":false}]', JSON.stringify(sanitized.providers))
  check('debug.providers_available_counts', JSON.stringify(buildDebugReport({ env: { FACTORY_DEBUG: '1' }, rootDir: fixture, providers: [{ id: 'nvidia', available: true, keys: [] }, { id: 'groq', available: false, keys: [] }] }).providers) === '[{"id":"nvidia","configured":true},{"id":"groq","configured":false}]')
  check('debug.providers_keynames_are_not_presence', JSON.stringify(buildDebugReport({ env: { FACTORY_DEBUG: '1' }, rootDir: fixture, providers: [{ id: 'groq', available: false, keys: ['GROQ_API_KEY'] }] }).providers) === '[{"id":"groq","configured":false}]')
  check('debug.counts_numeric_only', sanitized.counts?.sessions === 3 && !JSON.stringify(sanitized.counts).includes(FAKE_SECRET))
  check('debug.sanitized_never_leaks', !JSON.stringify(sanitized).includes(FAKE_SECRET))

  const fakeRes = () => ({
    status: null, body: null,
    setHeader() {},
    writeHead(code) { this.status = code },
    end(body) { this.body = body },
  })
  const callDebug = async () => {
    const res = fakeRes()
    const handled = await systemRoutes({
      req: { method: 'GET', headers: {} }, res,
      url: new URL('http://localhost/api/debug'), route: '/api/debug',
    })
    return { handled, res }
  }
  const savedDebug = process.env.FACTORY_DEBUG
  try {
    delete process.env.FACTORY_DEBUG
    const off = await callDebug()
    check('debug.route_off_is_invisible', off.handled === false && off.res.status === null)
    process.env.FACTORY_DEBUG = '1'
    const on = await callDebug()
    let onBody = null
    try { onBody = JSON.parse(on.res.body || 'null') } catch { /* Testaufbau: ungueltiges JSON bleibt null */ }
    check('debug.route_on_answers', on.handled === true && on.res.status === 200 && onBody?.debug === true, `handled=${on.handled} status=${on.res.status}`)
    check('debug.route_providers_shape', Array.isArray(onBody?.providers) && onBody.providers.every((p) => Object.keys(p).every((k) => k === 'id' || k === 'configured')))
  } finally {
    if (savedDebug === undefined) delete process.env.FACTORY_DEBUG
    else process.env.FACTORY_DEBUG = savedDebug
  }

  // Slice 3: CLI-Werkzeug — derselbe Bericht ohne Server.
  const TOOL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'debug-status.mjs')
  const cliOn = spawnSync(process.execPath, [TOOL, '--json'], {
    encoding: 'utf8', timeout: 60000,
    env: { ...process.env, FACTORY_DEBUG: '1', NVIDIA_API_KEY: FAKE_SECRET },
  })
  let cliBody = null
  try { cliBody = JSON.parse(cliOn.stdout || 'null') } catch { /* Testaufbau: ungueltiges JSON bleibt null */ }
  check('debug.cli_json_on', cliOn.status === 0 && cliBody?.debug === true, `exit=${cliOn.status}`)
  check('debug.cli_never_leaks', !(cliOn.stdout || '').includes(FAKE_SECRET))
  const envOff = { ...process.env }
  delete envOff.FACTORY_DEBUG
  const cliOff = spawnSync(process.execPath, [TOOL, '--text'], { encoding: 'utf8', timeout: 60000, env: envOff })
  check('debug.cli_text_off_still_reports', cliOff.status === 0 && (cliOff.stdout || '').includes('debug:') && (cliOff.stdout || '').includes('issues:'), `exit=${cliOff.status}`)

  // Slice 4: modulare Bausteine — Config, Parser, Buffer.
  check('debugcfg.disabled_empty_track', readDebugConfig({}).enabled === false && readDebugConfig({}).track.length === 0)
  const cfgAll = readDebugConfig({ FACTORY_DEBUG: '1' })
  check('debugcfg.enabled_all_dimensions', cfgAll.enabled === true && JSON.stringify(cfgAll.track) === JSON.stringify([...DEBUG_DIMENSIONS]))
  check('debugcfg.track_csv_canonical', JSON.stringify(readDebugConfig({ FACTORY_DEBUG: '1', FACTORY_DEBUG_TRACK: 'skills,tools,tools,unknown' }).track) === '["tools","skills"]')
  check('debugcfg.track_empty_explicit', readDebugConfig({ FACTORY_DEBUG: '1', FACTORY_DEBUG_TRACK: '' }).track.length === 0)
  const cfgNum = readDebugConfig({ FACTORY_DEBUG: '1', FACTORY_DEBUG_FLUSH_MS: 'abc', FACTORY_DEBUG_LIVE_DELAY_MS: '999999', FACTORY_DEBUG_BUFFER_MAX: '5' })
  check('debugcfg.numeric_defaults_and_clamps', cfgNum.flushMs === 250 && cfgNum.liveDelayMs === 5000 && cfgNum.bufferMax === 10, JSON.stringify(cfgNum))
  check('debugcfg.dimension_mapping', dimensionForType('tool.call') === 'tools' && dimensionForType('skill.activated') === 'skills' && dimensionForType('manager.wake') === 'delegations' && dimensionForType('factory.terminal') === 'scripts' && dimensionForType('thinking.delta') === 'thinking' && dimensionForType('context.prompt') === 'prompts' && dimensionForType('routing.pick') === 'core')
  check('debugcfg.phase_mapping', phaseForType('routing.done') === 'llm' && phaseForType('tool.call') === 'tool' && phaseForType('manager.wake') === 'manager' && phaseForType('job.end') === 'job' && phaseForType('factory.terminal') === 'script' && phaseForType('daemon.boot') === 'system')

  const runStartMs = Date.parse('2026-12-15T00:00:00.000Z')
  const fromDb = normalizeEvent(
    { seq: 7, at: '2026-12-15T00:00:01.000Z', type: 'routing.done', data: JSON.stringify({ jobId: 'j1', ms: 42, tokens: 9, modell: 'm1', provider: 'p1', status: 'done' }) },
    { runStartMs },
  )
  check('debugparse.db_row', fromDb.seq === 7 && fromDb.tsOffsetMs === 1000 && fromDb.phase === 'llm' && fromDb.dimension === 'core' && fromDb.jobId === 'j1' && fromDb.durMs === 42 && fromDb.tokens === 9 && fromDb.model === 'm1' && fromDb.provider === 'p1' && fromDb.status === 'done', JSON.stringify(fromDb))
  const fromLive = normalizeEvent({ id: 8, t: '2026-12-15T00:00:02.000Z', type: 'tool.call', jobId: 'j1', werkzeug: 'read_file' }, { runStartMs })
  check('debugparse.live_envelope', fromLive.seq === 8 && fromLive.tool === 'read_file' && fromLive.phase === 'tool' && fromLive.dimension === 'tools' && fromLive.data?.jobId === 'j1')
  const corrupt = normalizeEvent({ seq: 9, at: '2026-12-15T00:00:03.000Z', type: 'job.end', data: 'not-json{' }, { runStartMs })
  check('debugparse.corrupt_isolated', corrupt.type === 'debug.parse_error' && corrupt.originalType === 'job.end' && Boolean(corrupt.parseError), JSON.stringify(corrupt))
  const rows = [
    { seq: 1, at: '2026-12-15T00:00:01.000Z', type: 'job.queued', data: '{"jobId":"j1"}' },
    { seq: 2, at: '2026-12-15T00:00:02.000Z', type: 'tool.call', data: '{"jobId":"j1"}' },
    { seq: 3, at: '2026-12-15T00:00:03.000Z', type: 'job.end', data: '{"jobId":"j1","status":"done"}' },
  ]
  const seen = []
  const parser = createParser({
    fetchBatch: async (since, limit) => rows.filter((r) => r.seq > since).slice(0, limit),
    limit: 2, runStartMs, onEvent: (e) => seen.push(e),
  })
  await parser.pumpOnce()
  const afterFirst = seen.length
  await parser.pumpOnce()
  check('debugparse.cursor_batches', afterFirst === 2 && seen.length === 3 && parser.seq === 3 && seen.map((e) => e.type).join(',') === 'job.queued,tool.call,job.end')

  const buf = new DebugBuffer({ max: 3 })
  buf.push({ seq: 1, type: 'manager.heartbeat', jobId: 'j1' })
  buf.push({ seq: 2, type: 'manager.heartbeat', jobId: 'j1' })
  const coalescedSize = buf.replaySince(0).length
  buf.push({ seq: 3, type: 'job.end', jobId: 'j1' })
  buf.push({ seq: 4, type: 'skill.activated', jobId: 'j1' })
  buf.push({ seq: 5, type: 'tool.call', jobId: 'j1' })
  const replayed = buf.replaySince(0)
  check('debugbuffer.coalesce_and_drop_heartbeat_first', coalescedSize === 1 && replayed.some((e) => e.type === 'job.end') && !replayed.some((e) => e.type === 'manager.heartbeat') && replayed.length === 3, replayed.map((e) => e.type).join(','))
  const buf2 = new DebugBuffer({ max: 2 })
  buf2.push({ seq: 1, type: 'tool.call', jobId: 'j1' })
  buf2.push({ seq: 2, type: 'job.end', jobId: 'j1' })
  buf2.push({ seq: 3, type: 'llm.fehler', jobId: 'j1' })
  check('debugbuffer.drop_oldest_noncritical_first', buf2.replaySince(0).map((e) => e.type).join(',') === 'job.end,llm.fehler')

  // Slice 5: Recorder (Filter + Verzoegerung), Routen-Gate, Debug-Server.
  const rec = createDebugRecorder({ config: readDebugConfig({ FACTORY_DEBUG: '1', FACTORY_DEBUG_TRACK: 'tools', FACTORY_DEBUG_FLUSH_MS: '5', FACTORY_DEBUG_LIVE_DELAY_MS: '0' }) })
  const fakeBus = new EventEmitter()
  rec.attach(fakeBus)
  const received = []
  rec.subscribe((e) => received.push(e))
  const nowIso = new Date().toISOString()
  fakeBus.emit('event', { id: 21, t: nowIso, type: 'tool.call', jobId: 'j1', werkzeug: 'read_file' })
  fakeBus.emit('event', { id: 22, t: nowIso, type: 'skill.activated', jobId: 'j1', skillKey: 'x' })
  await new Promise((r) => setTimeout(r, 80))
  check('debugrec.track_filter_and_flush', received.length === 1 && received[0].type === 'tool.call' && received[0].tool === 'read_file', JSON.stringify(received.map((e) => e.type)))
  const recOff = createDebugRecorder({ config: readDebugConfig({}) })
  check('debugrec.disabled_rejects', recOff.handle({ id: 1, t: nowIso, type: 'tool.call' }) === false && recOff.buffer.size === 0)
  const recDelay = createDebugRecorder({ config: readDebugConfig({ FACTORY_DEBUG: '1', FACTORY_DEBUG_FLUSH_MS: '5', FACTORY_DEBUG_LIVE_DELAY_MS: '80' }) })
  const delayed = []
  recDelay.subscribe((e) => delayed.push(e))
  recDelay.handle({ id: 31, t: nowIso, type: 'routing.done', jobId: 'j9', ms: 5 })
  await new Promise((r) => setTimeout(r, 25))
  const beforeDelay = delayed.length
  await new Promise((r) => setTimeout(r, 120))
  check('debugrec.live_delay_holds_then_releases', beforeDelay === 0 && delayed.length === 1)

  // Benchmark-Metriken: Issue-Link parsen, Events sortieren und auswerten,
  // damit der Verlauf zeigt, wann im System etwas lief und wann es fiel.
  check('benchmark.parse_issue_url', JSON.stringify(parseIssueUrl('https://github.com/vercel/ms/issues/284')) === JSON.stringify({ owner: 'vercel', repo: 'ms', number: 284, key: 'vercel/ms#284', url: 'https://github.com/vercel/ms/issues/284' }))
  check('benchmark.parse_rejects_non_issue', parseIssueUrl('https://github.com/vercel/ms') === null && parseIssueUrl('kein link') === null && parseIssueUrl('https://example.com/a/b/issues/1') === null)
  const unsorted = [
    { seq: 3, tsOffsetMs: 300, type: 'job.end', dimension: 'core', phase: 'job', jobId: 'j1', status: 'blocked', exit: 96 },
    { seq: 1, tsOffsetMs: 100, type: 'routing.pick', dimension: 'core', phase: 'llm', jobId: 'j1' },
    { seq: 2, tsOffsetMs: 200, type: 'llm.fehler', dimension: 'core', phase: 'llm', jobId: 'j1', status: 500 },
    { seq: 4, tsOffsetMs: 400, type: 'routing.done', dimension: 'core', phase: 'llm', jobId: 'j1', tokens: 42, durMs: 7 },
  ]
  const benchSum = summarizeEvents(unsorted)
  check('benchmark.summarize_sorts_timeline', benchSum.timeline.map((e) => e.seq).join(',') === '1,2,3,4')
  check('benchmark.summarize_counts', benchSum.counts.providerPicks === 1 && benchSum.counts.providerDone === 1 && benchSum.counts.llmErrors === 1 && benchSum.counts.tokens === 42 && benchSum.counts.durationMs === 7)
  check('benchmark.summarize_outcomes', benchSum.timeline[1].outcome === 'failed' && benchSum.timeline[2].outcome === 'failed' && benchSum.timeline[3].outcome === 'ok' && benchSum.outcome?.status === 'blocked' && benchSum.outcome?.exit === 96)
  check('benchmark.timeline_carries_fields', benchSum.timeline[0].tool === null && 'contractOk' in benchSum.timeline[2] && 'provider' in benchSum.timeline[2])
  // runStartMs gehoert zum fruehesten Ereignis, nicht zur ersten Zeile des
  // unsortierten Eingangs: sonst sind alle Offsets gegen ein falsches Null.
  const shuffled = summarizeEvents([
    { seq: 3, at: '2026-12-15T00:00:03.000Z', type: 'job.end', data: '{"jobId":"j1"}' },
    { seq: 1, at: '2026-12-15T00:00:01.000Z', type: 'job.queued', data: '{"jobId":"j1"}' },
    { seq: 2, at: '2026-12-15T00:00:02.000Z', type: 'tool.call', data: '{"jobId":"j1"}' },
  ])
  check('benchmark.runstart_is_earliest_event', shuffled.timeline.map((e) => e.tsOffsetMs).join(',') === '0,1000,2000', JSON.stringify(shuffled.timeline.map((e) => e.tsOffsetMs)))
  // Vordefiniert ist nur ms#284 (echter Trace + Treiber + Solo-Artefakt in
  // _bench). 782/sonnypyo hatten keine belegten Laeufe und duerfen nicht
  // als done mit fremden Metriken erscheinen.
  check('benchmark.predefined_only_ms284', JSON.stringify(Object.keys(defaultPredefined())) === '["vercel/ms#284"]')
  const traceFile = path.join(fixture, 'factory-trace.json')
  writeFileSync(traceFile, JSON.stringify([
    { id: 2, t: nowIso, type: 'job.end', jobId: 'benchjob', status: 'done', exit: 0 },
    { id: 1, t: nowIso, type: 'routing.done', jobId: 'benchjob', tokens: 10, ms: 5 },
  ]))
  const runner = createBenchmarkRunner({
    tickMs: 10,
    predefined: { 'vercel/ms#284': { solo: { durationMs: 127000, acceptancePass: 11 }, traceFile } },
  })
  const startedRun = runner.start('https://github.com/vercel/ms/issues/284')
  await new Promise((r) => setTimeout(r, 80))
  const gotRun = runner.get(startedRun.id)
  check('benchmark.runner_known_issue_done', gotRun?.state === 'done' && gotRun?.metrics?.factory?.total === 2 && gotRun?.metrics?.factory?.counts?.tokens === 10 && gotRun?.metrics?.solo?.durationMs === 127000, JSON.stringify(gotRun?.metrics))
  const unknownRun = runner.start('https://github.com/foo/bar/issues/1')
  await new Promise((r) => setTimeout(r, 80))
  check('benchmark.runner_unknown_unsupported', runner.get(unknownRun.id)?.state === 'unsupported')
  check('benchmark.runner_rejects_invalid', runner.start('kein link') === null)
  const removed782 = runner.start('https://github.com/hugomrdias/playwright-test/issues/782')
  await new Promise((r) => setTimeout(r, 50))
  check('benchmark.runner_782_now_unsupported', runner.get(removed782.id)?.state === 'unsupported' && !runner.get(removed782.id)?.metrics?.factory)
  const removedSonny = runner.start('https://github.com/sonnypyo/agent-cost-replay/issues/1')
  await new Promise((r) => setTimeout(r, 50))
  check('benchmark.runner_sonnypyo_now_unsupported', runner.get(removedSonny.id)?.state === 'unsupported')
  runner.stopAll()
  // Generischer Lauf: Ohne vorregistrierten Benchmark startet der Runner
  // einen echten Factory-Job fuer das gegebene Issue (Starter injiziert)
  // und spiegelt dessen Ende als done/failed — Solo ehrlich "missing".
  const genericRunner = createBenchmarkRunner({
    tickMs: 10,
    predefined: {},
    startIssueJob: async () => ({ id: 'job-bench-generic-1' }),
    // loadJob hier bewusst synchron: Die Verdrahtung liefert job() direkt
    // zurueck; der Runner muss beide Formen (sync/async) vertragen.
    loadJob: () => ({ state: 'complete', exit: 0, startedAt: '2026-01-01T00:00:00.000Z', finishedAt: '2026-01-01T00:01:00.000Z' }),
  })
  const genericRun = genericRunner.start('https://github.com/sonnypyo/agent-cost-replay/issues/1')
  await new Promise((r) => setTimeout(r, 150))
  const genericGot = genericRunner.get(genericRun.id)
  check('benchmark.runner_generic_issue_done', genericGot?.state === 'done' && genericGot?.jobId === 'job-bench-generic-1' && genericGot?.metrics?.factory?.durationMs === 60000 && genericGot?.steps?.solo === 'missing', JSON.stringify(genericGot))
  genericRunner.stopAll()
  const errorRunner = createBenchmarkRunner({
    tickMs: 10,
    predefined: {},
    startIssueJob: async () => ({ id: 'job-bench-generic-2' }),
    loadJob: () => ({ state: 'complete_with_errors', exit: 96 }),
  })
  const errorRun = errorRunner.start('https://github.com/sonnypyo/agent-cost-replay/issues/1')
  await new Promise((r) => setTimeout(r, 150))
  // Exit 96/`complete_with_errors` ist offen (wartet auf Eingang), nicht
  // gescheitert: der Lauf bleibt `running`, bis der Job terminal endet.
  check('benchmark.runner_generic_open_stays_running', errorRunner.get(errorRun.id)?.state === 'running' && errorRunner.get(errorRun.id)?.metrics?.factory?.exit === 96, JSON.stringify(errorRunner.get(errorRun.id)))
  errorRunner.stopAll()
  check('benchmark.runner_stop_generic_failed', errorRunner.get(errorRun.id)?.state === 'failed', JSON.stringify(errorRunner.get(errorRun.id)))
  const failRunner = createBenchmarkRunner({
    tickMs: 10,
    predefined: { 'vercel/ms#284': { solo: {}, traceFile, driverFile: path.join(fixture, 'driver.mjs') } },
    spawnDriver: () => { throw new Error('spawn kaputt') },
  })
  const failRun = failRunner.start('https://github.com/vercel/ms/issues/284', { rerun: true })
  await new Promise((r) => setTimeout(r, 80))
  const failGot = failRunner.get(failRun.id)
  check('benchmark.runner_spawn_failure_resets', failGot?.state === 'failed' && failGot?.spawned === false, JSON.stringify(failGot))
  failRunner.stopAll()
  // Runner-Deckel: hoechstens maxRuns gespeicherte Laeufe (aelteste fertige
  // fallen raus), hoechstens EIN Treiber gleichzeitig, Timeout killt den
  // haengenden Treiber, stop() killt das eigene Kind.
  const capRunner = createBenchmarkRunner({
    tickMs: 10, maxRuns: 2,
    predefined: { 'vercel/ms#284': { solo: {}, traceFile } },
  })
  capRunner.start('https://github.com/vercel/ms/issues/284')
  await new Promise((r) => setTimeout(r, 40))
  capRunner.start('https://github.com/vercel/ms/issues/284')
  await new Promise((r) => setTimeout(r, 40))
  capRunner.start('https://github.com/vercel/ms/issues/284')
  await new Promise((r) => setTimeout(r, 40))
  check('benchmark.runner_max_runs_evicts', capRunner.list().length === 2, `len=${capRunner.list().length}`)
  capRunner.stopAll()
  const fakeChild = () => {
    const child = new EventEmitter()
    child.killed = false
    child.kill = () => { child.killed = true }
    return child
  }
  let spawnCount = 0
  const oneDriver = createBenchmarkRunner({
    tickMs: 10, driverTimeoutMs: 60000,
    predefined: { 'vercel/ms#284': { solo: {}, traceFile, driverFile: 'driver.mjs' } },
    spawnDriver: () => { spawnCount += 1; return fakeChild() },
  })
  const runA = oneDriver.start('https://github.com/vercel/ms/issues/284', { rerun: true })
  await new Promise((r) => setTimeout(r, 40))
  const runB = oneDriver.start('https://github.com/vercel/ms/issues/284', { rerun: true })
  await new Promise((r) => setTimeout(r, 80))
  check('benchmark.runner_single_driver', spawnCount === 1 && oneDriver.get(runB.id)?.state === 'failed', `spawns=${spawnCount} b=${oneDriver.get(runB.id)?.state}`)
  oneDriver.stop(runA.id)
  oneDriver.stopAll()
  let timedChild = null
  const timeoutRunner = createBenchmarkRunner({
    tickMs: 10, driverTimeoutMs: 40,
    predefined: { 'vercel/ms#284': { solo: {}, traceFile, driverFile: 'driver.mjs' } },
    spawnDriver: () => { timedChild = fakeChild(); return timedChild },
  })
  const timedRun = timeoutRunner.start('https://github.com/vercel/ms/issues/284', { rerun: true })
  await new Promise((r) => setTimeout(r, 150))
  check('benchmark.runner_driver_timeout_kills', timeoutRunner.get(timedRun.id)?.state === 'failed' && timedChild?.killed === true, `state=${timeoutRunner.get(timedRun.id)?.state} killed=${timedChild?.killed}`)
  timeoutRunner.stopAll()
  let stoppedChild = null
  const stopRunner = createBenchmarkRunner({
    tickMs: 10, driverTimeoutMs: 60000,
    predefined: { 'vercel/ms#284': { solo: {}, traceFile, driverFile: 'driver.mjs' } },
    spawnDriver: () => { stoppedChild = fakeChild(); return stoppedChild },
  })
  const stopRun = stopRunner.start('https://github.com/vercel/ms/issues/284', { rerun: true })
  await new Promise((r) => setTimeout(r, 40))
  stopRunner.stop(stopRun.id)
  check('benchmark.runner_stop_kills', stoppedChild?.killed === true)
  stopRunner.stopAll()

  const handler = createDebugHandler({
    recorder: rec,
    getSnapshot: () => ({ debug: true, marker: 'test-snapshot' }),
    fetchHistory: async () => ([
      { seq: 41, at: nowIso, type: 'tool.call', data: JSON.stringify({ jobId: 'j1', werkzeug: 'read_file' }) },
      { seq: 42, at: nowIso, type: 'job.end', data: JSON.stringify({ jobId: 'j2', status: 'done' }) },
    ]),
  })
  const fakeHttpRes = () => ({
    status: null, body: '', headers: {},
    setHeader(k, v) { this.headers[k] = v },
    writeHead(code, hdrs) { this.status = code; Object.assign(this.headers, hdrs || {}) },
    write(chunk) { this.body += String(chunk); return true },
    end(body) { if (body) this.body += String(body) },
    on() {},
  })
  const callRoute = async (route, method = 'GET') => {
    const res = fakeHttpRes()
    const handled = await handler({ req: { method, headers: {}, url: route }, res, url: new URL(`http://127.0.0.1${route}`), route: route.split('?')[0] })
    return { handled, res }
  }
  const snap = await callRoute('/api/debug/snapshot')
  let snapBody = null
  try { snapBody = JSON.parse(snap.res.body || 'null') } catch { /* Testaufbau: ungueltiges JSON bleibt null */ }
  check('debugroute.snapshot', snap.handled === true && snap.res.status === 200 && snapBody?.marker === 'test-snapshot')
  const hist = await callRoute('/api/debug/history?jobId=j1')
  let histBody = null
  try { histBody = JSON.parse(hist.res.body || 'null') } catch { /* Testaufbau: ungueltiges JSON bleibt null */ }
  check('debugroute.history_job_filter', hist.handled === true && histBody?.events?.length === 1 && histBody.events[0].jobId === 'j1', JSON.stringify(histBody))
  // History muss das JUENGSTE Fenster liefern (tail liefert ASC aus den
  // juengsten 2000): limit=2 auf 5 Zeilen = seq 4,5 — nicht die aeltesten.
  const fiveRows = [1, 2, 3, 4, 5].map((seq) => ({ seq, at: nowIso, type: 'tool.call', data: '{"jobId":"j1"}' }))
  const histHandler = createDebugHandler({ recorder: rec, fetchHistory: async () => fiveRows })
  const histRes = fakeHttpRes()
  await histHandler({ req: { method: 'GET', headers: {}, url: '/x' }, res: histRes, url: new URL('http://127.0.0.1/api/debug/history?limit=2'), route: '/api/debug/history' })
  let histBody2 = null
  try { histBody2 = JSON.parse(histRes.body || 'null') } catch { /* Testaufbau: ungueltiges JSON bleibt null */ }
  check('debugroute.history_latest_window', histRes.status === 200 && histBody2.events.map((e) => e.seq).join(',') === '4,5' && histBody2.count === 5, JSON.stringify(histBody2?.events?.map((e) => e.seq)))
  const manyRows = Array.from({ length: 2500 }, (_, i) => ({ seq: i + 1, at: nowIso, type: 'tool.call', data: '{"jobId":"j1"}' }))
  const capHandler = createDebugHandler({ recorder: rec, fetchHistory: async () => manyRows })
  const capRes = fakeHttpRes()
  await capHandler({ req: { method: 'GET', headers: {}, url: '/x' }, res: capRes, url: new URL('http://127.0.0.1/api/debug/history?limit=5000'), route: '/api/debug/history' })
  let capBody = null
  try { capBody = JSON.parse(capRes.body || 'null') } catch { /* Testaufbau: ungueltiges JSON bleibt null */ }
  check('debugroute.history_cap_2000', capBody?.events?.length === 2000 && capBody.events[capBody.events.length - 1].seq === 2500 && capBody.count === 2500, `len=${capBody?.events?.length}`)
  const cfgGet = await callRoute('/api/debug/config')
  let cfgBody = null
  try { cfgBody = JSON.parse(cfgGet.res.body || 'null') } catch { /* Testaufbau: ungueltiges JSON bleibt null */ }
  check('debugroute.config_get', cfgGet.handled === true && Array.isArray(cfgBody?.config?.track))
  const jobHandler = createDebugHandler({
    recorder: rec,
    getJob: () => ({ id: 'j1', role: 'editor', task: 't', state: 'done', context: 'SENSITIVE-CONTEXT', result: 'SENSITIVE-RESULT', key: 'SECRET-KEY', usage: { tokens: 1 }, error: 'boom', contract: { ok: true } }),
  })
  const jobRes2 = fakeHttpRes()
  await jobHandler({ req: { method: 'GET', headers: {}, url: '/api/debug/job?id=j1' }, res: jobRes2, url: new URL('http://127.0.0.1/api/debug/job?id=j1'), route: '/api/debug/job' })
  let jobBody2 = null
  try { jobBody2 = JSON.parse(jobRes2.body || 'null') } catch { /* Testaufbau: ungueltiges JSON bleibt null */ }
  check('debugroute.job_whitelist', jobRes2.status === 200 && jobBody2?.job?.task === 't' && !JSON.stringify(jobBody2).includes('SENSITIVE') && !JSON.stringify(jobBody2).includes('SECRET-KEY') && jobBody2?.job?.contract?.ok === true)
  const editorHandler = createDebugHandler({
    recorder: rec,
    createJob: async (input) => ({ id: 'debug-x', role: input.role, task: input.task, state: 'queued', createdAt: 't', context: 'SENSITIVE', key: 'SECRET' }),
    setJobTask: async (id, task) => ({ id, task, previous: 'alt', state: 'queued' }),
  })
  const postJson = async (handler, route, body, headers = { 'x-factory-debug': '1' }) => {
    const res = fakeHttpRes()
    const req = new EventEmitter()
    req.method = 'POST'; req.headers = headers; req.url = route
    const pending = handler({ req, res, url: new URL(`http://127.0.0.1${route}`), route })
    req.emit('data', Buffer.from(JSON.stringify(body)))
    req.emit('end')
    await pending
    let parsed = null
    try { parsed = JSON.parse(res.body || 'null') } catch { /* Testaufbau: ungueltiges JSON bleibt null */ }
    return { res, parsed }
  }
  const created = await postJson(editorHandler, '/api/debug/job', { role: 'editor', task: 'Fixe den Roundtrip' })
  check('debugroute.job_create_whitelist', created.res.status === 201 && created.parsed?.job?.id === 'debug-x' && !JSON.stringify(created.parsed).includes('SENSITIVE') && !JSON.stringify(created.parsed).includes('SECRET'))
  const edited = await postJson(editorHandler, '/api/debug/job/task', { id: 'debug-x', task: 'Fixe den Roundtrip sauber' })
  check('debugroute.job_task_edit', edited.res.status === 200 && edited.parsed?.result?.task === 'Fixe den Roundtrip sauber' && edited.parsed?.result?.previous === 'alt')
  // Schreibende Routen: ohne Custom-Header kein Durchlass (CSRF-Simple-Request
  // kann keine Custom-Header setzen), fremde Origin nie, eigene Origin ja.
  // createJob zaehlt mit, damit ein 403 auch beweist, dass nichts angelegt wurde.
  let guardCreates = 0
  const guardHandler = createDebugHandler({
    recorder: rec,
    createJob: async (input) => { guardCreates += 1; return { id: 'guard-x', role: input.role, task: input.task, state: 'queued' } },
    setJobTask: async (id, task) => ({ id, task }),
  })
  const noHeader = await postJson(guardHandler, '/api/debug/job', { role: 'editor', task: 'Fixe den Roundtrip' }, { 'content-type': 'text/plain' })
  check('debugroute.post_without_custom_header_403', noHeader.res.status === 403 && guardCreates === 0, `status=${noHeader.res.status} creates=${guardCreates}`)
  const crossOrigin = await postJson(guardHandler, '/api/debug/job', { role: 'editor', task: 'Fixe den Roundtrip' }, { 'x-factory-debug': '1', origin: 'https://evil.example', host: '127.0.0.1', 'sec-fetch-site': 'cross-site' })
  check('debugroute.post_cross_origin_403', crossOrigin.res.status === 403 && guardCreates === 0, `status=${crossOrigin.res.status}`)
  const sameOrigin = await postJson(guardHandler, '/api/debug/job', { role: 'editor', task: 'Fixe den Roundtrip' }, { 'x-factory-debug': '1', origin: 'http://127.0.0.1', host: '127.0.0.1' })
  check('debugroute.post_same_origin_ok', sameOrigin.res.status === 201 && guardCreates === 1, `status=${sameOrigin.res.status}`)
  const badBenchNoHeader = await postJson(guardHandler, '/api/debug/benchmark', { issueUrl: 'https://github.com/vercel/ms/issues/284' }, {})
  check('debugroute.benchmark_post_guarded', badBenchNoHeader.res.status === 403, `status=${badBenchNoHeader.res.status}`)
  const badCfgNoHeader = await postJson(guardHandler, '/api/debug/config', { track: ['tools'] }, {})
  check('debugroute.config_post_guarded', badCfgNoHeader.res.status === 403, `status=${badCfgNoHeader.res.status}`)
  // Mit konfiguriertem Token: Nicht-Browser-Requests (ohne Origin) brauchen
  // ihn; die eigene Oberflaeche (Same-Origin + Custom-Header) nicht.
  const tokenHandler = createDebugHandler({
    recorder: rec, token: 'test-token-123',
    createJob: async (input) => ({ id: 'tok-x', role: input.role, task: input.task, state: 'queued' }),
  })
  const noToken = await postJson(tokenHandler, '/api/debug/job', { role: 'editor', task: 'Fixe den Roundtrip' }, { 'x-factory-debug': '1' })
  check('debugroute.post_token_required_no_origin', noToken.res.status === 401, `status=${noToken.res.status}`)
  const withToken = await postJson(tokenHandler, '/api/debug/job', { role: 'editor', task: 'Fixe den Roundtrip' }, { 'x-factory-debug': '1', 'x-factory-token': 'test-token-123' })
  check('debugroute.post_with_token_ok', withToken.res.status === 201, `status=${withToken.res.status}`)
  const tokenSameOrigin = await postJson(tokenHandler, '/api/debug/job', { role: 'editor', task: 'Fixe den Roundtrip' }, { 'x-factory-debug': '1', origin: 'http://127.0.0.1', host: '127.0.0.1' })
  check('debugroute.post_token_same_origin_ok', tokenSameOrigin.res.status === 201, `status=${tokenSameOrigin.res.status}`)
  // statusFor aus lib/http.mjs statt Eigenbau: enqueue-Fehlercodes sind 4xx.
  const codeHandler = createDebugHandler({
    recorder: rec,
    createJob: async () => { throw Object.assign(new Error('Rolle unbekannt: kaputt'), { code: 'unknown_role' }) },
    setJobTask: async () => { throw Object.assign(new Error('Session ist geschlossen'), { code: 'session_closed' }) },
  })
  const roleErr = await postJson(codeHandler, '/api/debug/job', { role: 'editor', task: 'Fixe den Roundtrip' })
  check('debugroute.statusfor_unknown_role', roleErr.res.status === 404, `status=${roleErr.res.status}`)
  const staleErr = await postJson(codeHandler, '/api/debug/job/task', { id: 'j1', task: 'Fixe den Roundtrip sauber' })
  check('debugroute.statusfor_session_closed', staleErr.res.status === 409, `status=${staleErr.res.status}`)
  // Session/Workspace an der Route: unbekannte oder geschlossene Session und
  // Workspace-Konflikt werden vor enqueue abgewiesen; ohne Workspace gewinnt
  // die Session-Bindung.
  let sessionCreates = 0
  let lastCreateInput = null
  const sessionHandler = createDebugHandler({
    recorder: rec,
    getSession: (id) => (id === 's1' ? { id, state: 'active', workspace: 'ws-a' } : id === 's-closed' ? { id, state: 'archived', workspace: 'ws-a' } : null),
    createJob: async (input) => { sessionCreates += 1; lastCreateInput = input; return { id: 'sess-x', role: input.role, task: input.task, state: 'queued' } },
  })
  const unknownSession = await postJson(sessionHandler, '/api/debug/job', { role: 'editor', task: 'Fixe den Roundtrip', sessionId: 'gibt-es-nicht' })
  check('debugroute.job_unknown_session_404', unknownSession.res.status === 404 && sessionCreates === 0, `status=${unknownSession.res.status}`)
  const closedSession = await postJson(sessionHandler, '/api/debug/job', { role: 'editor', task: 'Fixe den Roundtrip', sessionId: 's-closed' })
  check('debugroute.job_closed_session_409', closedSession.res.status === 409 && sessionCreates === 0, `status=${closedSession.res.status}`)
  const wsConflict = await postJson(sessionHandler, '/api/debug/job', { role: 'editor', task: 'Fixe den Roundtrip', sessionId: 's1', workspace: 'ws-b' })
  check('debugroute.job_workspace_conflict_400', wsConflict.res.status === 400 && sessionCreates === 0, `status=${wsConflict.res.status}`)
  const boundWs = await postJson(sessionHandler, '/api/debug/job', { role: 'editor', task: 'Fixe den Roundtrip', sessionId: 's1' })
  check('debugroute.job_session_workspace_bound', boundWs.res.status === 201 && lastCreateInput?.workspace === 'ws-a' && lastCreateInput?.sessionId === 's1', `status=${boundWs.res.status} ws=${lastCreateInput?.workspace}`)
  const auditRes = fakeHttpRes()
  await editorHandler({ req: { method: 'GET', headers: {}, url: '/api/debug/stats' }, res: auditRes, url: new URL('http://127.0.0.1/api/debug/stats'), route: '/api/debug/stats' })
  let auditBody = null
  try { auditBody = JSON.parse(auditRes.body || 'null') } catch { /* Testaufbau: ungueltiges JSON bleibt null */ }
  check('debugroute.editor_audit_log', Array.isArray(auditBody?.audit) && auditBody.audit.some((e) => e.action === 'job.create') && auditBody.audit.some((e) => e.action === 'job.task.edit'))
  check('debugserver.port_resolution', resolveDebugPort({}, 7717) === 7718 && resolveDebugPort({ FACTORY_DEBUG_PORT: '7901' }, 7717) === 7901)
  const dbg = await startDebugServer({ recorder: rec, port: 0, host: '127.0.0.1', getSnapshot: () => ({ debug: true, marker: 'srv' }) })
  try {
    const pageRes = await fetch(`http://127.0.0.1:${dbg.port}/`)
    const pageText = await pageRes.text()
    check('debugserver.page_on_own_port', pageRes.status === 200 && pageText.includes('Factory Debug') && pageText.includes('rel="icon"'))
    check('debugpage.preloads_history', pageText.includes("fetch('/api/debug/history") && pageText.includes('historyBtn') && pageText.includes('seenSeq'))
    check('debugpage.sort_and_benchmark', pageText.includes('sortSel') && pageText.includes('Chronologisch') && pageText.includes('dimSel') && pageText.includes('issueUrl') && pageText.includes('benchmarkBtn') && pageText.includes("fetch('/api/debug/benchmark"))
    let pageSyntaxOk = true
    try { new Function((pageText.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '') } catch { pageSyntaxOk = false }
    check('debugpage.script_syntax_valid', pageSyntaxOk)
    check('debugpage.clock_and_detail', pageText.includes('formatClock') && pageText.includes('toLocaleTimeString') && pageText.includes('eventDetail') && pageText.includes('jobInfoBtn') && pageText.includes("fetch('/api/debug/job") && pageText.includes('formatClock(t.ts)'))
    check('debugpage.evaluation_view', pageText.includes('evalBtn') && pageText.includes('evalOut') && pageText.includes('/api/debug/stats') && pageText.includes('Zuweisungen') && pageText.includes('Messwerte'))
    check('debugpage.evaluation_grouping_honest', pageText.includes('kein Call') && pageText.includes("'job:' + ev.jobId") && pageText.includes('Math.round(a.durMs)') && pageText.includes('nur verwaltet/Sweep'))
    check('debugpage.dashboard_merged', pageText.includes('dashState') && pageText.includes('dashFlags') && pageText.includes('scopeJob') && pageText.includes('Plausibilität') && pageText.includes('buildFlags') && pageText.includes('tab-dashboard'))
    check('debugpage.polling_guards', pageText.includes('pollingPaused') && pageText.includes('document.hidden'))
    check('debugpage.editor_diff_flow', pageText.includes('editorCreateBtn') && pageText.includes('editorTask') && pageText.includes('cmpMode') && pageText.includes('buildEventDiff') && pageText.includes('Fluss & Budget') && pageText.includes('cmpSourceB') && pageText.includes('lcsUnmatched') && pageText.includes('editorMission'))
    check('debugpage.provenance_views', pageText.includes('Prompt-Herkunft') && pageText.includes('Modell-Lifecycle') && pageText.includes('Ausreißer (Top-Latenzen)') && pageText.includes('Runtime-Entscheidungen') && pageText.includes('Kompression vorher'))
    const snapRes = await fetch(`http://127.0.0.1:${dbg.port}/api/debug/snapshot`)
    const snapJson = await snapRes.json().catch(() => null)
    check('debugserver.snapshot_over_http', snapRes.status === 200 && snapJson?.marker === 'srv')
    const benchRes = await fetch(`http://127.0.0.1:${dbg.port}/api/debug/benchmark`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-factory-debug': '1' },
      body: JSON.stringify({ issueUrl: 'https://github.com/foo/bar/issues/1' }),
    })
    const benchJson = await benchRes.json().catch(() => null)
    check('debugserver.benchmark_start', benchRes.status === 201 && Boolean(benchJson?.run?.id), `Status ${benchRes.status}`)
    await new Promise((r) => setTimeout(r, 80))
    const benchGetRes = await fetch(`http://127.0.0.1:${dbg.port}/api/debug/benchmark/${benchJson.run.id}`)
    const benchGetJson = await benchGetRes.json().catch(() => null)
    check('debugserver.benchmark_get_unsupported', benchGetRes.status === 200 && benchGetJson?.run?.state === 'unsupported', JSON.stringify(benchGetJson?.run?.state))
    const benchBadRes = await fetch(`http://127.0.0.1:${dbg.port}/api/debug/benchmark`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-factory-debug': '1' },
      body: JSON.stringify({ issueUrl: 'kein link' }),
    })
    check('debugserver.benchmark_rejects_bad_url', benchBadRes.status === 400)
    const benchNoGuardRes = await fetch(`http://127.0.0.1:${dbg.port}/api/debug/benchmark`, {
      method: 'POST', headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ issueUrl: 'https://github.com/vercel/ms/issues/284', rerun: true }),
    })
    check('debugserver.benchmark_post_needs_custom_header', benchNoGuardRes.status === 403, `Status ${benchNoGuardRes.status}`)
    check('debugpage.posts_send_debug_header', pageText.includes('x-factory-debug'))
    check('debugpage.solo_label_from_source', pageText.includes('kein Beleg') && !pageText.includes('Modell allein, aufgezeichnet'))
    const jobRes = await fetch(`http://127.0.0.1:${dbg.port}/api/debug/job?id=gibt-es-nicht-123`)
    const jobJson = await jobRes.json().catch(() => null)
    check('debugserver.job_not_found', jobRes.status === 404 && String(jobJson?.error || '').includes('Job nicht gefunden'))
    const statsRes = await fetch(`http://127.0.0.1:${dbg.port}/api/debug/stats`)
    const statsJson = await statsRes.json().catch(() => null)
    check('debugserver.stats_route', statsRes.status === 200 && statsJson?.stats?.enabled === true && typeof statsJson?.stats?.received === 'number')
    let collision = false
    try { await startDebugServer({ recorder: rec, port: dbg.port, host: '127.0.0.1' }) } catch { collision = true }
    check('debugserver.port_collision_rejected', collision === true)
    // Offene SSE-Verbindung (Debug-Seite) darf close() nicht blockieren.
    const sseAbort = new AbortController()
    const sseRes = await fetch(`http://127.0.0.1:${dbg.port}/api/debug/events`, { signal: sseAbort.signal })
    check('debugserver.sse_open', sseRes.status === 200)
    let closedFast = false
    void dbg.close().then(() => { closedFast = true })
    await new Promise((resolve) => setTimeout(resolve, 150))
    sseAbort.abort()
    check('debugserver.close_with_open_sse', closedFast === true)
  } finally {
    await dbg.close()
  }
  const disabledServer = await startDebugServer({ recorder: recOff, port: 0, host: '127.0.0.1' })
  check('debugserver.disabled_not_listening', disabledServer === null)
} finally {
  rmSync(fixture, { recursive: true, force: true })
}

console.log(`SUMMARY pass=${pass} fail=${fail}`)
process.exit(fail ? 1 : 0)
