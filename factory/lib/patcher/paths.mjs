// Pfad-, Hash- und Sperr-Primitive des Patchers. Reine Funktionen ohne
// Modulzustand: der Patch-Root kommt immer als Argument herein.
import { createHash } from 'node:crypto'
import { existsSync, realpathSync, statSync } from 'node:fs'
import path from 'node:path'

export const JOURNAL_DIR = '.factory-patch'
export const PATCH_DIR = path.join('factory', 'patches')

export const MAX_FILE_BYTES = 4 * 1024 * 1024
export const MAX_FILES = 50
export const MAX_EDITS = 60
export const LOCK_STALE_MS = 5 * 60 * 1000

const BLOCKED_SEGMENTS = new Set(['.git', 'node_modules'])
const BLOCKED_PREFIXES = ['factory/data', 'factory/secrets', 'factory/state', JOURNAL_DIR]
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i
const IS_WIN = process.platform === 'win32'

export const fail = (code, message, detail) => Object.assign(new Error(message), { code, detail })

export const sha256 = (value) => createHash('sha256').update(value).digest('hex')

// Windows vergleicht Pfade case-insensitiv. Eine Sperrliste, die das nicht tut,
// ist auf genau der Zielplattform ein loechriges Sieb.
const fold = (value) => (IS_WIN ? String(value).toLowerCase() : String(value))

export function within(base, abs) {
  // Gleichheit ist innerhalb: ein noch nicht existierendes Ziel wird gegen den
  // tiefsten existierenden Vorfahren geprueft, und das kann der Root selbst sein.
  const rel = path.relative(fold(base), fold(abs))
  return !rel.startsWith('..') && !path.isAbsolute(rel)
}

// Der Root wird einmal real aufgeloest. Ein Symlink als Root ist damit kein
// Freifahrtschein fuer alles, was dahinter liegt.
export function canonicalRoot(root) {
  const abs = path.resolve(String(root || '.'))
  let stat
  try {
    stat = statSync(abs)
  } catch {
    throw fail('patch_invalid', 'Patch-Root nicht erreichbar')
  }
  if (!stat.isDirectory()) throw fail('patch_invalid', 'Patch-Root ist kein Verzeichnis')
  try {
    return realpathSync(abs)
  } catch {
    throw fail('patch_invalid', 'Patch-Root nicht erreichbar')
  }
}

// Pfade in Bundles sind relativ und POSIX-notiert. Alles andere ist ein Fehler,
// keine Normalisierung: ein `..` ist ein Hinweis auf einen kaputten Patch, den
// man nicht stillschweigend geradebiegen sollte.
export function safeRelativePath(value) {
  const raw = String(value ?? '').replace(/\\/g, '/')
  if (!raw || raw !== raw.trim()) throw fail('patch_invalid', `Pfad ungueltig: ${JSON.stringify(value)}`)
  if (raw.startsWith('/') || /^[A-Za-z]:/.test(raw)) {
    throw fail('path_blocked', `Absoluter Pfad nicht erlaubt: ${raw}`)
  }
  const parts = raw.split('/')
  if (parts.some((part) => part === '' || part === '.' || part === '..')) {
    throw fail('path_blocked', `Pfadsegmente nicht erlaubt: ${raw}`)
  }
  for (const part of parts) {
    const lower = part.toLowerCase()
    if (BLOCKED_SEGMENTS.has(lower)) throw fail('path_blocked', `Geschuetztes Pfadsegment: ${raw}`)
    // NTFS-ADS, reservierte Geraetenamen und Segmente mit Punkt/Leerzeichen am
    // Ende sind auf Windows ein anderer Pfad als er aussieht.
    if (part.includes(':')) throw fail('path_blocked', `Doppelpunkt im Pfadsegment: ${raw}`)
    if (WINDOWS_RESERVED.test(part)) throw fail('path_blocked', `Reservierter Geraetename: ${raw}`)
    if (/[. ]$/.test(part)) throw fail('path_blocked', `Segment endet mit Punkt oder Leerzeichen: ${raw}`)
    // Secrets und Historie sind kein Patchziel. Auch `.env.example` nicht: ein
    // Patcher hat keine Meinung zu Schluesseldateien. Case-insensitiv, weil
    // Windows `.ENV` genauso oeffnet.
    if (lower === '.env' || lower.startsWith('.env.')) {
      throw fail('path_blocked', `Env-Datei nicht erlaubt: ${raw}`)
    }
  }
  const rel = parts.join('/')
  const folded = rel.toLowerCase()
  if (BLOCKED_PREFIXES.some((prefix) => folded === prefix || folded.startsWith(`${prefix}/`))) {
    throw fail('path_blocked', `Geschuetzter Pfad: ${raw}`)
  }
  return rel
}

// String-Pruefung allein ist keine Grenze: ein Symlink im Root zeigt sonst
// munter nach draussen. Deshalb wird der tiefste existierende Vorfahre (und das
// Ziel selbst, falls vorhanden) real aufgeloest und erneut geprueft.
export function resolveInside(root, rel) {
  const base = canonicalRoot(root)
  const abs = path.resolve(base, ...rel.split('/'))
  if (!within(base, abs)) throw fail('path_blocked', `Pfad verlaesst den Root: ${rel}`)
  let probe = abs
  while (!existsSync(probe)) {
    const parent = path.dirname(probe)
    if (parent === probe) break
    probe = parent
  }
  let real
  try {
    real = realpathSync(probe)
  } catch {
    throw fail('path_blocked', `Pfad nicht aufloesbar: ${rel}`)
  }
  if (!within(base, real)) throw fail('path_blocked', `Symlink verlaesst den Root: ${rel}`)
  if (existsSync(abs)) {
    let target
    try {
      target = realpathSync(abs)
    } catch {
      throw fail('path_blocked', `Ziel nicht aufloesbar: ${rel}`)
    }
    if (!within(base, target)) throw fail('path_blocked', `Symlink verlaesst den Root: ${rel}`)
    // Auch ein Link, der im Root bleibt, darf nicht auf einen Sperrpfad zeigen.
    safeRelativePath(path.relative(base, target).split(path.sep).join('/'))
  }
  return abs
}

export function configuredPatchRoot(env = process.env) {
  const raw = String(env.FACTORY_PATCH_ROOT || '').trim()
  if (!raw) return { configured: false, root: null, reasonCode: 'keine_konfiguration' }
  const root = path.resolve(raw)
  try {
    if (!statSync(root).isDirectory()) return { configured: true, root, reasonCode: 'nicht_verzeichnis' }
    const real = realpathSync(root)
    if (real === path.parse(real).root) return { configured: true, root, reasonCode: 'dateisystemwurzel' }
    return { configured: true, root: real, reasonCode: '' }
  } catch {
    return { configured: true, root, reasonCode: 'nicht_erreichbar' }
  }
}
