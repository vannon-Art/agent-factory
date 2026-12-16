// Journal, Lock und Rollback. Das Journal ist die Tatsache, der Prozess nur der
// Schreiber: ein SIGKILL zwischen zwei Schreibvorgaengen darf nicht als
// "nicht geschrieben" gelten — und ein abgeschnittenes Journal ist ein Befund,
// kein leerer Ordner.
import {
  closeSync, existsSync, openSync, readFileSync, readdirSync, rmSync, statSync,
  unlinkSync, writeSync,
} from 'node:fs'
import path from 'node:path'
import { fail, sha256, canonicalRoot, resolveInside, within, JOURNAL_DIR, LOCK_STALE_MS } from './paths.mjs'
import { writeFileAtomic } from './text.mjs'

function pidAlive(pid) {
  const n = Number(pid)
  if (!Number.isInteger(n) || n <= 0) return false
  try {
    process.kill(n, 0)
    return true
  } catch (error) {
    return error.code === 'EPERM'
  }
}

export function acquireLock(journalDir, bundleId, now = Date.now()) {
  const file = path.join(journalDir, 'lock')
  const payload = JSON.stringify({ pid: process.pid, bundle: bundleId, at: new Date(now).toISOString() })
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fd = openSync(file, 'wx')
      try {
        writeSync(fd, payload)
      } finally {
        closeSync(fd)
      }
      return { file }
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      let stale = false
      try {
        const held = JSON.parse(readFileSync(file, 'utf8'))
        const age = now - new Date(held.at).getTime()
        stale = !Number.isFinite(age) || age > LOCK_STALE_MS || !pidAlive(held.pid)
      } catch {
        stale = true
      }
      if (!stale) throw fail('patch_locked', 'Patch-Lock aktiv')
      // Aufraeumen: die Datei soll weg sein; fehlt sie schon, ist das Ziel erreicht.
      try { unlinkSync(file) } catch {}
    }
  }
  throw fail('patch_locked', 'Patch-Lock konnte nicht uebernommen werden')
}

export function releaseLock(lock) {
  // Aufraeumen: die Datei soll weg sein; fehlt sie schon, ist das Ziel erreicht.
  try { unlinkSync(lock.file) } catch {}
}

export function rollbackFromRun(base, runDir, journal) {
  const restored = []
  const errors = []
  for (const entry of journal.files) {
    if (!entry.wrote) continue
    try {
      const target = resolveInside(base, entry.path)
      const current = existsSync(target) ? sha256(readFileSync(target)) : null
      // Der Ist-Stand muss einer der beiden Staende sein, die dieser Lauf
      // erzeugt haben kann. Alles andere ist eine fremde Aenderung nach dem
      // Abbruch: melden, nicht ueberschreiben.
      const known = [entry.afterSha256, entry.beforeSha256].filter(Boolean)
      if (current !== null && known.length && !known.includes(current)) {
        throw new Error('Datei wurde nach dem Lauf geaendert (Ist-Hash unbekannt)')
      }
      if (entry.beforeSha256 && current === entry.beforeSha256) {
        // Das Rename ist nie gelandet; die Datei ist bereits im Vorher-Stand.
        restored.push(entry.path)
        continue
      }
      if (entry.backup) {
        const backup = path.join(runDir, ...entry.backup.split('/'))
        if (!existsSync(backup)) throw new Error('backup fehlt')
        const buffer = readFileSync(backup)
        if (entry.beforeSha256 && sha256(buffer) !== entry.beforeSha256) {
          throw new Error('backup-hash weicht ab')
        }
        writeFileAtomic(target, buffer)
        if (entry.beforeSha256 && sha256(readFileSync(target)) !== entry.beforeSha256) {
          throw new Error('wiederhergestellte datei weicht ab')
        }
      } else if (existsSync(target)) {
        // Neu angelegte Datei: Rollback heisst entfernen.
        unlinkSync(target)
      }
      restored.push(entry.path)
    } catch (error) {
      errors.push(`${entry.path}: ${error.message}`)
    }
  }
  return { restored, errors }
}

export function listJournals(root) {
  const dir = path.join(canonicalRoot(root), JOURNAL_DIR)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => {
      try {
        return statSync(path.join(dir, name)).isDirectory()
      } catch {
        return false
      }
    })
    .sort()
    .reverse()
    .map((name) => {
      const file = path.join(dir, name, 'journal.json')
      let state = 'unbekannt'
      let at = null
      let error = null
      try {
        const parsed = JSON.parse(readFileSync(file, 'utf8'))
        state = String(parsed.state || state)
        at = parsed.at || null
      } catch (caught) {
        // Ein halb geschriebenes Journal darf nicht wie ein leerer Ordner
        // aussehen. Der Befund gehoert in die Liste, nicht ins Log.
        state = 'unlesbar'
        error = caught.message
      }
      return { id: name, file, state, at, ...(error ? { error } : {}) }
    })
}

export function rollbackJournal(root, journalFile) {
  const base = canonicalRoot(root)
  const file = path.resolve(journalFile)
  if (!within(base, file)) throw fail('path_blocked', 'Journal liegt ausserhalb des Patch-Roots')
  if (!existsSync(file)) throw fail('patch_invalid', 'Journal fehlt')
  let journal
  try {
    journal = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    throw fail('patch_invalid', `Journal unlesbar: ${error.message}`)
  }
  const runDir = path.dirname(file)
  // Derselbe Lock wie beim Apply. Ein Rollback waehrend eines laufenden Apply
  // wuerde sonst mitten in dessen Schreibfenster restaurieren.
  const parent = path.dirname(runDir)
  const lockDir = within(base, parent) ? parent : path.join(base, JOURNAL_DIR)
  const lock = acquireLock(lockDir, journal.id)
  try {
    const result = rollbackFromRun(base, runDir, journal)
    journal.state = result.errors.length ? 'rollback_failed' : 'rolled_back'
    journal.rolledBack = result.restored
    journal.rollbackErrors = result.errors
    journal.rolledBackAt = new Date().toISOString()
    // Auch der Rollback-Zustand geht atomar raus: sonst hinterlaesst genau der
    // Reparaturpfad ein kaputtes Journal.
    writeFileAtomic(file, JSON.stringify(journal, null, 2))
    if (result.errors.length) {
      throw fail('patch_failed', `Rollback unvollstaendig: ${result.errors.join('; ')}`, result)
    }
    return { id: journal.id, restored: result.restored, journal: file }
  } finally {
    releaseLock(lock)
  }
}

export function removeJournalDir(root) {
  const dir = path.join(path.resolve(root), JOURNAL_DIR)
  rmSync(dir, { recursive: true, force: true })
}
