// Pflichtfaelle fuer den einen Loader/Resolver: echte Bibliothek lesen,
// Rollen-Referenzen als Trigger, programmatische Builtins, benannte Fehler.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, throws, includes } from '../helpers/harness.mjs'
import {
  loadLibrary, resolveSkill, parseSkillMarkdown, parseRoleRefs,
} from '../../factory/skills/loader.mjs'
import { BUILTIN_SKILLS } from '../../factory/skills/builtins.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const LIBRARY = path.join(ROOT, 'factory/skill')
const ROLES = path.join(ROOT, 'factory/roles')

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

export const required = [
  'skills.loader.real_library_loaded', 'skills.loader.real_roles_attached',
  'skills.loader.daemon_folder_skill', 'skills.loader.resolve_forms',
  'skills.loader.resolve_unknown', 'skills.loader.builtins_present',
  'skills.loader.duplicate_rejected', 'skills.loader.frontmatter_unclosed',
  'skills.loader.title_missing', 'skills.loader.role_ref_unknown',
  'skills.loader.skill_file_missing', 'skills.loader.reload_sees_change',
]

test('skills.loader.real_library_loaded', () => {
  const registry = loadLibrary({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: [] })
  const list = registry.list()
  const markdown = list.filter((skill) => skill.source === 'markdown')
  eq(markdown.length, 22, 'alle 22 Markdown-Skills (ohne README) muessen geladen sein')
  const ids = markdown.map((skill) => skill.id)
  includes(ids, 'output-contract')
  includes(ids, 'unified-diff')
  ok(!ids.includes('readme'), 'README.md ist keine Skill-Definition')
  const output = registry.resolve('skill/output-contract.md')
  includes(output.guidance, 'Output Contract')
  eq(output.source, 'markdown')
})

test('skills.loader.real_roles_attached', () => {
  const registry = loadLibrary({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: [] })
  const output = registry.resolve('output-contract')
  includes(output.triggers.roles, 'orchestrator')
  includes(output.triggers.roles, 'basher')
  ok(output.triggers.roles.length >= 30, 'output-contract wird von vielen Rollen genannt')
  const paths = registry.resolve('paths-only')
  includes(paths.triggers.roles, 'file-picker')
})

test('skills.loader.daemon_folder_skill', () => {
  const registry = loadLibrary({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: [] })
  const daemon = registry.resolve('factory/skill/factory-daemon/SKILL.md')
  eq(daemon.id, 'factory-daemon')
  ok(daemon.guidance.length > 100)
  includes(daemon.guidance.toLowerCase(), 'daemon')
})

test('skills.loader.resolve_forms', () => {
  const registry = loadLibrary({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: [] })
  eq(resolveSkill(registry, 'paths-only.md').id, 'paths-only')
  eq(registry.resolve('factory/skill/paths-only.md').id, 'paths-only')
  eq(registry.resolve('factory-daemon/SKILL.md').id, 'factory-daemon')
})

test('skills.loader.resolve_unknown', () => {
  const registry = loadLibrary({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: [] })
  throws(() => registry.resolve('gibt-es-nicht'), /unbekannt/i)
  throws(() => resolveSkill(registry, 'skill/../geheim.md'), /ungueltig/i)
})

test('skills.loader.builtins_present', () => {
  ok(Array.isArray(BUILTIN_SKILLS) && BUILTIN_SKILLS.length >= 3, 'mindestens drei programmatische Builtins')
  const registry = loadLibrary({ libraryDir: LIBRARY, rolesDir: ROLES, builtins: BUILTIN_SKILLS })
  const guard = registry.resolve('output-guard')
  eq(guard.source, 'builtin')
  ok(guard.validators.length >= 2)
  const total = registry.list().length
  eq(total, 22 + BUILTIN_SKILLS.length)
})

test('skills.loader.duplicate_rejected', () => {
  const dir = tempDir('skills-dup-')
  const emptyRoles = tempDir('skills-dup-roles-')
  try {
    fs.writeFileSync(path.join(dir, 'a.md'), '# Skill: A\n\nText A\n')
    fs.mkdirSync(path.join(dir, 'a'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'a', 'SKILL.md'), '# Skill: A nochmal\n\nText B\n')
    throws(() => loadLibrary({ libraryDir: dir, rolesDir: emptyRoles, builtins: [] }), /doppelt|duplikat/i)
    throws(() => loadLibrary({
      libraryDir: LIBRARY, rolesDir: ROLES,
      builtins: [{ id: 'paths-only', name: 'Doppelt', source: 'builtin' }],
    }), /doppelt|duplikat/i)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
    fs.rmSync(emptyRoles, { recursive: true, force: true })
  }
})

test('skills.loader.frontmatter_unclosed', () => {
  throws(() => parseSkillMarkdown('---\nname: kaputt\nkein ende', { id: 'kaputt' }), /frontmatter/i)
})

test('skills.loader.title_missing', () => {
  throws(() => parseSkillMarkdown('Nur Fliesstext ohne Titel.\n', { id: 'ohne-titel' }), /titel|title/i)
})

test('skills.loader.role_ref_unknown', () => {
  const dir = tempDir('skills-roles-')
  try {
    fs.writeFileSync(path.join(dir, 'operator.txt'), 'SKILLS: skill/output-contract.md, skill/fehlt.md\n\nRolle\n')
    const refs = parseRoleRefs(dir)
    includes(Object.keys(refs.refs), 'fehlt')
    throws(() => loadLibrary({ libraryDir: LIBRARY, rolesDir: dir, builtins: [] }), /fehlt|unbekannt/i)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('skills.loader.skill_file_missing', () => {
  throws(() => loadLibrary({ libraryDir: path.join(os.tmpdir(), 'gibt-es-garantiert-nicht'), rolesDir: ROLES, builtins: [] }), /verzeichnis|bibliothek/i)
})

test('skills.loader.reload_sees_change', () => {
  const dir = tempDir('skills-reload-')
  const emptyRoles = tempDir('skills-reload-roles-')
  try {
    fs.writeFileSync(path.join(dir, 'frisch.md'), '# Skill: Frisch\n\nVersion eins\n')
    const registry = loadLibrary({ libraryDir: dir, rolesDir: emptyRoles, builtins: [] })
    includes(registry.resolve('frisch').guidance, 'Version eins')
    fs.writeFileSync(path.join(dir, 'frisch.md'), '# Skill: Frisch\n\nVersion zwei\n')
    const next = loadLibrary({ libraryDir: dir, rolesDir: emptyRoles, builtins: [] })
    includes(next.resolve('frisch').guidance, 'Version zwei')
    eq(registry.resolve('frisch').id, 'frisch')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
    fs.rmSync(emptyRoles, { recursive: true, force: true })
  }
})
