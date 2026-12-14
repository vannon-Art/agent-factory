#!/usr/bin/env node
// RPM-Baseline: misst das echte Anfrage-Limit je Key.
// Regeln: Key-Werte bleiben im Speicher. Nach aussen geht nur provider#key#n.
// Kein Router-Zustand: pickKey/observe werden nicht benutzt, keine routing-Zeile.
import { getProvider, authHeaders, providerModel } from '../lib/providers.mjs'
import { loadKeys } from '../lib/routing/keystore.mjs'
import { effectiveEnv, projectEnv, dataEnv } from '../lib/env.mjs'
import { keyParts } from '../lib/keys.mjs'
import { writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const PROBE = {
  nvidia: { model: 'nvidia/nemotron-3.5-lightning-30b-a3b', pair: 24, gap: 1100, documented: 40 },
  agnes: { model: 'agnes-2.5-flash', pair: 12, gap: 1400, documented: 20 },
  openrouter: { model: 'nvidia/nemotron-3.5-lightning:free', pair: 0, gap: 2400, documented: 20 },
}
const MAX_CALLS_PER_KEY = 40
const RAMP = { nvidia: 40, agnes: 40, openrouter: 21 }
const SONDE_CALLS = 3

const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const valueOf = (name, fallback = '') => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const label = (pid, i) => `${pid}#key#${i}`
const hostOf = (url) => { try { return new URL(url).host } catch { return String(url || '') } }

function mask(text, secret) {
  let out = String(text || '')
  if (secret) out = out.replaceAll(secret, '***')
  out = out.replace(/\b(nvapi|sk)-[A-Za-z0-9_-]{8,}\b/g, '$1-***')
  return out.replace(/\s+/g, ' ').trim().slice(0, 240)
}

const calls = []
const secrets = new Map()

function remember(pid, index, value) { secrets.set(label(pid, index), value) }

function rlHeaders(res) {
  const out = {}
  for (const [name, value] of res.headers) {
    if (/rate|retry|quota|reset|limit/i.test(name)) out[name.toLowerCase()] = value
  }
  return out
}

async function call(pid, index) {
  const c = PROBE[pid]
  const provider = getProvider(pid)
  const key = loadKeys(effectiveEnv(), pid)[index] || ''
  const model = providerModel(provider, c.model)
  const url = `${String(model.baseUrl || provider.baseUrl).replace(/\/+$/, '')}/chat/completions`
  const started = Date.now()
  const record = { key: label(pid, index), provider: pid, host: hostOf(url), at: started, status: 0, ms: 0, err: '', rl: {} }
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(provider.auth, key, model.headers || {}) },
      body: JSON.stringify({
        model: c.model,
        messages: [{ role: 'user', content: 'ping' }],
        max_tokens: 1,
        temperature: 0,
        stream: false,
      }),
      signal: AbortSignal.timeout(20000),
    })
    record.status = res.status
    record.rl = rlHeaders(res)
    const text = await res.text().catch(() => '')
    if (!res.ok) {
      let detail = text
      try {
        const parsed = JSON.parse(text)
        detail = parsed?.error?.message || parsed?.message || text
      // Sonde: ein Fehler-Body ohne JSON faellt auf den Rohtext; die Antwort selbst ist der Befund.
      } catch {}
      record.err = mask(detail, key)
    }
  } catch (error) {
    record.err = mask(error?.message || String(error), key)
    record.abort = error?.name || ''
  }
  record.ms = Date.now() - started
  calls.push(record)
  return record
}

const isOk = (r) => r.status >= 200 && r.status < 300
const isDead = (r) => r.status === 401 || r.status === 403

function provenance(provider) {
  const layers = [
    ['project', projectEnv()],
    ['overlay', dataEnv()],
    ['process', process.env],
  ]
  const rows = []
  for (const name of provider.keyEnv || []) {
    for (const [layer, env] of layers) {
      const raw = env?.[name]
      if (raw === undefined) continue
      const parts = keyParts(raw, 9).length
      if (parts) rows.push({ name, layer, parts })
    }
  }
  return rows
}

function inventory() {
  const env = effectiveEnv()
  return ['nvidia', 'agnes', 'openrouter'].map((pid) => {
    const provider = getProvider(pid)
    const pool = loadKeys(env, pid)
    pool.forEach((value, i) => remember(pid, i, value))
    const model = providerModel(provider, PROBE[pid].model)
    return {
      provider: pid,
      keys: pool.length,
      model: PROBE[pid].model,
      host: hostOf(model.baseUrl || provider.baseUrl),
      documentedRpm: PROBE[pid].documented,
      provenance: provenance(provider),
    }
  })
}

function summary() {
  const byKey = {}
  for (const call of calls) {
    const s = byKey[call.key] || { key: call.key, total: 0, ok: 0, r429: 0, dead: 0, other: 0, first429At: null, rl: {}, first: null, last: null }
    s.total += 1
    if (isOk(call)) s.ok += 1
    else if (call.status === 429) { s.r429 += 1; if (s.first429At === null) s.first429At = call.at }
    else if (isDead(call)) s.dead += 1
    else s.other += 1
    if (Object.keys(call.rl).length) s.rl = call.rl
    if (!s.first) s.first = { status: call.status, err: call.err }
    s.last = { status: call.status, err: call.err, ms: call.ms }
    byKey[call.key] = s
  }
  return { totalCalls: calls.length, byKey }
}

function write(outMode) {
  const out = valueOf('--out', path.join(os.tmpdir(), `rpm-baseline-${outMode}-${Date.now()}.json`))
  const data = { mode: outMode, startedAt: new Date(calls[0]?.at || Date.now()).toISOString(), totalCalls: calls.length, calls, summary: summary() }
  writeFileSync(out, JSON.stringify(data, null, 2))
  return out
}

async function sonde() {
  const inv = inventory()
  const results = []
  for (const entry of inv) {
    const provider = getProvider(entry.provider)
    const limit = entry.provider === 'openrouter' ? 2 : SONDE_CALLS
    for (let i = 0; i < entry.keys; i++) {
      const runs = []
      for (let n = 0; n < limit; n++) {
        const r = await call(entry.provider, i)
        runs.push({ status: r.status, ms: r.ms, rl: r.rl, err: r.err })
        if (isDead(r) || r.status === 429) break
        await sleep(1500)
      }
      results.push({ key: label(entry.provider, i), runs })
      await sleep(1500)
    }
  }
  return { inventory: inv, results }
}

async function pair(pid) {
  const entry = PROBE[pid]
  if (!entry) throw new Error(`unbekannter Provider ${pid}`)
  const provider = getProvider(pid)
  const pool = loadKeys(effectiveEnv(), pid)
  pool.forEach((value, i) => remember(pid, i, value))
  const live = []
  for (let i = 0; i < pool.length && live.length < 2; i++) {
    const r = await call(pid, i)
    if (isOk(r) || r.status === 429) live.push({ index: i, pre: { status: r.status, rl: r.rl } })
    await sleep(1200)
  }
  if (live.length < 2) return { provider: pid, verdict: 'not_enough_live_keys', live }
  const [A, B] = live
  let first429 = null
  let sequence = []
  outer:
  for (let n = 0; n < entry.pair; n++) {
    for (const [slot, key] of [['A', A], ['B', B]]) {
      const r = await call(pid, key.index)
      sequence.push({ slot, key: label(pid, key.index), n, status: r.status, at: r.at })
      if (r.status === 429) { first429 = { slot, key: label(pid, key.index), n, rl: r.rl, err: r.err }; break outer }
      await sleep(entry.gap)
    }
  }
  let otherProbe = null
  if (first429) {
    await sleep(1500)
    const other = first429.slot === 'A' ? B : A
    const r = await call(pid, other.index)
    otherProbe = { key: label(pid, other.index), status: r.status, rl: r.rl, err: r.err }
  }
  const shared = Boolean(otherProbe && otherProbe.status === 429)
  return {
    provider: pid,
    documentedRpm: entry.documented,
    pairLimitPerKey: entry.pair,
    first429,
    otherProbe,
    verdict: first429 ? (shared ? 'shared' : 'per_key') : 'per_key_at_least_tested',
    callsInWindow: sequence.length,
    sequence,
  }
}

async function ramp(pid) {
  const entry = PROBE[pid]
  const pool = loadKeys(effectiveEnv(), pid)
  pool.forEach((value, i) => remember(pid, i, value))
  const max = Math.min(MAX_CALLS_PER_KEY, RAMP[pid] || 40)
  const requested = valueOf("--indices")
  const targets = requested ? requested.split(",").map(Number).filter(Number.isInteger) : pid === "openrouter" ? [0] : [0, 1]
  const out = []
  for (const index of targets) {
    if (!pool[index]) continue
    const first = await call(pid, index)
    const run = {
      key: label(pid, index),
      pre: { status: first.status, rl: first.rl, err: first.err },
      calls: 1,
      ok: isOk(first) ? 1 : 0,
      first429: first.status === 429 ? 1 : null,
      stopped: first.status === 429 ? '429' : isOk(first) ? '' : `pre ${first.status}`,
    }
    if (isOk(first)) {
      for (let n = 2; n <= max; n++) {
        const r = await call(pid, index)
        run.calls = n
        if (isOk(r)) run.ok += 1
        if (r.status === 429) { run.first429 = n; run.stopped = '429'; break }
        if (isDead(r) || r.status >= 400) { run.stopped = `status ${r.status}`; break }
        await sleep(Math.max(entry.gap, 1000))
      }
    }
    out.push(run)
    if (index !== targets[targets.length - 1]) await sleep(61000)
  }
  return { provider: pid, maxCallsPerKey: max, runs: out }
}

async function control() {
  const out = []
  for (let n = 0; n < 10; n++) {
    for (const pid of ['nvidia', 'agnes']) {
      const index = 0
      const r = await call(pid, index)
      out.push({ provider: pid, key: label(pid, index), n, status: r.status, err: r.err })
      await sleep(1200)
    }
  }
  return { mode: 'cross-provider', calls: out, cross429: out.some((entry) => entry.status === 429) }
}
async function main() {
  if (flag('--dry-run')) {
    console.log(JSON.stringify(inventory(), null, 2))
    return
  }
  if (flag('--sonde')) {
    const result = await sonde()
    const out = write('sonde')
    console.log(JSON.stringify({ ...result, summary: summary().byKey, totalCalls: calls.length, file: out }, null, 2))
    return
  }
  const pid = valueOf('--pair') || valueOf('--ramp')
  if (flag('--pair')) {
    const result = await pair(pid)
    const out = write(`pair-${pid}`)
    console.log(JSON.stringify({ ...result, totalCalls: calls.length, summary: summary().byKey, file: out }, null, 2))
    return
  }
  if (flag('--ramp')) {
    const result = await ramp(pid)
    const out = write(`ramp-${pid}`)
    console.log(JSON.stringify({ ...result, totalCalls: calls.length, summary: summary().byKey, file: out }, null, 2))
    return
  }
  if (flag('--control')) {
    const result = await control()
    const out = write('control')
    console.log(JSON.stringify({ ...result, totalCalls: calls.length, summary: summary().byKey, file: out }, null, 2))
    return
  }
  console.error('Modus fehlt: --dry-run | --sonde | --pair <provider> | --ramp <provider> | --control')
  process.exitCode = 2
}

main().catch((error) => {
  console.error(mask(error?.stack || error?.message || error))
  process.exitCode = 1
})
