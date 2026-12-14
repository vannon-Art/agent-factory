// Bundle-Schema: was ein Patch sein darf, bevor irgendetwas geplant oder
// geschrieben wird. Die Pruefung ist absichtlich streng — ein Bundle ist Daten,
// kein Skript, und ein kaputter Patch soll hier scheitern, nicht im Apply.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fail, safeRelativePath, MAX_EDITS, MAX_FILES } from './paths.mjs'

export function validateBundle(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw fail('patch_invalid', 'Bundle ist kein Objekt')
  }
  const id = String(raw.id || '').trim()
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(id)) {
    throw fail('patch_invalid', `Bundle-ID ungueltig: ${JSON.stringify(raw.id)}`)
  }
  const files = raw.files
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES) {
    throw fail('patch_invalid', `Bundle ${id}: files muss 1..${MAX_FILES} Eintraege haben`)
  }
  const seen = new Set()
  const normalized = files.map((file) => {
    if (!file || typeof file !== 'object' || Array.isArray(file)) {
      throw fail('patch_invalid', `Bundle ${id}: Dateieintrag ist kein Objekt`)
    }
    const rel = safeRelativePath(file.path)
    if (seen.has(rel)) throw fail('patch_invalid', `Bundle ${id}: Datei doppelt (${rel})`)
    seen.add(rel)
    const out = { path: rel }
    if (file.sha256 !== undefined && file.sha256 !== null) {
      const hash = String(file.sha256).toLowerCase()
      if (!/^[0-9a-f]{64}$/.test(hash)) throw fail('patch_invalid', `${rel}: sha256 ungueltig`)
      out.sha256 = hash
    }
    if (file.create !== undefined) {
      if (typeof file.create !== 'string') throw fail('patch_invalid', `${rel}: create muss Text sein`)
      if (file.edits !== undefined) throw fail('patch_invalid', `${rel}: create und edits schliessen sich aus`)
      if (out.sha256) throw fail('patch_invalid', `${rel}: sha256 gilt nur fuer edits, nicht fuer create`)
      out.create = file.create
      return out
    }
    if (!Array.isArray(file.edits) || file.edits.length === 0 || file.edits.length > MAX_EDITS) {
      throw fail('patch_invalid', `${rel}: edits muss 1..${MAX_EDITS} Eintraege haben`)
    }
    out.edits = file.edits.map((edit) => {
      if (!edit || typeof edit !== 'object') throw fail('patch_invalid', `${rel}: Edit ist kein Objekt`)
      if (typeof edit.find !== 'string' || !edit.find) throw fail('patch_invalid', `${rel}: find fehlt`)
      if (typeof edit.replace !== 'string') throw fail('patch_invalid', `${rel}: replace fehlt`)
      const count = edit.count === undefined ? 1 : Number(edit.count)
      if (!Number.isInteger(count) || count < 1 || count > 1000) {
        throw fail('patch_invalid', `${rel}: count ungueltig`)
      }
      return { find: edit.find, replace: edit.replace, count }
    })
    return out
  })
  return {
    id,
    title: String(raw.title || id).slice(0, 200),
    reason: typeof raw.reason === 'string' ? raw.reason : '',
    deviations: Array.isArray(raw.deviations) ? raw.deviations.map(String) : [],
    files: normalized,
  }
}

export function loadBundles(dir) {
  const base = path.resolve(dir)
  if (!existsSync(base) || !statSync(base).isDirectory()) {
    // Kein absoluter Pfad in der Meldung: die API gibt sie an den Browser aus.
    throw fail('patch_invalid', 'Patch-Verzeichnis fehlt')
  }
  return readdirSync(base)
    .filter((name) => /^[a-z0-9][a-z0-9._-]*\.json$/i.test(name))
    .sort()
    .map((name) => {
      const file = path.join(base, name)
      let raw
      try {
        raw = JSON.parse(readFileSync(file, 'utf8'))
      } catch (error) {
        throw fail('patch_invalid', `${name}: JSON ungueltig (${error.message})`)
      }
      return { ...validateBundle(raw), file }
    })
}
