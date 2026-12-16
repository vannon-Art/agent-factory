// Dynamischer Skill-Resolver: loest Paket-Entrypoints aus der Library
// (`<paket>:<entrypoint>`) zur Laufzeit auf, ohne die statische Registry
// in index.mjs zu veraendern. Fremde/importierte Scripts laufen in einem
// eigenen Node-Prozess mit geleerter Umgebung (nur PATH), Timeout und
// JSON-Vertrag auf stdin/stdout — die blosse Existenz eines Scripts
// verleiht dem LLM keine Rechte, und ein Script-Fehler wird ein
// benannter Verstoss statt eines gecrashten Turns.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { listPackages, packageById } from '../importer.mjs'
import { violation } from './_shared.mjs'

const DEFAULT_TIMEOUT_MS = 15000
const MAX_TIMEOUT_MS = 60000

const inMemoryModules = new Map()

export function registerRuntimeModule(id, runner) {
  if (!id || typeof runner !== 'function') return false
  inMemoryModules.set(String(id), runner)
  return true
}

export function hasInMemoryModule(id) {
  return inMemoryModules.has(String(id || ''))
}

// Referenzform: `<paket>:<entrypoint>` oder `<paket>/<entrypoint>`.
// Statische IDs (ohne Trenner) loest ausschliesslich index.mjs auf.
export function parseDynamicRef(ref) {
  const raw = String(ref || '').trim()
  const match = raw.match(/^([a-z0-9][a-z0-9-]*)([:/])([a-z0-9][a-z0-9_-]*)$/)
  if (!match) return null
  return { packageId: match[1], entrypoint: match[3] }
}

export function findDynamicModule(ref) {
  if (ref && inMemoryModules.has(String(ref))) return { id: String(ref), inMemory: true }
  const parsed = parseDynamicRef(ref)
  if (!parsed) return null
  let pkg = null
  try {
    pkg = packageById(parsed.packageId)
  // Ohne offene DB oder mit unbekanntem Paket gibt es kein dynamisches Modul.
  } catch {
    return null
  }
  if (!pkg) return null
  const mod = (pkg.manifest.modules || []).find((m) => m.id === parsed.entrypoint)
  if (!mod || (mod.kind !== 'action' && mod.kind !== 'validator')) return null
  return { id: String(ref), package: pkg, module: mod }
}

export function dynamicSkillIds() {
  const out = [...inMemoryModules.keys()]
  try {
    for (const pkg of listPackages({ status: 'active' })) {
      for (const mod of pkg.manifest.modules || []) {
        if (mod.kind === 'action' || mod.kind === 'validator') out.push(`${pkg.id}:${mod.id}`)
      }
    }
  // Der Katalog ist additiv; die statische Liste bleibt die Basis, wenn er fehlt.
  } catch {}
  return out
}

// Mini-Schema-Validator (Teilmenge): type, required, properties (rekursiv),
// items. Alles darueber (anyOf, $ref, pattern...) wird als nicht
// unterstuetzt benannt blockiert statt still ignoriert.
const SUPPORTED_SCHEMA_KEYS = new Set(['type', 'required', 'properties', 'items', 'description', 'title', 'default'])
export function validateAgainstSchema(value, schema, at = 'value') {
  const violations = []
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return [violation('skill-runtime', 'schema_invalid', `${at}: Schema ist kein Objekt`)]
  }
  for (const key of Object.keys(schema)) {
    if (!SUPPORTED_SCHEMA_KEYS.has(key)) {
      violations.push(violation('skill-runtime', 'schema_unsupported', `${at}: Schlüssel ${key} wird nicht unterstützt`))
    }
  }
  if (violations.length) return violations
  const type = schema.type || 'object'
  const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v)
  if (typeOf(value) !== type) {
    violations.push(violation('skill-runtime', 'schema_type', `${at}: erwartet ${type}, bekam ${typeOf(value)}`))
    return violations
  }
  if (type === 'object') {
    for (const key of Array.isArray(schema.required) ? schema.required : []) {
      if (!(key in value)) violations.push(violation('skill-runtime', 'schema_required', `${at}: Feld ${key} fehlt`))
    }
    const props = schema.properties && typeof schema.properties === 'object' ? schema.properties : {}
    for (const [key, sub] of Object.entries(props)) {
      if (key in value) violations.push(...validateAgainstSchema(value[key], sub, `${at}.${key}`))
    }
  }
  if (type === 'array' && schema.items && typeof schema.items === 'object') {
    value.forEach((item, index) => {
      violations.push(...validateAgainstSchema(item, schema.items, `${at}[${index}]`))
    })
  }
  return violations
}

function loadSchema(pkg, rel) {
  if (!rel) return null
  const abs = path.join(pkg.originPath, rel)
  if (!abs.startsWith(path.resolve(pkg.originPath))) return undefined
  if (!existsSync(abs)) return undefined
  try {
    return JSON.parse(readFileSync(abs, 'utf8'))
  } catch {
    return undefined
  }
}

const RUNNER_SOURCE = `
const chunks = []
process.stdin.on('data', (c) => chunks.push(c))
process.stdin.on('end', async () => {
  let payload = {}
  try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') }
  // Fehlerhafter oder leerer stdin-Input bleibt die leere Eingabe.
  catch {}
  try {
    const mod = await import(payload.entryFile)
    const fn = (payload.entrypoint && (mod.default?.[payload.entrypoint] || mod[payload.entrypoint]))
      || mod[payload.entrypoint] || mod.run || mod.default
    if (typeof fn !== 'function') throw new Error('entrypoint_not_callable')
    const result = await fn(payload.input)
    process.stdout.write(JSON.stringify({ ok: true, output: result === undefined ? null : result }))
  } catch (error) {
    process.stdout.write(JSON.stringify({ ok: false, error: String(error?.message || error) }))
  }
})
`

function runEntrypointProcess({ pkgDir, entryFile, entrypoint, input, timeoutMs }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', RUNNER_SOURCE], {
      cwd: pkgDir,
      env: { PATH: process.env.PATH || '' },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL') }
      // Der Prozess ist moeglicherweise schon beendet; der Timeout zaehlt trotzdem.
      catch {}
    }, timeoutMs)
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ ok: false, error: `spawn_failed: ${error.message}` })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      const lines = stdout.split(/\r?\n/).filter((line) => line.trim().startsWith('{'))
      const last = lines[lines.length - 1]
      if (last) {
        try {
          const parsed = JSON.parse(last)
          resolve({ ok: parsed.ok === true, output: parsed.output, error: parsed.error || null, stderr: stderr.slice(-500) })
          return
        } catch { /* faellt auf Fehlerpfad unten */ }
      }
      resolve({
        ok: false,
        error: code === null ? 'timeout_or_killed' : `exit_${code}: ${(stderr || stdout).slice(-400)}`,
        stderr: stderr.slice(-500),
      })
    })
    child.stdin.write(JSON.stringify({ entryFile, entrypoint, input: input ?? {} }))
    child.stdin.end()
  })
}

function failed(ref, code, message) {
  return { status: 'invalid_output', ok: false, id: ref, violations: [violation(ref, code, message)] }
}

// Fuehrt ein dynamisches Modul aus und normalisiert aufs Runtime-Format
// von index.mjs ({status, ok, violations, ...}). Paket-Abhaengigkeiten
// werden geprueft (fehlt/blockiert -> benannter Verstoss); die eigentliche
// DAG-Reihenfolge bleibt Sache des Blueprints (needs).
export async function runDynamicModule(ref, input = {}) {
  const found = findDynamicModule(ref)
  if (!found) return failed(ref, 'unknown_skill', String(ref || '(leer)'))
  if (found.inMemory) {
    try {
      const output = await inMemoryModules.get(found.id)(input)
      return output && typeof output === 'object'
        ? { ...output, id: found.id }
        : failed(found.id, 'bad_result', 'run() lieferte kein Objekt')
    } catch (error) {
      return failed(found.id, 'module_error', String(error?.message || error))
    }
  }
  const { package: pkg, module: mod } = found
  if (pkg.status !== 'active') return failed(ref, 'package_blocked', `Paket ${pkg.id} ist ${pkg.status}`)
  for (const depId of pkg.manifest.dependsOn || []) {
    const dep = packageById(depId)
    if (!dep || dep.status !== 'active') return failed(ref, 'dependency_blocked', `Abhängigkeit ${depId} fehlt oder ist blockiert`)
  }
  const pkgDir = path.resolve(pkg.originPath)
  const entryAbs = path.resolve(pkgDir, mod.file || '')
  if (!entryAbs.startsWith(pkgDir) || !existsSync(entryAbs)) {
    return failed(ref, 'entrypoint_missing', `${mod.file || '(keine Datei)'} im Paket ${pkg.id} nicht gefunden`)
  }
  if (mod.inputSchema) {
    const schema = loadSchema(pkg, mod.inputSchema)
    if (schema === undefined) return failed(ref, 'schema_missing', `Input-Schema ${mod.inputSchema} fehlt oder ist ungültig`)
    if (schema) {
      const problems = validateAgainstSchema(input ?? {}, schema, 'input')
      if (problems.length) return { status: 'invalid_output', ok: false, id: ref, violations: problems }
    }
  }
  const timeoutMs = Math.min(MAX_TIMEOUT_MS, Math.max(1000, Number(mod.timeoutMs) || DEFAULT_TIMEOUT_MS))
  const ran = await runEntrypointProcess({
    pkgDir, entryFile: entryAbs, entrypoint: mod.id, input, timeoutMs,
  })
  if (!ran.ok) return failed(ref, 'script_error', String(ran.error || 'Skript fehlgeschlagen').slice(0, 400))
  const output = ran.output
  if (!output || typeof output !== 'object' || Array.isArray(output)) {
    return failed(ref, 'bad_result', 'Skript lieferte kein Objekt')
  }
  if (mod.outputSchema) {
    const schema = loadSchema(pkg, mod.outputSchema)
    if (schema === undefined) return failed(ref, 'schema_missing', `Output-Schema ${mod.outputSchema} fehlt oder ist ungültig`)
    if (schema) {
      const problems = validateAgainstSchema(output, schema, 'output')
      if (problems.length) return { status: 'invalid_output', ok: false, id: ref, violations: problems }
    }
  }
  return { ...output, id: ref }
}
