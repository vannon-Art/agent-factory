// Schluessel liegen in zwei Schichten: Projekt-.env (read-only im Container) und
// eine beschreibbare Overlay-Datei im Datenverzeichnis. Die UI schreibt nur ins Overlay.
import path from 'node:path'
import { existsSync, readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs'
import { DATA_DIR } from './db.mjs'
import { ROOT, WAREHOUSE } from './store.mjs'
import { keyParts, MAX_PROVIDER_KEYS } from './keys.mjs'

export const PROJECT_ENV = path.join(WAREHOUSE, '.env')

export const ENV_FILE = process.env.FACTORY_ENV_FILE
  ? path.resolve(ROOT, process.env.FACTORY_ENV_FILE)
  : path.join(DATA_DIR, 'env')

// Vom Router gelesene Namen. Alles andere wird nicht angefasst.
// Nur Namen, die der Router wirklich als Schluessel liest. NVIDIA_API_KEY_2 steht
// bewusst nicht hier: der Router liest es nicht, ein Test waere ein False Positive.
//
// Provider-Aliase (`Nvidia`, `Agnes`) stehen NICHT hier und nicht in `keyEnv`:
// die Freebuff-Projektsettings benennen Secrets so, wie der Inhaber sie getippt
// hat, und `providerKeys` in `providers.mjs` liest diesen Alias ausschliesslich
// aus `process.env`. Ohne diesen Zweig ist ein hinterlegter Key unsichtbar und
// jeder Lauf meldet `no_key` — genau die Verwechslung "Key tot" / "Key heisst
// anders", die zuletzt in der Doku stand.
export const ENV_NAMES = [
  'NVIDIA_API_KEY',
  'NVIDIA_API_KEYS',
  'NVIDIA_NIM_API_KEY',
  'FACTORY_API_KEY',
  'AGENT_KEYS',
]

export function parseEnv(text) {
  const map = {}
  for (const line of String(text || '').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const body = trimmed.replace(/^export\s+/, '')
    const eq = body.indexOf('=')
    if (eq < 1) continue
    const key = body.slice(0, eq).trim()
    let value = body.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (key) map[key] = value
  }
  return map
}

function readFileEnv(file) {
  try {
    return parseEnv(readFileSync(file, 'utf8'))
  } catch {
    return {}
  }
}

export const projectEnv = () => readFileEnv(PROJECT_ENV)
export const dataEnv = () => readFileEnv(ENV_FILE)

// Overlay gewinnt gegen das Projekt, die Prozessumgebung gewinnt gegen beide.
// Explizit gesetzte Variablen gewinnen auch als leerer Wert.
export function effectiveEnv() {
  return { ...projectEnv(), ...dataEnv(), ...process.env }
}

export function resolveEnv(name, layers = {}) {
  const proc = layers.process || process.env
  const data = layers.data || dataEnv()
  const project = layers.project || projectEnv()
  const source =
    proc[name] !== undefined ? 'process' :
    Object.prototype.hasOwnProperty.call(data, name) ? 'data' :
    Object.prototype.hasOwnProperty.call(project, name) ? 'project' : null
  const value = source === 'process' ? proc[name] : source === 'data' ? data[name] : source === 'project' ? project[name] : ''
  return { name, value: value ?? '', source, set: Boolean(String(value ?? '').trim()) }
}

export function envSource(name) {
  return resolveEnv(name).source
}

// Die Overlay-Sicht fuer add/remove: nur die Datei, die die UI schreiben darf.
// Ein Prozesswert wird niemals in diese Liste kopiert; sonst wuerde ein
// versehentliches "Key hinzufuegen" fremde Shell-Secrets auf Platte schreiben.
export function dataKeyList(name) {
  return keyParts(dataEnv()[name] ?? '')
}

export function envStatus(names = ENV_NAMES) {
  const data = dataEnv()
  const project = projectEnv()
  return names.map((name) => {
    const resolved = resolveEnv(name, { data, project })
    const shadowed = String((data[name] ?? project[name] ?? '')).trim()
    const blocked = resolved.source === 'process' && !resolved.set && Boolean(shadowed)
    // Die UI zeigt den echten Pool, nicht nur die Gewinner-Schicht: Overlay,
    // Projekt und Prozess werden vereinigt. Ein leerer Prozesswert bleibt die
    // sichtbare Sperre und liefert bewusst null Keys.
    const values = blocked
      ? []
      : [process.env[name], data[name], project[name], resolved.value]
        .map((value) => String(value ?? '').trim())
        .filter(Boolean)
    const count = Math.min(MAX_PROVIDER_KEYS, new Set(keyParts(values.join(','))).size)
    return {
      name,
      source: resolved.source,
      set: !blocked && count > 0,
      count,
      blocked,
    }
  })
}

function atomicWrite(file, text) {
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, text, { encoding: 'utf8', mode: 0o600 })
  try {
    renameSync(tmp, file)
  } catch {
    try {
      unlinkSync(file)
    // Aufraeumen: eine fehlende Temp-Datei ist kein Fehler; das Ziel ist der atomare Rename.
    } catch {}
    renameSync(tmp, file)
  }
}

// Setzt einen Wert im Overlay. Kommentare und fremde Zeilen bleiben stehen.
export function writeEnvValue(name, value) {
  const lines = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8').split(/\r?\n/) : []
  const cleaned = []
  let replaced = false
  for (const line of lines) {
    const body = line.trim().replace(/^export\s+/, '')
    const eq = body.indexOf('=')
    const key = eq > 0 ? body.slice(0, eq).trim() : ''
    if (key === name) {
      if (!replaced) {
        cleaned.push(`${name}=${value}`)
        replaced = true
      }
      continue
    }
    cleaned.push(line)
  }
  if (!replaced) {
    while (cleaned.length && cleaned[cleaned.length - 1] === '') cleaned.pop()
    cleaned.push(`${name}=${value}`)
  }
  // Genau ein abschliessendes Newline.
  while (cleaned.length && cleaned[cleaned.length - 1] === '') cleaned.pop()
  atomicWrite(ENV_FILE, `${cleaned.join('\n')}\n`)
  return { name, written: true }
}

export function removeEnvValue(name) {
  if (!existsSync(ENV_FILE)) return { name, removed: false }
  const lines = readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)
  let removed = false
  const kept = []
  for (const line of lines) {
    const body = line.trim().replace(/^export\s+/, '')
    const eq = body.indexOf('=')
    const key = eq > 0 ? body.slice(0, eq).trim() : ''
    if (key === name) {
      removed = true
      continue
    }
    kept.push(line)
  }
  while (kept.length && kept[kept.length - 1] === '') kept.pop()
  atomicWrite(ENV_FILE, kept.length ? `${kept.join('\n')}\n` : '')
  return { name, removed }
}

export function envFileLabel() {
  const rel = path.relative(ROOT, ENV_FILE)
  return rel.startsWith('..') ? ENV_FILE : rel
}
