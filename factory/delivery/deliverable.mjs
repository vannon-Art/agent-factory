// Die Lieferung: { id, createdAt, status, patch, report, files }.
//
// Sie ist die einzige Form, in der ein Job sein Ergebnis an die UI uebergibt.
// Erzeugt wird sie aus Basis- und Ergebnisbaum. Dabei gilt: Der Patch muss
// sauber auf die Basis anwendbar sein und exakt das Ergebnis reproduzieren;
// ein Bericht, der eine Datei verschweigt, macht die Lieferung ungueltig.

import { createHash } from 'node:crypto'
import { assertSafePath, createUnifiedDiff } from './udiff.mjs'
import { applyUnifiedDiff, parseUnifiedDiff } from './apply.mjs'
import { normalizeReport, validateReport, DELIVERY_STATUSES } from './report.mjs'

function snapshot(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${name} ungueltig: Objekt erwartet`)
  const out = {}
  for (const [file, content] of Object.entries(value)) {
    assertSafePath(file)
    if (content !== null && typeof content !== 'string') {
      throw new Error(`${name} ungueltig: Inhalt von ${file} muss Text oder null sein`)
    }
    out[file] = content
  }
  return out
}

function changedEntries(base, result) {
  const keys = [...new Set([...Object.keys(base), ...Object.keys(result)])]
  const changes = []
  for (const file of keys) {
    const before = Object.prototype.hasOwnProperty.call(base, file) ? base[file] : null
    const after = Object.prototype.hasOwnProperty.call(result, file) ? result[file] : null
    if (before !== after) changes.push({ file, before, after })
  }
  return changes
}

function buildPatch(changes) {
  return changes.map((change) => createUnifiedDiff({
    file: change.file, before: change.before, after: change.after,
  })).join('')
}

function assertReproduces(base, result, patch, files) {
  let applied
  try {
    applied = applyUnifiedDiff(base, patch)
  } catch (error) {
    throw new Error(`Patch nicht anwendbar: ${error.message}`)
  }
  for (const file of files) {
    if ((applied.files[file] ?? null) !== (result[file] ?? null)) {
      throw new Error(`Patch reproduziert das Ergebnis nicht: ${file}`)
    }
  }
}

function deliverableId(patch, report, status, createdAt) {
  return `dlv-${createHash('sha256')
    .update(patch).update('\0').update(JSON.stringify(report)).update('\0')
    .update(String(status)).update('\0').update(createdAt).digest('hex').slice(0, 12)}`
}

export function createDeliverable({ baseline, result, report, status = 'complete', now, id } = {}) {
  const base = snapshot(baseline, 'Basis')
  const res = snapshot(result, 'Ergebnis')
  if (!DELIVERY_STATUSES.includes(status)) throw new Error(`Lieferstatus ungueltig: ${status}`)
  const changes = changedEntries(base, res)
  const files = changes.map((change) => change.file)
  if (status === 'complete' && files.length === 0) {
    throw new Error('Lieferung unvollstaendig: Status complete verlangt einen nicht-leeren Patch')
  }
  const patch = buildPatch(changes)
  const check = validateReport(report, { files, status })
  if (!check.ok) throw new Error(`Bericht ungueltig: ${check.errors.join('; ')}`)
  const normalized = normalizeReport(report)
  if (patch) assertReproduces(base, res, patch, files)
  const createdAt = now ?? new Date().toISOString()
  if (typeof createdAt !== 'string' || Number.isNaN(Date.parse(createdAt))) {
    throw new Error(`Zeitstempel ungueltig: ${createdAt}`)
  }
  return {
    id: id ?? deliverableId(patch, normalized, status, createdAt),
    createdAt,
    status,
    patch,
    report: normalized,
    files,
  }
}

function shapeProblems(deliverable) {
  if (!deliverable || typeof deliverable !== 'object' || Array.isArray(deliverable)) {
    return ['Lieferung ungueltig: Objekt erwartet']
  }
  const errors = []
  if (typeof deliverable.id !== 'string' || !deliverable.id.trim()) errors.push('id fehlt')
  if (typeof deliverable.createdAt !== 'string' || Number.isNaN(Date.parse(deliverable.createdAt))) {
    errors.push('createdAt ungueltig')
  }
  if (!DELIVERY_STATUSES.includes(deliverable.status)) errors.push(`Lieferstatus ungueltig: ${deliverable.status}`)
  if (typeof deliverable.patch !== 'string') errors.push('patch muss Text sein')
  if (!Array.isArray(deliverable.files) || deliverable.files.some((file) => typeof file !== 'string' || !file)) {
    errors.push('files ungueltig: Liste nicht-leerer Pfade erwartet')
  }
  if (!deliverable.report || typeof deliverable.report !== 'object' || Array.isArray(deliverable.report)) {
    errors.push('report fehlt')
  }
  return errors
}

function structureProblems(deliverable, files, patch) {
  const errors = []
  if (patch === '' && deliverable.status === 'complete') errors.push('Status complete mit leerem Patch')
  const reportCheck = validateReport(deliverable.report, { files, status: deliverable.status })
  if (!reportCheck.ok) for (const error of reportCheck.errors) errors.push(`Bericht: ${error}`)
  let parsedFiles = []
  if (patch !== '') {
    try { parsedFiles = parseUnifiedDiff(patch).map((entry) => entry.file) }
    catch (error) { errors.push(`Patch: ${error.message}`); parsedFiles = null }
  } else if (files.length > 0) {
    errors.push('Dateiliste nennt Dateien, aber der Patch ist leer')
  }
  if (parsedFiles !== null && JSON.stringify(parsedFiles) !== JSON.stringify(files)) {
    errors.push(`Dateiliste passt nicht zum Patch (${files.join(', ')} != ${parsedFiles.join(', ')})`)
  }
  return { errors, parsedFiles }
}

export function validateDeliverable(deliverable, { baseline, result } = {}) {
  const errors = shapeProblems(deliverable)
  if (errors.length > 0 && (!deliverable || typeof deliverable !== 'object'
    || !Array.isArray(deliverable.files) || typeof deliverable.patch !== 'string' || !deliverable.report)) {
    return { ok: false, errors }
  }
  const files = Array.isArray(deliverable.files) ? deliverable.files : []
  const patch = typeof deliverable.patch === 'string' ? deliverable.patch : ''
  const structure = structureProblems(deliverable, files, patch)
  errors.push(...structure.errors)
  if (baseline !== undefined && patch !== '' && structure.parsedFiles !== null) {
    try {
      const base = snapshot(baseline, 'Basis')
      const applied = applyUnifiedDiff(base, patch)
      if (result !== undefined) {
        const expected = snapshot(result, 'Ergebnis')
        for (const file of structure.parsedFiles) {
          if ((applied.files[file] ?? null) !== (expected[file] ?? null)) {
            errors.push(`Patch reproduziert das Ergebnis nicht: ${file}`)
          }
        }
      }
    } catch (error) {
      errors.push(`Patch nicht anwendbar: ${error.message}`)
    }
  }
  return { ok: errors.length === 0, errors }
}
