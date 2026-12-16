// Schluessel liegen in vier Schichten: Prozessumgebung (gewinnt), beschreibbares
// Overlay im Datenverzeichnis, Projekt-.env und zuletzt Deployment-Secrets als
// Einzeldateien. Die UI schreibt nur ins Overlay. Die Secret-Schicht ist die
// dokumentierte Wahrheitskette (factory/README.md): `FACTORY_SECRETS_DIR`
// aendert den Pfad, der Dateiname ist exakt der Variablenname — ohne sie waeren
// als Dateien gemountete Keys unsichtbar, obwohl Doku und UI sie versprechen.
import path from 'node:path'
import { existsSync, readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs'
import { DATA_DIR } from './db.mjs'
import { ROOT, WAREHOUSE } from './store.mjs'
import { keyParts, MAX_PROVIDER_KEYS } from './keys.mjs'

// Die Projekt-.env ist die Schicht unter Overlay und Prozess. Tests zeigen
// per `FACTORY_PROJECT_ENV_FILE` auf eine leere Datei, damit ein echter Key
// aus der Werkbank-.env nicht als zweiter Kandidat in eine Suite faellt, die
// genau eine Schicht misst. Ohne die Variable bleibt der Pfad unveraendert.
export const PROJECT_ENV = process.env.FACTORY_PROJECT_ENV_FILE
  ? path.resolve(ROOT, process.env.FACTORY_PROJECT_ENV_FILE)
  : path.join(WAREHOUSE, '.env')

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

// Deployment-Secrets: eine Datei je Variablenname. Default /run/secrets (Docker
// secrets / systemd credentials), per FACTORY_SECRETS_DIR verschiebbar — die
// Tests zeigen darauf, damit kein Lauf fremde Shell-Werte erbt. Gelesen wird
// bei jedem Zugriff frisch: eine rotierte Secret-Datei darf ohne Neustart
// wirken, ein Cache wuerde den alten Wert weitergeben. Der Wert wird getrimmt
// (Editoren und Mounts legen gern ein Newline an) und nur hier gelesen;
// nach aussen geht er nie.

function secretDir(env = process.env) {
  const dir = String(env.FACTORY_SECRETS_DIR || '').trim()
  return dir || '/run/secrets'
}

// Eine Secret-Datei je Name. Fehlender Ordner oder fehlende Datei ist kein
// Fehler, sondern "kein Wert aus dieser Schicht". Der Name muss ein reiner
// Variablenname sein — Pfad-Traversal durch einen korrupten Aufruf gibt es
// nicht, weil wir nur den exakten Namen als Dateiname lesen.
export function secretEnv(name, env = process.env) {
  const clean = String(name || '').trim()
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(clean)) return {}
  let text
  try { text = readFileSync(path.join(secretDir(env), clean), 'utf8') } catch { return {} }
  const value = text.replace(/\r?\n$/, '').trim()
  return value ? { [clean]: value } : {}
}

function secretValue(name, env = process.env) {
  const map = secretEnv(name, env)
  return Object.prototype.hasOwnProperty.call(map, name) ? map[name] : null
}

// Overlay gewinnt gegen das Projekt, die Prozessumgebung gewinnt gegen beide:
// explizit gesetzte Variablen gewinnen auch als leerer Wert. Die Secret-Schicht
// steht in der Doku-Kette zuletzt und wird deshalb in effectiveEnv nur als
// Fallback ergaenzt — sie setzt nie einen Wert, der in einer hoeheren Schicht
// schon steht; resolveEnv sagt denselben Rang aus.
export function effectiveEnv() {
  const base = { ...projectEnv(), ...dataEnv(), ...process.env }
  // Nur Schluessel ergaenzen, die nirgends stehen. Die Secret-Datei macht den
  // Namen nicht zu einem Schicht-Gewinner: eine gesetzte Variable (auch leer)
  // bleibt die Wahrheit, und die Secret-Schicht fuellt nur Luecken.
  for (const name of KNOWN_SECRET_NAMES) {
    if (base[name] !== undefined) continue
    const value = secretValue(name)
    if (value !== null) base[name] = value
  }
  return base
}

// Namen, fuer die eine Secret-Datei sinnvoll ist: alle, die der Router liest.
// Die Liste ist bewusst klein und fest (ENV_NAMES plus die dokumentierten
// Provider-Key-Namen aus README/Template), weil effectiveEnv auf jedem
// Provider-Aufruf laeuft und keinen Katalog-Import ziehen darf (Import-Kreis:
// provider-catalog liest effectiveEnv). Ein neuer Provider-Key braucht hier
// eine Zeile — sichtbar, statt still aus einem Cache zu fehlen.
export const KNOWN_SECRET_NAMES = [
  ...ENV_NAMES,
  'AGNES_API_KEY', 'AGNES_API_KEY_2', 'ANTHROPIC_API_KEY', 'CEREBRAS_API_KEY',
  'CUSTOM_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GROQ_API_KEY',
  'INPHERIO_API_KEY', 'MISTRAL_API_KEY', 'OLLAMA_API_KEY', 'OPENAI_API_KEY',
  'OPENROUTER_API_KEY', 'TOGETHER_API_KEY', 'ZAI_API_KEY',
  'GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'GITHUB_OAUTH_SCOPES',
  'GITHUB_REDIRECT_URI',
]

export function resolveEnv(name, layers = {}) {
  const proc = layers.process || process.env
  const data = layers.data || dataEnv()
  const project = layers.project || projectEnv()
  const secret = Object.prototype.hasOwnProperty.call(layers, 'secret')
    ? layers.secret
    : secretValue(name, proc)
  const source =
    proc[name] !== undefined ? 'process' :
    Object.prototype.hasOwnProperty.call(data, name) ? 'data' :
    Object.prototype.hasOwnProperty.call(project, name) ? 'project' :
    secret !== null ? 'secret' : null
  const value =
    source === 'process' ? proc[name] :
    source === 'data' ? data[name] :
    source === 'project' ? project[name] :
    source === 'secret' ? secret : ''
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
