// Pflichtfaelle fuer die eine Engine-Fassade: Loader + Matcher + Runner in
// einem Zug, inklusive Reload einer geaenderten Bibliothek und Builtins.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, throws, includes } from '../helpers/harness.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const LIBRARY = path.join(ROOT, 'factory/skill')
const ROLES = path.join(ROOT, 'factory/roles')

export const required = [
  'skills.engine.select_then_run_green', 'skills.engine.select_then_run_finding',
  'skills.engine.reload_picks_up_new_skill', 'skills.engine.unknown_ref_rejected',
  'skills.engine.real_library_role_picks_output_contract',
]

test('skills.engine.select_then_run_green', () => {
  const engine = createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES })
  const picked = engine.select({ role: 'runner', text: 'Bitte das Ergebnis mit Beleg liefern.', stage: 'final-gate' })
  ok(picked.length >= 1 && picked.length <= 3)
  const ids = picked.map((skill) => skill.id)
  eq(new Set(ids).size, ids.length)
  const result = engine.run(picked, {
    role: 'runner', status: 'complete', summary: 'Geprueft.', evidence: ['tests: 5/5 gruen'],
    board: { state: 'closed', summary: 'ok', openTasks: [], knownIssues: [], checked: [], handoff: '' },
  })
  ok(result.ok, `Befunde: ${JSON.stringify(result.findings)}`)
})

test('skills.engine.select_then_run_finding', () => {
  const engine = createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES })
  const picked = engine.select({ role: 'runner', text: 'contract output pruefen', stage: 'final-gate' })
  const result = engine.run(picked, { status: 'zauber', summary: '', evidence: [] })
  eq(result.ok, false)
  ok(result.findings.length >= 1)
  ok(result.findings.every((finding) => typeof finding.skill === 'string' && finding.code))
})

test('skills.engine.reload_picks_up_new_skill', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-engine-'))
  try {
    fs.writeFileSync(path.join(dir, 'start.md'), '# Skill: Start\n\nNur Start.\n')
    const engine = createSkillEngine({ libraryDir: dir, rolesDir: path.join(dir, 'roles'), builtins: [] })
    eq(engine.list().map((skill) => skill.id), ['start'])
    fs.writeFileSync(path.join(dir, 'neu.md'), '# Skill: Neu\n\nFrisch dazu.\n')
    engine.reload()
    eq(engine.list().map((skill) => skill.id), ['neu', 'start'])
    includes(engine.resolve('neu').guidance, 'Frisch dazu')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('skills.engine.unknown_ref_rejected', () => {
  const engine = createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES })
  throws(() => engine.resolve('gibt-es-nicht'), /unbekannt/i)
})

test('skills.engine.real_library_role_picks_output_contract', () => {
  const engine = createSkillEngine({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: [] })
  const picked = engine.select({ role: 'orchestrator' })
  ok(picked.length >= 1 && picked.length <= 3)
  includes(picked.map((skill) => skill.id), 'output-contract')
  ok(picked[0].match.score >= 3)
})
