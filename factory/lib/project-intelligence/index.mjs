// Project Intelligence: Profile persistieren, Testplaene mit
// Snapshot-Hash erzeugen und Pläne ohne Shell ausführen. Jeder Lauf
// bezieht sich auf den Hash aus Git-HEAD und den Inhalten der
// geaenderten Dateien; Ergebnisse kommen strukturiert zurueck
// (Exit-Code, Dauer, begrenzte Ausgabe-Schwaenze), volle Logs bleiben
// in der Ergebniszeile als Schwaenze erhalten, nie als erfundene
// Zusammenfassung.

import { spawn, execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { get, run, all } from '../db.mjs'
import { nowIso } from '../store.mjs'
import { buildProjectProfile } from './profile.mjs'
import { planForProfile } from './parser.mjs'

export function resolveProjectRoot(rootInput) {
  return path.resolve(String(rootInput || '').trim() || process.cwd())
}

function safeJson(text) {
  try { return text ? JSON.parse(text) : null } catch { return null }
}

export function getOrBuildProfile(rootInput, { rebuild = false } = {}) {
  const root = resolveProjectRoot(rootInput)
  if (!rebuild) {
    const row = get('SELECT * FROM project_profiles WHERE root = ?', root)
    if (row) return { ...safeJson(row.profile_json), cached: true, updatedAt: row.updated_at }
  }
  const profile = buildProjectProfile(root)
  run(
    `INSERT OR REPLACE INTO project_profiles (root, profile_json, updated_at) VALUES (?, ?, ?)`,
    root, JSON.stringify(profile), nowIso(),
  )
  return { ...profile, cached: false }
}

export function changedFilesFromGit(rootInput) {
  const root = resolveProjectRoot(rootInput)
  try {
    const out = execFileSync('git', ['-C', root, 'status', '--porcelain'], { encoding: 'utf8', timeout: 15000 })
    return out.split(/\r?\n/).filter(Boolean).map((line) => {
      const rest = line.slice(3).trim()
      const target = rest.includes(' -> ') ? rest.split(' -> ').pop() : rest
      return target.replace(/^"|"$/g, '')
    }).filter(Boolean).slice(0, 200)
  } catch {
    return null
  }
}

export function snapshotHash(rootInput, changedFiles = []) {
  const root = resolveProjectRoot(rootInput)
  let head = 'none'
  try {
    head = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8', timeout: 10000 }).trim() || 'none'
  } catch { head = 'none' }
  const hash = createHash('sha256')
  hash.update(head)
  for (const file of [...changedFiles].sort()) {
    hash.update(String(file))
    try { hash.update(fs.readFileSync(path.join(root, file))) } catch { hash.update('missing') }
  }
  return `${head}:${hash.digest('hex').slice(0, 16)}`
}

export function createTestPlan(rootInput, changedFilesInput) {
  const root = resolveProjectRoot(rootInput)
  const profile = getOrBuildProfile(root)
  const changedFiles = Array.isArray(changedFilesInput)
    ? changedFilesInput.map((file) => String(file).replace(/\\/g, '/')).slice(0, 200)
    : (changedFilesFromGit(root) || [])
  const plan = planForProfile(profile, changedFiles)
  const id = `tplan-${randomUUID().slice(0, 12)}`
  const createdAt = nowIso()
  const hash = snapshotHash(root, changedFiles)
  run(
    `INSERT INTO test_plans (id, root, adapter, coverage, changed_files_json, plan_json, snapshot_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id, root, plan.adapter, plan.coverage,
    JSON.stringify(changedFiles), JSON.stringify(plan), hash, createdAt,
  )
  return { id, root, snapshotHash: hash, changedFiles, ...plan, createdAt }
}

function planRow(row) {
  if (!row) return null
  return {
    id: row.id,
    root: row.root,
    adapter: row.adapter,
    coverage: row.coverage,
    changedFiles: safeJson(row.changed_files_json) || [],
    plan: safeJson(row.plan_json) || {},
    snapshotHash: row.snapshot_hash,
    createdAt: row.created_at,
  }
}

export function getTestPlan(planId) {
  return planRow(get('SELECT * FROM test_plans WHERE id = ?', String(planId || '')))
}

export function listTestPlans(limit = 20) {
  const chosen = Math.max(1, Math.min(100, Number(limit) || 20))
  return all('SELECT * FROM test_plans ORDER BY created_at DESC, id DESC LIMIT ?', chosen).map(planRow)
}

function runCommand(argv, cwd) {
  return new Promise((resolve) => {
    const started = Date.now()
    const exe = argv[0] === 'npm' && process.platform === 'win32' ? 'npm.cmd' : argv[0]
    const child = spawn(exe, argv.slice(1), { cwd, shell: false, windowsHide: true })
    let stdout = ''
    let stderr = ''
    let stdoutBytes = 0
    let stderrBytes = 0
    // Aufraeumen: der Prozess kann beim Timeout schon beendet sein.
    const timer = setTimeout(() => { try { child.kill('SIGKILL') } catch {} }, 120000)
    child.stdout?.on('data', (chunk) => {
      stdoutBytes += chunk.length
      stdout = (stdout + chunk.toString('utf8')).slice(-6000)
    })
    child.stderr?.on('data', (chunk) => {
      stderrBytes += chunk.length
      stderr = (stderr + chunk.toString('utf8')).slice(-6000)
    })
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ argv, exitCode: null, error: error.message, durationMs: Date.now() - started, stdoutTail: stdout, stderrTail: stderr, stdoutBytes, stderrBytes })
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      resolve({ argv, exitCode: code, signal: signal || null, durationMs: Date.now() - started, stdoutTail: stdout, stderrTail: stderr, stdoutBytes, stderrBytes })
    })
  })
}

export async function runTestPlan(planId) {
  const plan = getTestPlan(planId)
  if (!plan) return null
  const startedAt = nowIso()
  const commands = Array.isArray(plan.plan?.commands) ? plan.plan.commands : []
  const results = []
  if (!commands.length) {
    results.push({ error: 'no-commands', coverage: plan.coverage })
  }
  for (const command of commands) {
    results.push(await runCommand(command.argv, plan.root))
  }
  const finishedAt = nowIso()
  const status = commands.length && results.every((entry) => entry.exitCode === 0) ? 'pass' : 'fail'
  const runId = `trun-${randomUUID().slice(0, 12)}`
  run(
    `INSERT INTO test_runs (id, plan_id, status, results_json, started_at, finished_at) VALUES (?, ?, ?, ?, ?, ?)`,
    runId, plan.id, status, JSON.stringify(results), startedAt, finishedAt,
  )
  return { runId, planId: plan.id, status, coverage: plan.coverage, snapshotHash: plan.snapshotHash, results, startedAt, finishedAt }
}
