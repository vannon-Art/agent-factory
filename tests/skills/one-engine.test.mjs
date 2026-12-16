// Waechter fuer „genau eine Skill-Engine\": alte parallele Skill-Systeme sind
// radikal geloescht, nicht eingefroren. Jede Kernfunktion hat genau eine
// Definition im Baum, und es gibt nur einen Engine- und einen Bibliotheksort.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, throws, includes } from '../helpers/harness.mjs'
import {
  createSkillEngine,
  levelForXp,
  applySkillProgress,
} from '../../factory/skills/index.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SKIP_DIRS = new Set(['node_modules', '.git', 'data', 'state', 'ui-dist', 'secrets'])

export const required = [
  'skills.single.legacy_paths_gone',
  'skills.single.legacy_roles_gone',
  'skills.single.one_definition_each',
  'skills.single.create_engine_only_in_factory_skills',
  'skills.single.library_and_engine_present',
  'skills.single.only_skill_dirs',
]

const LEGACY_PATHS = [
  'factory/lib/skills',
  'factory/lib/skills.mjs',
  'factory/lib/skill-telemetry.mjs',
  'factory/lib/skill-quality.mjs',
  'factory/lib/habit-patterns.mjs',
  'factory/lib/relation.mjs',
  'factory/lib/relation',
  'factory/skills/runtime',
  '.github/skills',
]

function walk(dir, ext, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, ext, out)
    else if (entry.isFile() && entry.name.endsWith(ext)) out.push(full)
  }
  return out
}

const relToRoot = (file) => path.relative(ROOT, file).split(path.sep).join('/')

function definitions(pattern) {
  const regex = new RegExp(pattern)
  return walk(path.join(ROOT, 'factory'), '.mjs')
    .filter((file) => regex.test(fs.readFileSync(file, 'utf8')))
    .map(relToRoot)
    .sort()
}

test('skills.single.legacy_paths_gone', () => {
  for (const rel of LEGACY_PATHS) {
    notOk(fs.existsSync(path.join(ROOT, rel)), `${rel} darf nicht mehr existieren`)
  }
  const libEntries = fs.existsSync(path.join(ROOT, 'factory/lib'))
    ? fs.readdirSync(path.join(ROOT, 'factory/lib'))
    : []
  eq(libEntries.filter((name) => /^(skills?|habit|relation)/.test(name)), [])
})

test('skills.single.legacy_roles_gone', () => {
  const roles = fs.readdirSync(path.join(ROOT, 'factory/roles')).filter((name) => name.endsWith('.txt')).sort()
  eq(roles.filter((name) => name.startsWith('legacy-')), [])
  ok(roles.length >= 30, `Rollenbibliothek bleibt erhalten (${roles.length})`)
  for (const role of ['orchestrator.txt', 'editor.txt', 'evil-twin.txt', 'crosscheck.txt', 'main.txt']) {
    ok(roles.includes(role), `Rolle ${role} fehlt`)
  }
})

test('skills.single.one_definition_each', () => {
  const expected = {
    createSkillEngine: ['factory/skills/index.mjs'],
    loadLibrary: ['factory/skills/loader.mjs'],
    selectSkills: ['factory/skills/select.mjs'],
    runValidators: ['factory/skills/run.mjs'],
    applySkillProgress: ['factory/skills/progression.mjs'],
    normalizeSkill: ['factory/skills/model.mjs'],
  }
  for (const [name, files] of Object.entries(expected)) {
    const pattern = `export\\s+(?:async\\s+)?(?:function|const|let|var)\\s+${name}\\b`
    eq(definitions(pattern), files, `${name} muss genau einmal definiert sein`)
  }
})

test('skills.single.create_engine_only_in_factory_skills', () => {
  const hits = definitions('export\\s+(?:async\\s+)?(?:function|const|let|var)\\s+createSkillEngine\\b')
  eq(hits, ['factory/skills/index.mjs'])
  const anyMention = walk(path.join(ROOT, 'factory'), '.mjs')
    .filter((file) => /function\s+createSkillEngine|const\s+createSkillEngine/.test(fs.readFileSync(file, 'utf8')))
    .map(relToRoot)
  eq(anyMention, ['factory/skills/index.mjs'])
})

test('skills.single.library_and_engine_present', () => {
  const libraryFile = path.join(ROOT, 'factory/skill/output-contract.md')
  ok(fs.existsSync(libraryFile), 'Skill-Bibliothek factory/skill fehlt')
  ok(fs.readFileSync(libraryFile, 'utf8').trim().length > 0)
  const engine = createSkillEngine()
  ok(engine.list().length >= 20, `Engine listet ${engine.list().length} Skills`)
  const picked = engine.select({ role: 'orchestrator' })
  ok(picked.length >= 1 && picked.length <= 3)
  includes(picked.map((skill) => skill.id), 'output-contract')
  ok(engine.select({ role: 'gibt-es-nicht', text: 'nichts' }).length <= 3)
  throws(() => engine.resolve('gibt-es-nicht'), /unbekannt/i)
  eq(levelForXp(30), 2)
  eq(typeof applySkillProgress, 'function')
  eq(typeof createSkillEngine, 'function')
})

test('skills.single.only_skill_dirs', () => {
  notOk(fs.existsSync(path.join(ROOT, 'factory/lib')), 'factory/lib (Legacy-Skill-Systeme) darf nicht mehr existieren')
  const dirs = []
  const visit = (dir, depth) => {
    if (depth > 2) return
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || SKIP_DIRS.has(entry.name)) continue
      const full = path.join(dir, entry.name)
      if (/^skills?$/i.test(entry.name) || /skill[-_]?engine/i.test(entry.name)) dirs.push(relToRoot(full))
      visit(full, depth + 1)
    }
  }
  visit(path.join(ROOT, 'factory'), 0)
  eq(dirs.sort(), ['factory/skill', 'factory/skills'])
})
