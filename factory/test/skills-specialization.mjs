// Abnahme der Spezialisierungs-Migration: Design- und Engine-Editor duerfen
// nicht denselben Kerne-Skill erhalten, und die Telemetrie muss die fachliche
// Achse getrennt von der breiten Domain persistieren.
import path from 'node:path'
import { mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.skills-specialization-test')
let failed = 0
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'factory.db')

const { run, get, closeDb } = await import('../lib/db.mjs')
const {
  buildSkillPoolView, classifyWorkDomain, computeAgentWorkMetrics, detectWorkSpecialization,
  recordAgentWorkTelemetry, selectSkillSpec,
} = await import('../lib/skills.mjs')

try {
  const design = detectWorkSpecialization({ role: 'editor', task: 'React Canvas SVG Layout Design' })
  const engine = detectWorkSpecialization({ role: 'editor', task: 'Engine Tick SQLite Worker Pool' })
  const qa = detectWorkSpecialization({ role: 'team-lead', task: 'QA Review Contract Gate' })
  const orchestrator = detectWorkSpecialization({ role: 'orchestrator', task: 'Delegation und Spawn planen' })
  const designSkill = selectSkillSpec('frontend', { role: 'editor', task: 'React Canvas SVG Design' })
  const engineSkill = selectSkillSpec('architecture', { role: 'editor', task: 'Engine Tick SQLite Worker Pool' })
  ok('skills.specialization_editor_design_vs_engine',
    design?.id === 'design-editor' && engine?.id === 'engine-editor' &&
    designSkill?.specialization === 'design-editor' && engineSkill?.specialization === 'engine-editor' &&
    designSkill?.key !== engineSkill?.key,
    `design=${designSkill?.key}, engine=${engineSkill?.key}`)
  ok('skills.specialization_role_catalogs',
    qa?.id === 'team-lead-qa' && orchestrator?.id === 'orchestrator-command' &&
    classifyWorkDomain({ role: 'editor', task: '', context: '' }) === 'frontend')

  const now = new Date().toISOString()
  run("INSERT INTO agents (id, role, owner, state, jobs, tokens, created_at) VALUES ('ag-spec', 'editor', 'test', 'active', 0, 0, ?)", now)
  const job = {
    id: 'job-spec', job_kind: 'work', agent_id: 'ag-spec', role: 'editor',
    state: 'complete', status: 'complete', exit: 0,
    contract: JSON.stringify({ ok: true, evidence: ['ui.jsx'] }),
    started_at: now, finished_at: now, created_at: now,
  }
  recordAgentWorkTelemetry(job, { agentId: 'ag-spec', taskDomain: 'frontend', specialization: 'design-editor', xpDelta: 10 })
  const metrics = computeAgentWorkMetrics('ag-spec', 'editor')
  const pool = buildSkillPoolView('ag-spec', 'editor', 1)
  const row = get("SELECT specialization FROM agent_work_telemetry WHERE job_id = 'job-spec'")
  ok('skills.telemetry_persists_specialization_and_exposes_ui_fields',
    row?.specialization === 'design-editor' && metrics.specialization === 'design-editor' &&
    pool.specialization === 'design-editor' && pool.skillFrequencyBoost === 1 &&
    metrics.stagnating === false,
    `row=${row?.specialization}, metrics=${metrics.specialization}, boost=${pool.skillFrequencyBoost}`)
} finally {
  closeDb()
}

if (failed) {
  console.error(`${failed} Pruefung(en) fehlgeschlagen`)
  process.exitCode = 1
} else {
  console.log('skills-specialization: alle Pruefungen gruen')
}