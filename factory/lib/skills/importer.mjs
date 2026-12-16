// Skill-Paket-Importer: ueberfuehrt externe und Factory-Skill-Quellen in
// die versionierte Library (`skill_packages`) — OHNE Progression anzufassen
// (§6: Library != Agentenfaehigkeit). Unbekannte oder inkompatible
// Definitionen werden sichtbar blockiert registriert oder gar nicht erst
// als Paket angenommen; nichts wird still als funktionsfaehig verbucht.
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { all, get, run } from '../db.mjs'
import { nowIso } from '../store.mjs'
import {
  SKILL_SLUG_RE, classifyPackage, hashPackageFiles, parseFrontmatter,
  parseSkillManifestFile, scanPackageDir,
} from './package-model.mjs'

export const SUPPORTED_FACTORY_SCHEMA = 1
const GUIDANCE_EXCERPT_CHARS = 4000

function slugify(value) {
  return String(value || '').trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
}

function readJsonSafe(text) {
  try {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function buildModules(manifest, files, entrypointNames) {
  const modules = []
  const byRel = new Map(files.map((f) => [f.rel, f]))
  if (byRel.has('SKILL.md')) {
    modules.push({ id: 'guidance', kind: 'guidance', file: 'SKILL.md' })
  }
  for (const file of files) {
    if (file.kind === 'reference' && /\.md$/i.test(file.rel)) {
      const slug = slugify(path.basename(file.rel, path.extname(file.rel))) || 'reference'
      modules.push({ id: `ref:${slug}`, kind: 'reference', file: file.rel })
    }
  }
  const declared = manifest.entrypoints && typeof manifest.entrypoints === 'object' ? manifest.entrypoints : {}
  for (const name of entrypointNames) {
    const def = declared[name] || {}
    modules.push({
      id: name,
      kind: /valid/i.test(name) ? 'validator' : 'action',
      file: String(def.file || ''),
      inputSchema: def.input ? String(def.input) : null,
      outputSchema: def.output ? String(def.output) : null,
      timeoutMs: Number.isFinite(Number(def.timeoutMs)) ? Number(def.timeoutMs) : null,
      dependsOn: Array.isArray(def.dependsOn) ? def.dependsOn.map(String) : [],
    })
  }
  const declaredFiles = new Set(
    Object.values(declared).map((def) => (def && typeof def === 'object' ? String(def.file || '') : '')),
  )
  const undeclaredScripts = files
    .filter((f) => f.kind === 'script' && !declaredFiles.has(f.rel))
    .map((f) => f.rel)
  return { modules, undeclaredScripts }
}

// Importiert ein Paket-Verzeichnis (Agent-Skills-Standard) oder eine
// einzelne Markdown-Datei (Factory-^skill-Format). Rueckgabe ist immer
// ein Befund-Objekt; nur voll verstaendliche Pakete werden `active`.
export function importSkillPackage(sourcePath, options = {}) {
  const source = String(options.source || 'import')
  const trust = String(options.trust || 'unknown')
  const at = nowIso()
  const reasons = []
  let root = path.resolve(String(sourcePath || ''))
  let files = []
  let skillMdText = ''
  let frontmatter = {}
  let manifest = {}

  let singleFile = false
  try {
    singleFile = existsSync(root) && statSync(root).isFile()
  } catch {
    singleFile = false
  }

  if (singleFile) {
    const text = readFileSync(root, 'utf8')
    const parsed = parseFrontmatter(text)
    frontmatter = parsed.data
    skillMdText = text
    const base = path.basename(root, path.extname(root))
    const id = slugify(frontmatter.name || base)
    files = [{ rel: 'SKILL.md', kind: 'skill-md', size: Buffer.byteLength(text) }]
    manifest = { schemaVersion: SUPPORTED_FACTORY_SCHEMA, id, version: String(frontmatter.version || '1.0.0') }
    return registerPackage({
      id, name: String(frontmatter.name || base), version: manifest.version,
      manifest, files, skillMdText, rootDir: path.dirname(root),
      source: 'factory-md', trust, reasons, at,
    })
  }

  const scanned = scanPackageDir(root)
  files = scanned.files
  const byRel = new Map(files.map((f) => [f.rel, f]))
  if (!byRel.has('SKILL.md') && !files.some((f) => f.kind === 'manifest')) {
    return { status: 'rejected', reasons: ['skill_package_no_manifest'] }
  }
  if (byRel.has('SKILL.md')) {
    skillMdText = readFileSync(path.join(root, 'SKILL.md'), 'utf8')
    frontmatter = parseFrontmatter(skillMdText).data
  }
  const manifestFile = files.find((f) => f.kind === 'manifest')
  if (manifestFile) {
    try {
      manifest = parseSkillManifestFile(path.join(root, manifestFile.rel))
    } catch (error) {
      return registerBlocked({
        id: slugify(manifest.id || frontmatter.name) || 'unknown-package',
        name: String(manifest.name || frontmatter.name || path.basename(root)),
        reasons: [`manifest_parse_failed: ${error.message}`],
        manifest: {}, files, rootDir: root, source, trust, at,
      })
    }
  }
  const id = slugify(manifest.id || frontmatter.name || path.basename(root))
  if (!SKILL_SLUG_RE.test(id)) {
    return { status: 'rejected', reasons: [`invalid_package_id: ${id || '(leer)'}`] }
  }
  return registerPackage({
    id, name: String(manifest.name || frontmatter.name || id),
    version: String(manifest.version || frontmatter.version || '1.0.0'),
    manifest, files, skillMdText, rootDir: root, source, trust, reasons, at,
  })
}

function registerBlocked({ id, name, reasons, manifest, files, rootDir, source, trust }) {
  const at = nowIso()
  const stored = {
    ...(manifest || {}),
    modules: [],
    undeclaredScripts: files.filter((f) => f.kind === 'script').map((f) => f.rel),
    blockedReasons: reasons,
  }
  run(
    `INSERT INTO skill_packages (id, name, version, kind, source, origin_path, content_hash, trust, status, manifest_json, created_at, updated_at)
     VALUES (?, ?, ?, 'guidance', ?, ?, ?, ?, 'blocked', ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, source = excluded.source,
       origin_path = excluded.origin_path, content_hash = excluded.content_hash,
       trust = excluded.trust, status = 'blocked', manifest_json = excluded.manifest_json,
       updated_at = excluded.updated_at`,
    id, name, String(manifest?.version || '0.0.0'), source, rootDir,
    hashPackageFiles(rootDir, files), trust, JSON.stringify(stored), at, at,
  )
  return { status: 'blocked', id, reasons }
}

function registerPackage({ id, name, version, manifest, files, skillMdText, rootDir, source, trust, reasons, at }) {
  const schemaVersion = Number(manifest.schemaVersion ?? SUPPORTED_FACTORY_SCHEMA)
  const factoryMajor = Number(manifest.requires?.factoryMajor ?? 1)
  const { primary, kinds, entrypoints, deps } = classifyPackage(manifest, files)
  const { modules, undeclaredScripts } = buildModules(manifest, files, entrypoints)
  const byRel = new Map(files.map((f) => [f.rel, f]))
  for (const mod of modules) {
    if (mod.kind === 'action' || mod.kind === 'validator') {
      if (!mod.file || !byRel.has(mod.file)) reasons.push(`entrypoint_file_missing: ${mod.id}`)
      if (mod.inputSchema && !byRel.has(mod.inputSchema)) reasons.push(`input_schema_missing: ${mod.id}`)
      if (mod.outputSchema && !byRel.has(mod.outputSchema)) reasons.push(`output_schema_missing: ${mod.id}`)
    }
  }
  if (schemaVersion !== SUPPORTED_FACTORY_SCHEMA) reasons.push(`schema_version_unsupported: ${schemaVersion}`)
  if (factoryMajor > 1) reasons.push(`factory_major_unsupported: ${factoryMajor}`)
  if (!skillMdText && !entrypoints.length) reasons.push('no_guidance_no_entrypoint')

  const status = reasons.length ? 'blocked' : 'active'
  const stored = {
    schemaVersion,
    id,
    version,
    kind: primary,
    kinds,
    entrypoints: Object.fromEntries(entrypoints.map((name) => [name, manifest.entrypoints[name]])),
    dependsOn: deps,
    activation: manifest.activation && typeof manifest.activation === 'object' ? manifest.activation : {},
    requires: manifest.requires && typeof manifest.requires === 'object' ? manifest.requires : {},
    modules,
    undeclaredScripts,
    blockedReasons: reasons,
    guidanceExcerpt: String(skillMdText || '').slice(0, GUIDANCE_EXCERPT_CHARS),
    files: files.map((f) => f.rel),
  }
  const hash = hashPackageFiles(rootDir, files)
  run(
    `INSERT INTO skill_packages (id, name, version, kind, source, origin_path, content_hash, trust, status, manifest_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, version = excluded.version,
       kind = excluded.kind, source = excluded.source, origin_path = excluded.origin_path,
       content_hash = excluded.content_hash, trust = excluded.trust, status = excluded.status,
       manifest_json = excluded.manifest_json, updated_at = excluded.updated_at`,
    id, name, version, primary, source, rootDir, hash, trust, status,
    JSON.stringify(stored), at, at,
  )
  return { status, id, version, kind: primary, modules, hash, reasons }
}

export function listPackages({ status = null } = {}) {
  const rows = status
    ? all('SELECT * FROM skill_packages WHERE status = ? ORDER BY id ASC', status)
    : all('SELECT * FROM skill_packages ORDER BY id ASC')
  return rows.map(hydratePackage)
}

export function packageById(id) {
  if (!id) return null
  let row = null
  try {
    row = get('SELECT * FROM skill_packages WHERE id = ?', id)
  } catch {
    return null
  }
  return row ? hydratePackage(row) : null
}

function hydratePackage(row) {
  return {
    id: row.id, name: row.name, version: row.version, kind: row.kind,
    source: row.source, originPath: row.origin_path, hash: row.content_hash,
    trust: row.trust, status: row.status,
    manifest: readJsonSafe(row.manifest_json),
    createdAt: row.created_at, updatedAt: row.updated_at,
  }
}

// Lazy Guidance: nur Pakete, deren Trigger im Aufgabentext vorkommen,
// bekommen ihren Guidance-Auszug in den Prompt. Treffer ohne Trigger-
// Deklaration bleiben draussen (DB-Katalog allein flutet nichts).
export function packageGuidanceForTask(taskText, { limit = 3 } = {}) {
  const haystack = String(taskText || '').toLowerCase()
  if (!haystack.trim()) return []
  const out = []
  for (const pkg of listPackages({ status: 'active' })) {
    const triggers = Array.isArray(pkg.manifest.activation?.triggers)
      ? pkg.manifest.activation.triggers.map((t) => String(t).toLowerCase())
      : []
    if (!triggers.some((trigger) => trigger && haystack.includes(trigger))) continue
    const guidance = String(pkg.manifest.guidanceExcerpt || '')
    if (!guidance && !(pkg.manifest.modules || []).length) continue
    out.push({
      id: pkg.id, name: pkg.name, version: pkg.version, kind: pkg.kind,
      guidance: guidance.slice(0, GUIDANCE_EXCERPT_CHARS),
      modules: (pkg.manifest.modules || []).map((m) => m.id),
    })
    if (out.length >= limit) break
  }
  return out
}
