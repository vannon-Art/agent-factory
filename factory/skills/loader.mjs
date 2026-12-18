// EIN Loader und EIN Resolver fuer alle Skill-Quellen: Markdown-Bibliothek
// (`factory/skill/**/*.md`), Rollen-Referenzen (`SKILLS:` in `factory/roles`)
// und programmatische Builtins. Kaputte Dateien und doppelte IDs sind
// benannte Fehler; geraten wird nichts.
import fs from 'node:fs'
import path from 'node:path'
import { SkillError, normalizeSkill, normalizeSkillId } from './model.mjs'

const SKIP_FILES = new Set(['readme.md'])

function sortedEntries(dir) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
}

function walkMarkdown(dir) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new SkillError(`Skill-Bibliothek ist kein Verzeichnis: ${dir}`, 'library_missing')
  }
  const found = []
  const visit = (current) => {
    for (const entry of sortedEntries(current)) {
      if (entry.name.startsWith('.')) continue
      const abs = path.join(current, entry.name)
      if (entry.isDirectory()) visit(abs)
      else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md') && !SKIP_FILES.has(entry.name.toLowerCase())) {
        found.push(abs)
      }
    }
  }
  visit(dir)
  return found
}

/** `---`-Frontmatter (flache Schluessel: Wert) vom Rumpf trennen. */
export function parseFrontmatter(text) {
  const source = String(text ?? '').replace(/^\uFEFF/, '')
  const lines = source.split(/\r?\n/)
  if (lines[0].trim() !== '---') return { meta: {}, body: source }
  let end = -1
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index].trim() === '---') {
      end = index
      break
    }
  }
  if (end < 0) throw new SkillError('frontmatter ist nicht geschlossen', 'frontmatter_unclosed')
  const meta = {}
  for (const line of lines.slice(1, end)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const colon = trimmed.indexOf(':')
    if (colon <= 0) throw new SkillError(`frontmatter-Zeile unlesbar: ${trimmed}`, 'frontmatter_invalid')
    meta[trimmed.slice(0, colon).trim().toLowerCase()] = trimmed.slice(colon + 1).trim()
  }
  const body = lines.slice(end + 1).join('\n').replace(/^\r?\n/, '')
  return { meta, body }
}

function csv(value) {
  return String(value || '').split(',').map((part) => part.trim()).filter(Boolean)
}

/** Markdown-Text -> normalisierter Skill. Titel ist Pflicht, sonst Fehler. */
export function parseSkillMarkdown(text, { id, file = '(text)', roles = [] } = {}) {
  const { meta, body } = parseFrontmatter(text)
  const titleMatch = body.match(/^#\s+(.+?)\s*$/m)
  if (!titleMatch) throw new SkillError(`${file}: Titel fehlt (# Ueberschrift)`, 'skill_title_missing')
  const title = titleMatch[1].replace(/^skill:\s*/i, '').trim()
  const skillId = id ? normalizeSkillId(id) : normalizeSkillId(meta.name || title)
  return normalizeSkill({
    id: skillId,
    name: title || meta.name || skillId,
    description: meta.description || '',
    source: 'markdown',
    guidance: body.trim(),
    triggers: {
      roles,
      keywords: csv(meta.keywords || meta.triggers),
      stages: csv(meta.stages),
    },
    validators: [],
    steps: [],
  })
}

/**
 * Rollen-Referenzen lesen: erste `SKILLS:`-Zeile je Rollendatei.
 * Rueckgabe: `refs` = Skill-ID -> Rollennamen; `unavailable` wenn kein Ordner.
 */
export function parseRoleRefs(rolesDir) {
  const refs = {}
  if (!rolesDir || !fs.existsSync(rolesDir) || !fs.statSync(rolesDir).isDirectory()) {
    return { refs, unavailable: true }
  }
  for (const entry of sortedEntries(rolesDir)) {
    if (!entry.isFile() || !entry.name.endsWith('.txt')) continue
    const role = entry.name.replace(/\.txt$/, '')
    const text = fs.readFileSync(path.join(rolesDir, entry.name), 'utf8')
    const line = text.split(/\r?\n/).find((row) => row.startsWith('SKILLS:'))
    if (!line) continue
    for (const part of line.slice('SKILLS:'.length).split(',')) {
      const ref = part.trim()
      if (!ref) continue
      let skillId
      try {
        skillId = normalizeSkillId(ref)
      } catch (error) {
        throw new SkillError(`Rolle ${role}: ungueltige Skill-Referenz ${ref}`, error.code || 'skill_id_invalid')
      }
      if (!refs[skillId]) refs[skillId] = []
      if (!refs[skillId].includes(role)) refs[skillId].push(role)
    }
  }
  return { refs, unavailable: false }
}

/** Loest eine beliebige Referenzform ueber die Registry in genau einen Skill auf. */
export function resolveSkill(registry, ref) {
  const id = normalizeSkillId(ref)
  const skill = registry.byId.get(id)
  if (!skill) throw new SkillError(`unbekannter Skill: ${ref}`, 'skill_not_found')
  return skill
}

/**
 * Baut die Registry: alle Markdown-Skills + Rollen-Trigger + Builtins.
 * Doppelte IDs und Rollen-Referenzen auf fehlende Skills sind Fehler.
 */
export function loadLibrary({ libraryDir = 'factory/skill', rolesDir = 'factory/roles', builtins = [], learned = [] } = {}) {
  if (!Array.isArray(builtins)) throw new SkillError('builtins muss ein Array sein', 'builtins_invalid')
  const files = walkMarkdown(libraryDir)
  const roleInfo = parseRoleRefs(rolesDir)
  const byId = new Map()
  const origin = new Map()

  for (const abs of files) {
    const rel = path.relative(libraryDir, abs).split(path.sep).join('/')
    const id = normalizeSkillId(rel)
    const skill = parseSkillMarkdown(fs.readFileSync(abs, 'utf8'), {
      id,
      file: rel,
      roles: roleInfo.refs[id] || [],
    })
    if (byId.has(skill.id)) {
      throw new SkillError(`Skill doppelt definiert: ${skill.id} (${origin.get(skill.id)} und ${rel})`, 'skill_duplicate')
    }
    byId.set(skill.id, skill)
    origin.set(skill.id, rel)
  }

  for (const builtin of builtins) {
    const skill = normalizeSkill(builtin)
    if (byId.has(skill.id)) {
      throw new SkillError(`Skill doppelt definiert: ${skill.id} (${origin.get(skill.id)} und builtin)`, 'skill_duplicate')
    }
    byId.set(skill.id, skill)
    origin.set(skill.id, 'builtin')
  }

  if (!Array.isArray(learned)) throw new SkillError('learned muss ein Array sein', 'skill_list_invalid')
  for (const entry of learned) {
    const skill = normalizeSkill(entry)
    if (skill.source !== 'learned') {
      throw new SkillError(`Gelernter Skill ${skill.id}: Quelle muss learned sein`, 'skill_source_invalid')
    }
    if (byId.has(skill.id)) {
      throw new SkillError(`Skill doppelt definiert: ${skill.id} (${origin.get(skill.id)} und learned)`, 'skill_duplicate')
    }
    byId.set(skill.id, skill)
    origin.set(skill.id, 'learned')
  }

  if (!roleInfo.unavailable) {
    for (const [id, roles] of Object.entries(roleInfo.refs)) {
      if (!byId.has(id)) {
        throw new SkillError(`Rolle ${roles.join(', ')} verweist auf unbekannten Skill: ${id}`, 'skill_role_ref_unknown')
      }
    }
  }

  const skills = [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const registry = {
    byId,
    rolesBySkill: roleInfo.refs,
    list: () => skills.slice(),
    resolve: (ref) => resolveSkill(registry, ref),
  }
  return registry
}
