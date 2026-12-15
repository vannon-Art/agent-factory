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
  const cfgGet = await callRoute('/api/debug/config')
  let cfgBody = null
  try { cfgBody = JSON.parse(cfgGet.res.body || 'null') } catch { /* Testaufbau: ungueltiges JSON bleibt null */ }
  check('debugroute.config_get', cfgGet.handled === true && Array.isArray(cfgBody?.config?.track))
  check('debugserver.port_resolution', resolveDebugPort({}, 7717) === 7718 && resolveDebugPort({ FACTORY_DEBUG_PORT: '7901' }, 7717) === 7901)
  const dbg = await startDebugServer({ recorder: rec, port: 0, host: '127.0.0.1', getSnapshot: () => ({ debug: true, marker: 'srv' }) })
  try {
    const pageRes = await fetch(`http://127.0.0.1:${dbg.port}/`)
    const pageText = await pageRes.text()
    check('debugserver.page_on_own_port', pageRes.status === 200 && pageText.includes('Factory Debug'))
    const snapRes = await fetch(`http://127.0.0.1:${dbg.port}/api/debug/snapshot`)
    const snapJson = await snapRes.json().catch(() => null)
    check('debugserver.snapshot_over_http', snapRes.status === 200 && snapJson?.marker === 'srv')
    let collision = false
    try { await startDebugServer({ recorder: rec, port: dbg.port, host: '127.0.0.1' }) } catch { collision = true }
    check('debugserver.port_collision_rejected', collision === true)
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
