// Waechter fuer „keine zweite Skill-Engine“: Es gibt genau eine Engine
// (factory/skills) und genau eine Bibliothek (factory/skill). Alte Pfade und
// Legacy-Rollen bleiben verboten; neue Domaenen wie Learning oder Delegation
// sind ausdruecklich erlaubt und werden nicht als Skill-Engine gewertet.
import fs from 'node:fs'
import os from 'node:os'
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
const SKILL_DIR_RE = /^(skills?|skill[-_]?engine)$/i
const ALLOWED_NEW_DOMAINS = Object.freeze(['factory/learning', 'factory/delegation'])

export const required = [
  'skills.single.legacy_paths_gone',
  'skills.single.legacy_roles_gone',
  'skills.single.one_definition_each',
  'skills.single.create_engine_only_in_factory_skills',
  'skills.single.library_and_engine_present',
  'skills.single.only_skill_dirs',
  'skills.single.non_skill_domains_allowed',
  'skills.single.skill_engine_files_forbidden',
  'skills.single.skill_engine_file_fixture_detected',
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

// Skill-Orte werden nur anhand des Verzeichnisnamens erkannt. Fachliche
// Nachbardomaenen (learning, delegation) sind damit keine zweite Engine.
function skillEngineDirs(baseRoot) {
  const start = path.join(baseRoot, 'factory')
  if (!fs.existsSync(start)) return []
  const dirs = []
  const visit = (dir, depth) => {
    if (depth > 2) return
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || SKIP_DIRS.has(entry.name)) continue
      const full = path.join(dir, entry.name)
      const rel = path.relative(baseRoot, full).split(path.sep).join('/')
      if (SKILL_DIR_RE.test(entry.name)) dirs.push(rel)
      visit(full, depth + 1)
    }
  }
  visit(start, 0)
  return dirs.sort()
}

const SKILL_ENGINE_FILE_RE = /skill[-_]?engine\.(?:mjs|js|cjs)$/i

// Eine zweite Engine kann auch als einzelne Datei auftauchen; Verzeichnisnamen
// allein reichen als Wachhund nicht. Dateien unter factory/skills sind erlaubt.
function skillEngineFiles(baseRoot) {
  const start = path.join(baseRoot, 'factory')
  if (!fs.existsSync(start)) return []
  const out = []
  const visit = (dir, depth) => {
    if (depth > 3) return
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(entry.name)) continue
      const full = path.join(dir, entry.name)
      const rel = path.relative(baseRoot, full).split(path.sep).join('/')
      if (entry.isDirectory()) visit(full, depth + 1)
      else if (entry.isFile() && SKILL_ENGINE_FILE_RE.test(entry.name) && !rel.startsWith('factory/skills/')) out.push(rel)
    }
  }
  visit(start, 0)
  return out.sort()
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
  eq(skillEngineDirs(ROOT), ['factory/skill', 'factory/skills'])
})

test('skills.single.non_skill_domains_allowed', () => {
  for (const rel of ALLOWED_NEW_DOMAINS) {
    ok(rel.startsWith('factory/'), `${rel} liegt unter factory/`)
    notOk(SKILL_DIR_RE.test(rel.split('/').at(-1)), `${rel} darf keine Skill-Domaene sein`)
  }
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-one-engine-'))
  try {
    fs.mkdirSync(path.join(temp, 'factory/learning'), { recursive: true })
    fs.mkdirSync(path.join(temp, 'factory/delegation'), { recursive: true })
    eq(skillEngineDirs(temp), [])
    fs.mkdirSync(path.join(temp, 'factory/skills'), { recursive: true })
    eq(skillEngineDirs(temp), ['factory/skills'])
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
})

test('skills.single.skill_engine_files_forbidden', () => {
  eq(skillEngineFiles(ROOT), [], 'keine zweite Skill-Engine-Datei unter factory/')
})

test('skills.single.skill_engine_file_fixture_detected', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-one-engine-file-'))
  try {
    fs.mkdirSync(path.join(temp, 'factory/core'), { recursive: true })
    fs.writeFileSync(path.join(temp, 'factory/core/skill-engine.mjs'), 'export const x = 1\n')
    eq(skillEngineFiles(temp), ['factory/core/skill-engine.mjs'])
    fs.mkdirSync(path.join(temp, 'factory/learning'), { recursive: true })
    fs.writeFileSync(path.join(temp, 'factory/learning/engine.mjs'), 'export const y = 1\n')
    fs.mkdirSync(path.join(temp, 'factory/skills'), { recursive: true })
    fs.writeFileSync(path.join(temp, 'factory/skills/engine.mjs'), 'export const z = 1\n')
    eq(skillEngineFiles(temp), ['factory/core/skill-engine.mjs'])
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
})
