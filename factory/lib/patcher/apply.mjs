// Apply und Verify. Der Ablauf ist der Vertrag: validieren, planen, sperren,
// stagen, mit Vor-Hash-Nachkontrolle schreiben, Nach-Hash pruefen, Journal
// fortschreiben — und bei jedem Fehler aus dem Backup zurueckrollen.
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fail, sha256, canonicalRoot, resolveInside, JOURNAL_DIR } from './paths.mjs'
import { validateBundle } from './bundle.mjs'
import { planBundle } from './plan.mjs'
import {
  lineEnding, normalizeEol, restoreEol, countOccurrences, applyEditsToText, writeFileAtomic,
} from './text.mjs'
import { acquireLock, releaseLock, rollbackFromRun } from './journal.mjs'

export function applyBundle(root, bundleInput, opts = {}) {
  const bundle = validateBundle(bundleInput)
  const base = canonicalRoot(root)
  const plan = planBundle(base, bundle)
  if (plan.status === 'conflict') {
    throw fail(
      'patch_conflict',
      `Patch ${bundle.id} passt nicht: ${plan.blocked.map((entry) => `${entry.path}: ${entry.reason}`).join(', ')}`,
      plan,
    )
  }
  if (plan.status === 'applied') {
    return { ...plan, status: 'already', written: [], journal: null }
  }
  const expected = opts.expectFingerprint ? String(opts.expectFingerprint) : ''
  if (expected && expected !== plan.fingerprint) {
    throw fail('stale_plan', 'Plan-Fingerabdruck passt nicht zum aktuellen Stand', {
      expected,
      current: plan.fingerprint,
    })
  }

  const now = Number(opts.now || Date.now())
  const stamp = new Date(now).toISOString().replace(/[:.]/g, '-')
  const journalDir = path.join(base, JOURNAL_DIR)
  mkdirSync(journalDir, { recursive: true })
  // Lock zuerst: ein abgelehnter Lauf darf kein leeres Journal-Verzeichnis
  // hinterlassen, das wie ein halber Apply aussieht.
  const lock = acquireLock(journalDir, bundle.id, now)
  let runDir = null
  let journalFile = null
  const journal = {
    id: bundle.id,
    at: new Date(now).toISOString(),
    state: 'applying',
    files: [],
  }
  const written = []
  try {
    runDir = path.join(journalDir, `${bundle.id}-${stamp}`)
    mkdirSync(path.join(runDir, 'files'), { recursive: true })
    // Das Journal geht durch denselben atomaren Pfad wie die Nutzdateien.
    // Ein abgeschnittenes journal.json waere ein Rollback, den niemand mehr
    // lesen kann — und damit ein halber Apply ohne Wiederherstellung.
    journalFile = path.join(runDir, 'journal.json')
    const planned = plan.files.filter((file) => file.state === 'apply')
    const staged = planned.map((file, index) => {
      const spec = bundle.files.find((entry) => entry.path === file.path)
      if (!spec) throw fail('patch_invalid', `${file.path}: Spezifikation fehlt`)
      const abs = resolveInside(base, file.path)
      const current = spec.create !== undefined ? null : readFileSync(abs)
      if (current && sha256(current) !== file.beforeSha256) {
        throw fail('patch_conflict', `${file.path}: Datei hat sich zwischen Plan und Apply geaendert`)
      }
      const content = spec.create !== undefined
        ? spec.create
        : applyEditsToText(current.toString('utf8'), spec)
      const backupName = `${String(index).padStart(3, '0')}-${path.basename(file.path)}.bak`
      const backup = current ? path.join(runDir, 'files', backupName) : null
      if (current) copyFileSync(abs, backup)
      return { file, abs, content, backup }
    })

    for (const entry of staged) {
      journal.files.push({
        path: entry.file.path,
        beforeSha256: entry.file.beforeSha256,
        afterSha256: entry.file.afterSha256,
        backup: entry.backup ? path.relative(runDir, entry.backup).split(path.sep).join('/') : null,
        wrote: false,
      })
    }

    writeFileAtomic(journalFile, JSON.stringify(journal, null, 2))

    const write = typeof opts.write === 'function' ? opts.write : writeFileAtomic
    for (const [index, entry] of staged.entries()) {
      // Zwischen Staging und Schreiben liegt Zeit. Genau dort lag die Luecke:
      // eine fremd geaenderte Datei wurde still ueberschrieben. Vor jedem
      // Rename wird der Vor-Hash erneut gelesen und der Symlink-Status erneut
      // geprueft.
      resolveInside(base, entry.file.path)
      if (entry.file.beforeSha256) {
        let actual = null
        try {
          actual = sha256(readFileSync(resolveInside(base, entry.file.path)))
        } catch {
          actual = null
        }
        if (actual !== entry.file.beforeSha256) {
          throw fail('patch_conflict', `${entry.file.path}: Datei wurde waehrend des Apply geaendert`)
        }
      } else if (existsSync(entry.abs)) {
        throw fail('patch_conflict', `${entry.file.path}: Datei ist waehrend des Apply entstanden`)
      }
      // Vor dem Rename im Journal vermerken: ein SIGKILL dazwischen darf
      // nicht als "nicht geschrieben" gelten. Die Wiederherstellung aus dem
      // Backup ist idempotent, auch wenn das Rename nie stattfand.
      journal.files[index].wrote = true
      journal.files[index].writingAt = new Date().toISOString()
      writeFileAtomic(journalFile, JSON.stringify(journal, null, 2))
      write(entry.abs, entry.content)
      journal.files[index].writtenAt = new Date().toISOString()
      writeFileAtomic(journalFile, JSON.stringify(journal, null, 2))
      written.push(entry.file.path)
      if (typeof opts.afterWrite === 'function') {
        opts.afterWrite({ path: entry.file.path, index, root: base })
      }
    }

    for (const entry of staged) {
      const actual = sha256(readFileSync(entry.abs))
      if (actual !== entry.file.afterSha256) {
        throw fail('patch_conflict', `${entry.file.path}: Nach-Hash weicht ab`)
      }
    }

    journal.state = 'applied'
    journal.finishedAt = new Date().toISOString()
    writeFileAtomic(journalFile, JSON.stringify(journal, null, 2))
    // Der zurueckgegebene Plan beschreibt den Zustand NACH dem Apply. Sonst
    // liest ein Client `state: apply` aus einer erfolgreichen Antwort.
    for (const entry of staged) {
      const file = plan.files.find((candidate) => candidate.path === entry.file.path)
      if (file) file.state = 'applied'
    }
    return { ...plan, status: 'applied', written, journal: journalFile }
  } catch (error) {
    const rollback = runDir ? rollbackFromRun(base, runDir, journal) : { restored: [], errors: [] }
    journal.state = rollback.errors.length ? 'rollback_failed' : 'rolled_back'
    journal.error = error.message
    journal.rolledBack = rollback.restored
    journal.rollbackErrors = rollback.errors
    if (journalFile) {
      // Aufraeumen: ein Journal-Schreibfehler darf den bereits ermittelten Rollback-Fehler nicht ersetzen.
      try { writeFileAtomic(journalFile, JSON.stringify(journal, null, 2)) } catch {}
    }
    if (error.code) throw error
    throw fail('patch_failed', `Patch ${bundle.id} fehlgeschlagen: ${error.message}`, {
      rolledBack: rollback.restored,
      errors: rollback.errors,
    })
  } finally {
    releaseLock(lock)
  }
}

export function verifyBundle(root, bundleInput) {
  const bundle = validateBundle(bundleInput)
  const base = canonicalRoot(root)
  const files = bundle.files.map((spec) => {
    const abs = resolveInside(base, spec.path)
    if (!existsSync(abs)) return { path: spec.path, ok: false, reason: 'datei_fehlt' }
    const text = readFileSync(abs, 'utf8')
    if (spec.create !== undefined) {
      const ok = text === spec.create || text === restoreEol(spec.create, lineEnding(text, spec.path))
      return { path: spec.path, ok, reason: ok ? '' : 'inhalt_abweichend' }
    }
    const normalized = normalizeEol(text, lineEnding(text, spec.path))
    const clean = spec.edits.every((edit) =>
      edit.replace ? normalized.includes(edit.replace) : countOccurrences(normalized, edit.find) === 0)
    return { path: spec.path, ok: clean, reason: clean ? '' : 'nicht_angewendet' }
  })
  return { id: bundle.id, ok: files.every((file) => file.ok), files }
}
