// Abnahme der messbaren Kontextguete: Position und Formatflags kritischer
// Abschnitte, Gamma aus der U-Kurve, echte Spalten in `agent_work_telemetry`
// und die Ablage zwischen Prompt-Bau und Telemetrie.
import path from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'

const TMP = mkdtempSync(path.join(os.tmpdir(), 'factory-gamma-'))
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'gamma.db')

const { ok, done } = await import('./harness.mjs').then((m) => m.createRunner())

const {
  GAMMA_RHO_MAX,
  GAMMA_PROVIDER_RHO_MAX,
  GAMMA_FORMAT_PENALTY,
  rhoMaxForProvider,
  rho,
  tau,
  gammaForSections,
  extractCriticalSections,
  locateSections,
  contextSectionsForPrompt,
  recordContextSections,
  takeContextSections,
  pendingContextJobs,
} = await import('../lib/analytics/context-gamma.mjs')
const { run, get, closeDb } = await import('../lib/db.mjs')
const { recordAgentWorkTelemetry } = await import('../lib/skill-telemetry.mjs')

const TASK = 'Erste Zeile: die Telemetrie braucht eine Position.\nZweite Zeile: der Formatflag nennt Whitespace.'
const PROMPT = `Systemkopf\n\n${TASK}\n\nSCHLUSS: Abnahmeregeln stehen hinten.`

try {
  // --- 1. Formel ----------------------------------------------------------
  ok('gamma.default_rho_max', GAMMA_RHO_MAX === 0.03)
  ok('gamma.provider_override_open', Object.keys(GAMMA_PROVIDER_RHO_MAX).length === 0, 'keine erfundene Kalibrierung')
  ok('gamma.rho_edges', rho(0) === 0 && rho(1) === 0 && rho(0.5) === GAMMA_RHO_MAX, `mitte=${rho(0.5)}`)
  ok('gamma.rho_max_configurable', rho(0.5, 0.1) === 0.1)
  ok('gamma.provider_fallback', rhoMaxForProvider('anthropic') === GAMMA_RHO_MAX && rhoMaxForProvider('', { anthropic: 0.05 }) === GAMMA_RHO_MAX)
  ok('gamma.provider_override_used', rhoMaxForProvider('anthropic', { anthropic: 0.05 }) === 0.05)
  ok('gamma.tau_flags',
    tau({}) === 1 && tau({ whitespace: 'collapsed' }) === 1 + GAMMA_FORMAT_PENALTY.whitespace &&
    tau({ whitespace: 'collapsed', casing: 'changed' }) === 1 + GAMMA_FORMAT_PENALTY.whitespace + GAMMA_FORMAT_PENALTY.casing,
    `${tau({ whitespace: 'collapsed', casing: 'changed' })}`)

  // --- 2. Abschnitte ableiten --------------------------------------------
  const atoms = extractCriticalSections({ task: TASK })
  const withGoal = extractCriticalSections({ task: TASK, goal: 'Ziel: Gamma messbar machen.' })
  ok('gamma.sections_extracted', atoms.length === 2 && atoms.every((atom) => atom.priority === 1) &&
    withGoal.length === 3 && withGoal[2].priority === 0.8,
    `${atoms.length}+1 Abschnitte, Prioritaeten ${withGoal.map((atom) => atom.priority).join('/')}`)
  ok('gamma.sections_deterministic', atoms.map((atom) => atom.atomId).join() === extractCriticalSections({ task: TASK }).map((atom) => atom.atomId).join())
  ok('gamma.sections_capped', extractCriticalSections({ task: TASK }, { maxAtoms: 1 }).length === 1)
  ok('gamma.sections_dedupe',
    extractCriticalSections({ task: 'Zeile eins mit Inhalt.', goal: 'Zeile eins mit Inhalt.' }).length === 1,
    'gleicher Text zaehlt einmal')

  // --- 3. Position und Formatflags --------------------------------------
  const located = locateSections(PROMPT, atoms)
  ok('gamma.position_range', located.every((section) => section.position_x >= 0 && section.position_x <= 1 && section.found === true),
    located.map((section) => section.position_x).join('/'))
  ok('gamma.position_order', located[0].position_x < located[1].position_x, located.map((section) => section.position_x).join(' < '))
  ok('gamma.flags_word_for_word', located[0].format_flags.whitespace === 'none' && located[0].format_flags.casing === 'none')
  const spacey = extractCriticalSections({ task: 'Die  Telemetrie   braucht eine Position im Prompt.' })
  const collapsedPrompt = 'Kopf\n\nDie Telemetrie braucht eine Position im Prompt.\n\nEnde'
  const collapsed = locateSections(collapsedPrompt, spacey)
  ok('gamma.flags_whitespace', collapsed[0].format_flags.whitespace === 'collapsed' && collapsed[0].found === true,
    JSON.stringify(collapsed[0].format_flags))
  const cased = locateSections('Kopf\n\nErste Zeile: DIE TELEMETRIE BRAUCHT EINE POSITION.\n\nEnde', atoms)
  ok('gamma.flags_casing', cased[0].format_flags.casing === 'changed' && cased[0].found === true, JSON.stringify(cased[0].format_flags))
  const missing = locateSections('Kopf ohne den Abschnitt\n\nEnde', atoms)
  ok('gamma.missing_not_invented', missing.every((section) => section.position_x === null && section.found === false), 'keine Wunschposition')

  // --- 4. Gamma ----------------------------------------------------------
  const middle = gammaForSections([{ atom_id: 'x', position_x: 0.5, format_flags: {}, priority: 1, found: true }])
  const expected = Number(Math.exp(-GAMMA_RHO_MAX).toFixed(6))
  ok('gamma.ucurve_value', middle.value === expected, `${middle.value} == ${expected}`)
  const edge = gammaForSections([{ atom_id: 'x', position_x: 0.02, format_flags: {}, priority: 1, found: true }])
  ok('gamma.edge_better', edge.value > middle.value, `${edge.value} > ${middle.value}`)
  const dirty = gammaForSections([{ atom_id: 'x', position_x: 0.5, format_flags: { whitespace: 'collapsed', casing: 'changed' }, priority: 1, found: true }])
  ok('gamma.flags_worse', dirty.value < middle.value, `${dirty.value} < ${middle.value}`)
  const partial = gammaForSections([
    { atom_id: 'x', position_x: 0.5, format_flags: {}, priority: 1, found: true },
    { atom_id: 'y', position_x: null, format_flags: {}, priority: 1, found: false },
  ])
  ok('gamma.partial_names_gap', partial.missing === 1 && /nicht im Prompt/.test(partial.reason || ''), partial.reason)
  const empty = gammaForSections([])
  ok('gamma.empty_null', empty.value === null && empty.reason === 'keine kritischen Abschnitte')
  const nothingFound = gammaForSections([{ atom_id: 'x', position_x: null, found: false }])
  ok('gamma.nothing_found_null', nothingFound.value === null && /kein Abschnitt/.test(nothingFound.reason))

  const built = contextSectionsForPrompt({ task: TASK, promptText: PROMPT })
  ok('gamma.prompt_api', built.sections.length === 2 && built.gamma.value > 0 && built.gamma.value <= 1, `${built.sections.length} Abschnitte, gamma=${built.gamma.value}`)

  // --- 5. Ablage zwischen Prompt-Bau und Telemetrie ---------------------
  ok('gamma.pending_queue', pendingContextJobs() === 0 || Number.isFinite(pendingContextJobs()))
  recordContextSections('job-pending', built)
  ok('gamma.pending_once', takeContextSections('job-pending') === built && takeContextSections('job-pending') === null)

  // --- 6. Echte Spalten und echte Zeile ---------------------------------
  const columns = ['quality_signals', 'context_atoms', 'context_gamma', 'context_gamma_reason']
  const info = []
  for (const column of columns) {
    const found = get(`SELECT name FROM pragma_table_info('agent_work_telemetry') WHERE name = ?`, column)
    info.push(found ? column : `!${column}`)
  }
  ok('gamma.schema_columns', info.every((entry) => !entry.startsWith('!')), info.join(','))

  const now = new Date().toISOString()
  run("INSERT INTO agents (id, role, owner, state, jobs, tokens, created_at) VALUES ('ag-g', 'editor', 'test', 'active', 0, 0, ?)", now)
  const job = {
    id: 'job-gamma', agent_id: 'ag-g', role: 'editor', job_kind: 'work', state: 'complete',
    status: 'complete', exit: 0, task: TASK, started_at: now, finished_at: now, created_at: now,
    contract: JSON.stringify({ role: 'editor', status: 'complete', summary: 'ok', evidence: ['Erste Zeile: die Telemetrie braucht eine Position.'] }),
  }
  recordAgentWorkTelemetry({ ...job, contextSections: { sections: built.sections, gamma: built.gamma } })
  const row = get("SELECT context_atoms, context_gamma, context_gamma_reason FROM agent_work_telemetry WHERE job_id = 'job-gamma'")
  const storedAtoms = JSON.parse(row.context_atoms)
  ok('gamma.telemetry_written',
    storedAtoms.length === 2 && storedAtoms.every((atom) => atom.atom_id && atom.position_x !== undefined && atom.format_flags) &&
    Number(row.context_gamma) === built.gamma.value,
    `gamma=${row.context_gamma}`)

  recordAgentWorkTelemetry({ ...job, id: 'job-no-prompt' })
  const bare = get("SELECT context_atoms, context_gamma, context_gamma_reason FROM agent_work_telemetry WHERE job_id = 'job-no-prompt'")
  ok('gamma.telemetry_honest_null',
    bare.context_atoms === '[]' && bare.context_gamma === null && bare.context_gamma_reason.length > 0,
    bare.context_gamma_reason)

} finally {
  closeDb()
  // Testaufbau: Fehler absichtlich ignoriert
  try { rmSync(TMP, { recursive: true, force: true }) } catch {}
}

process.exitCode = done('context-gamma') ? 0 : 1
