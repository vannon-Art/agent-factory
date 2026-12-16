// Unified Skill Architecture: Paket-Importer, dynamischer Resolver und
// Blueprint-Integration ueber den echten Factory-Lade-/Ausfuehrungspfad.
// Fixtures sind echte Paket-Verzeichnisse im Temp-Baum; Scripts laufen im
// Subprozess des Resolvers, Blueprints ueber runSkillBlueprint/resume.
import path from 'node:path'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.skill-packages-test')
const PKGS = path.join(TMP, 'pkgs')

let failed = 0
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

await rm(TMP, { recursive: true, force: true })
await mkdir(PKGS, { recursive: true })
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'factory.db')

const { run, get, all, closeDb } = await import('../lib/db.mjs')
const { importSkillPackage, listPackages, packageById, packageGuidanceForTask } = await import('../lib/skills/importer.mjs')
const { runSkill, SKILL_IDS, skillIdFromRef, registerRuntimeModule } = await import('../lib/skills/runtime/index.mjs')
const { runSkillBlueprint, resumeSkillRun } = await import('../lib/skills/runtime/blueprint.mjs')
const { matchAndInjectSkillsForJob, buildSkillPoolView } = await import('../lib/skills.mjs')

async function writePkg(id, files) {
  const dir = path.join(PKGS, id)
  for (const [rel, content] of Object.entries(files)) {
    const target = path.join(dir, rel)
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, content)
  }
  return dir
}

const gammaExecute = `export function execute(input) { return { ok: true, seen: input.value } }\n`
const betaExecute = `export async function execute(input) {
  if (input.value < 0) return { ok: true, echo: 'bad', doubled: 'bad' }
  return { ok: true, echo: input.value, doubled: input.value * 2 }
}
`
const betaValidate = `export function validate(input) {
  const valid = typeof input.value === 'number'
  return { ok: valid, violations: valid ? [] : [{ skill: 'beta-tools', code: 'not_a_number', message: 'value muss Zahl sein' }] }
}
`
const inputSchema = JSON.stringify({ type: 'object', required: ['value'], properties: { value: { type: 'number' } } })
const outputSchema = JSON.stringify({ type: 'object', required: ['ok', 'echo', 'doubled'], properties: { ok: { type: 'boolean' }, echo: { type: 'number' }, doubled: { type: 'number' } } })
const validateOutSchema = JSON.stringify({ type: 'object', required: ['ok'], properties: { ok: { type: 'boolean' } } })

// 1. Reiner Markdown-Skill mit Frontmatter (Agent-Skills-Standard)
const alphaDir = await writePkg('alpha-guide', {
  'SKILL.md': '---\nname: alpha-guide\ndescription: Anleitung fuer alphaword Aufgaben\nversion: 1.2.0\n---\n# Alpha\nNutze alphaword sorgfaeltig.\n',
  'factory.skill.json': JSON.stringify({ schemaVersion: 1, id: 'alpha-guide', version: '1.2.0', activation: { triggers: ['alphaword'] } }),
})
const alpha = importSkillPackage(alphaDir, { source: 'test', trust: 'unknown' })
ok('skillpkg.import_frontmatter_guidance', alpha.status === 'active' && alpha.kind === 'guidance' && /^[0-9a-f]{64}$/.test(alpha.hash), JSON.stringify(alpha.reasons || []))

// 2. Einzelne Factory-Markdown-Datei ohne Frontmatter
const soloPath = path.join(TMP, 'solo-skill.md')
await writeFile(soloPath, '# Solo Skill\nArbeite sorgfaeltig.\n')
const solo = importSkillPackage(soloPath)
ok('skillpkg.import_factory_md_file', solo.status === 'active' && solo.id === 'solo-skill' && solo.kind === 'guidance', solo.id)

// 3. Mehrere Guidance-Module (SKILL.md + Reference)
const refDir = await writePkg('ref-guide', {
  'SKILL.md': '# Ref Guide\nKernanleitung.\n',
  'references/deep-dive.md': '# Tiefe\nFachwissen.\n',
})
const refPkg = importSkillPackage(refDir)
const refModules = (packageById('ref-guide')?.manifest.modules || []).map((m) => m.id)
ok('skillpkg.multi_guidance_modules', refPkg.status === 'active' && refModules.includes('guidance') && refModules.includes('ref:deep-dive'), refModules.join(','))

// 4. YAML-Manifest mit zwei Entrypoints (execute + validate) und Schemas
const betaDir = await writePkg('beta-tools', {
  'SKILL.md': '# Beta Tools\nVerdoppelt Zahlen.\n',
  'factory.skill.yaml': [
    'schemaVersion: 1',
    'id: beta-tools',
    'version: 2.0.0',
    'entrypoints:',
    '  execute:',
    '    file: scripts/execute.mjs',
    '    input: schemas/input.schema.json',
    '    output: schemas/output.schema.json',
    '  validate:',
    '    file: scripts/validate.mjs',
    '    output: schemas/validate.schema.json',
    '',
  ].join('\n'),
  'scripts/execute.mjs': betaExecute,
  'scripts/validate.mjs': betaValidate,
  'schemas/input.schema.json': inputSchema,
  'schemas/output.schema.json': outputSchema,
  'schemas/validate.schema.json': validateOutSchema,
})
const beta = importSkillPackage(betaDir, { trust: 'unknown' })
ok('skillpkg.yaml_entrypoints_imported', beta.status === 'active' && beta.kind === 'composite', `${beta.kind} ${JSON.stringify(beta.reasons || [])}`)

const execOut = await runSkill('beta-tools:execute', { value: 21 })
ok('skillpkg.dynamic_execute_runs', execOut?.ok === true && execOut?.doubled === 42 && execOut?.id === 'beta-tools:execute', JSON.stringify(execOut).slice(0, 160))

const valOut = await runSkill('beta-tools:validate', { value: 'x' })
ok('skillpkg.validator_passthrough', valOut?.ok === false && Array.isArray(valOut?.violations) && valOut.violations[0]?.code === 'not_a_number', JSON.stringify(valOut).slice(0, 160))

// 5. Output-Schema erzwingt die Form (falsches Ergebnis wird Verstoss)
const badOut = await runSkill('beta-tools:execute', { value: -1 })
const badCodes = (badOut?.violations || []).map((v) => v.code)
ok('skillpkg.output_schema_enforced', badOut?.ok === false && badCodes.some((c) => c.startsWith('schema_')), badCodes.join(','))

// Input-Schema greift vor der Ausfuehrung
const badIn = await runSkill('beta-tools:execute', { value: 'keine-zahl' })
ok('skillpkg.input_schema_enforced', badIn?.ok === false && (badIn?.violations || []).some((v) => v.code === 'schema_type'), JSON.stringify(badIn?.violations || []).slice(0, 160))

// 6. Composite: Blueprint mit Abhaengigkeit zwischen zwei Paketen
const gammaDir = await writePkg('gamma-dep', {
  'SKILL.md': '# Gamma\nSieht Werte.\n',
  'factory.skill.json': JSON.stringify({
    schemaVersion: 1, id: 'gamma-dep', version: '1.0.0', dependsOn: ['beta-tools'],
    entrypoints: { execute: { file: 'scripts/execute.mjs' } },
  }),
  'scripts/execute.mjs': gammaExecute,
})
const gamma = importSkillPackage(gammaDir)
ok('skillpkg.composite_import', gamma.status === 'active' && gamma.kind === 'composite', JSON.stringify(gamma.reasons || []))

const compRun = await runSkillBlueprint({
  id: 'comp-test', version: 1,
  steps: [
    { id: 'a', skill: 'beta-tools:execute', input: { value: 2 } },
    { id: 'b', skill: 'gamma-dep:execute', needs: ['a'], input: { value: 5 } },
  ],
}, {}, {})
const compSteps = compRun?.runId ? all('SELECT * FROM skill_run_steps WHERE run_id = ? ORDER BY step_id ASC', compRun.runId) : []
ok('skillpkg.composite_blueprint_runs',
  compRun?.status === 'complete' && compSteps.length === 2 && compSteps.every((s) => s.status === 'ok'),
  `run=${compRun?.runId} status=${compRun?.status} steps=${compSteps.map((s) => s.status).join(',')}`)

// Abhaengigkeit fehlt -> benannter Verstoss statt stillem Lauf
const orphanDir = await writePkg('orphan-dep', {
  'SKILL.md': '# Orphan\n',
  'factory.skill.json': JSON.stringify({
    schemaVersion: 1, id: 'orphan-dep', dependsOn: ['missing-pkg'],
    entrypoints: { execute: { file: 'scripts/execute.mjs' } },
  }),
  'scripts/execute.mjs': gammaExecute,
})
importSkillPackage(orphanDir)
const orphanOut = await runSkill('orphan-dep:execute', { value: 1 })
ok('skillpkg.missing_dependency_blocked', orphanOut?.ok === false && (orphanOut?.violations || []).some((v) => v.code === 'dependency_blocked'), JSON.stringify(orphanOut?.violations || []).slice(0, 160))

// 7. Inkompatible Version wird blockiert registriert, nie ausgefuehrt
const epsDir = await writePkg('epsilon-x', {
  'SKILL.md': '# Epsilon\n',
  'factory.skill.json': JSON.stringify({
    schemaVersion: 99, id: 'epsilon-x',
    entrypoints: { execute: { file: 'scripts/execute.mjs' } },
  }),
  'scripts/execute.mjs': gammaExecute,
})
const eps = importSkillPackage(epsDir)
const epsOut = await runSkill('epsilon-x:execute', { value: 1 })
ok('skillpkg.incompatible_blocked', eps.status === 'blocked' && epsOut?.ok === false && (epsOut?.violations || []).some((v) => v.code === 'package_blocked'), `${eps.status}/${JSON.stringify(eps.reasons || [])}`)

// 8. Kaputtes Script: benannter Verstoss, kein Crash; unbekannte Refs bleiben unbekannt
const zetaDir = await writePkg('zeta-broken', {
  'SKILL.md': '# Zeta\n',
  'factory.skill.json': JSON.stringify({
    schemaVersion: 1, id: 'zeta-broken',
    entrypoints: { execute: { file: 'scripts/execute.mjs' } },
  }),
  'scripts/execute.mjs': 'export function execute( {\n',
})
importSkillPackage(zetaDir)
let brokenOut = null
try { brokenOut = await runSkill('zeta-broken:execute', {}) } catch { brokenOut = null }
ok('skillpkg.broken_script_named_violation', brokenOut?.ok === false && (brokenOut?.violations || []).some((v) => v.code === 'script_error'), JSON.stringify(brokenOut?.violations || []).slice(0, 160))

const unknownOut = await runSkill('nope:nope', {})
ok('skillpkg.unknown_ref_still_unknown', unknownOut?.ok === false && (unknownOut?.violations || []).some((v) => v.code === 'unknown_skill'), '')

// 9. Alte Referenzen unveraendert: 19 Builtins, Pfadformen gleich
const builtinRun = runSkill('paths-only', {})
ok('skillpkg.builtin_refs_intact',
  SKILL_IDS.length === 19 &&
  skillIdFromRef('paths-only') === 'paths-only' &&
  skillIdFromRef('factory/skill/paths-only.md') === 'paths-only' &&
  builtinRun && typeof builtinRun === 'object' && !('then' in builtinRun),
  `ids=${SKILL_IDS.length}`)

// 10. Dynamische Registrierung ohne Aenderung der statischen Liste
registerRuntimeModule('dyn-probe', (input) => ({ ok: true, echoed: input }))
const dynOut = await runSkill('dyn-probe', { x: 7 })
ok('skillpkg.dynamic_registration_no_registry_edit', dynOut?.ok === true && dynOut?.echoed?.x === 7 && SKILL_IDS.length === 19, JSON.stringify(dynOut).slice(0, 120))

// 11. Unterbrochener Run wird ueber den echten Blueprint-Pfad fortgesetzt
const resumeDir = await writePkg('resume-pkg', {
  'SKILL.md': '# Resume\n',
  'factory.skill.json': JSON.stringify({
    schemaVersion: 1, id: 'resume-pkg',
    entrypoints: { execute: { file: 'scripts/execute.mjs' } },
  }),
  'scripts/execute.mjs': `import { readFileSync, writeFileSync, existsSync } from 'node:fs'
export function execute() {
  const file = 'counter.txt'
  const count = existsSync(file) ? Number(readFileSync(file, 'utf8')) || 0 : 0
  writeFileSync(file, String(count + 1))
  if (count === 0) throw new Error('erster versuch scheitert')
  return { ok: true, attempts: count + 1 }
}
`,
})
importSkillPackage(resumeDir)
const firstRun = await runSkillBlueprint({
  id: 'resume-test', version: 1,
  steps: [{ id: 'only', skill: 'resume-pkg:execute' }],
}, {}, {})
const firstSteps = firstRun?.runId ? all('SELECT * FROM skill_run_steps WHERE run_id = ?', firstRun.runId) : []
const resumed = firstRun?.runId ? await resumeSkillRun(firstRun.runId) : null
const finalSteps = firstRun?.runId ? all('SELECT * FROM skill_run_steps WHERE run_id = ?', firstRun.runId) : []
ok('skillpkg.resume_after_failure',
  firstSteps[0]?.status === 'failed' && resumed?.resumed === true && finalSteps[0]?.status === 'ok',
  `first=${firstSteps[0]?.status} final=${finalSteps[0]?.status}`)
if (existsSync(path.join(resumeDir, 'counter.txt'))) {
  const counter = readFileSync(path.join(resumeDir, 'counter.txt'), 'utf8')
  ok('skillpkg.resume_evidence_counter', counter === '2', `counter=${counter}`)
} else {
  ok('skillpkg.resume_evidence_counter', false, 'counter.txt fehlt')
}

// 12. Agent-Aktivierung: Trigger im Aufgabentext zieht die Paket-Guidance an
run(`INSERT INTO agents (id, role, owner, state, jobs, tokens, created_at) VALUES (?, 'editor', 'tester', 'idle', 0, 0, ?)`, 'ag-pkg-1', new Date().toISOString())
const injection = matchAndInjectSkillsForJob(
  { id: 'job-pkg-1', role: 'editor', task: 'Bitte alphaword Aufgabe bearbeiten', context: '' },
  'ag-pkg-1',
)
ok('skillpkg.agent_auto_activates_package',
  (injection.packages || []).some((p) => p.id === 'alpha-guide') && injection.injectedText.includes('## Skill-Paket alpha-guide'),
  JSON.stringify(injection.packages || []))
const guidanceProbe = packageGuidanceForTask('irgendwas ohne trigger')
ok('skillpkg.guidance_only_on_trigger', guidanceProbe.length === 0, `treffer=${guidanceProbe.length}`)

// 13. Pool-Sicht: Katalog getrennt von Progressions-Skills sichtbar
const pool = buildSkillPoolView('ag-pkg-1', 'editor')
ok('skillpkg.pool_view_lists_packages',
  Array.isArray(pool.packages) && pool.packages.some((p) => p.id === 'beta-tools') && Array.isArray(pool.skills),
  `packages=${(pool.packages || []).map((p) => p.id).join(',')}`)

// 14. Katalog: aktive Pakete, blockierte sichtbar getrennt
const activeIds = listPackages({ status: 'active' }).map((p) => p.id)
const blockedIds = listPackages({ status: 'blocked' }).map((p) => p.id)
ok('skillpkg.library_catalog_separation',
  activeIds.includes('alpha-guide') && activeIds.includes('beta-tools') && blockedIds.includes('epsilon-x') && !activeIds.includes('epsilon-x'),
  `active=${activeIds.join(',')} blocked=${blockedIds.join(',')}`)

console.log(failed ? `\nskill-packages: ${failed} FAIL` : '\nskill-packages: alle Pruefungen gruen')
try { closeDb() }
// Der Testausgang steht bereits fest; ein DB-Schlussfehler aendert ihn nicht.
catch {}
process.exit(failed ? 1 : 0)
