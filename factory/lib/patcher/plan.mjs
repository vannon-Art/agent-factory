// Planung: was wuerde ein Bundle tun, ohne eine Datei anzufassen. Der Plan ist
// die Freigabegrundlage (Fingerabdruck), deshalb hier und nicht im Apply.
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { sha256, canonicalRoot, resolveInside, MAX_FILE_BYTES } from './paths.mjs'
import { validateBundle } from './bundle.mjs'
import {
  lineEnding, normalizeEol, restoreEol, countOccurrences, applyEditsToText,
} from './text.mjs'

function planCreate(base, spec, overlay = null) {
  const abs = resolveInside(base, spec.path)
  const out = {
    path: spec.path,
    state: 'blocked',
    reason: '',
    beforeSha256: null,
    afterSha256: sha256(spec.create),
    bytesBefore: 0,
    bytesAfter: Buffer.byteLength(spec.create, 'utf8'),
  }
  const overlaid = overlay?.get(spec.path)
  if (overlaid !== undefined) {
    const existing = Buffer.from(overlaid, 'utf8')
    out.beforeSha256 = sha256(existing)
    out.bytesBefore = existing.length
    if (overlaid === spec.create) {
      out.state = 'already'
      out.afterSha256 = out.beforeSha256
      return out
    }
    out.reason = 'datei_existiert_abweichend'
    return out
  }
  if (!existsSync(abs)) {
    out.state = 'apply'
    return out
  }
  let stat
  try {
    stat = statSync(abs)
  } catch {
    out.reason = 'nicht_lesbar'
    return out
  }
  if (!stat.isFile()) {
    out.reason = 'kein_datei'
    return out
  }
  if (stat.size > MAX_FILE_BYTES) {
    out.reason = 'zu_gross'
    return out
  }
  const buffer = readFileSync(abs)
  out.beforeSha256 = sha256(buffer)
  out.bytesBefore = buffer.length
  if (buffer.toString('utf8') === spec.create) {
    out.state = 'already'
    out.afterSha256 = out.beforeSha256
    return out
  }
  out.reason = 'datei_existiert_abweichend'
  return out
}

function planEdits(base, spec, overlay = null) {
  const abs = resolveInside(base, spec.path)
  const out = {
    path: spec.path,
    state: 'blocked',
    reason: '',
    beforeSha256: null,
    afterSha256: null,
    bytesBefore: 0,
    bytesAfter: 0,
  }
  const overlaid = overlay?.get(spec.path)
  let buffer = null
  if (overlaid !== undefined) {
    // Sequenz-Planung: der simulierte Stand ersetzt die Datei auf der Platte.
    buffer = Buffer.from(overlaid, 'utf8')
  } else {
    if (!existsSync(abs)) {
      out.reason = 'datei_fehlt'
      return out
    }
    let stat
    try {
      stat = statSync(abs)
    } catch {
      out.reason = 'nicht_lesbar'
      return out
    }
    if (!stat.isFile()) {
      out.reason = 'kein_datei'
      return out
    }
    if (stat.size > MAX_FILE_BYTES) {
      out.reason = 'zu_gross'
      return out
    }
    buffer = readFileSync(abs)
  }
  out.beforeSha256 = sha256(buffer)
  out.bytesBefore = buffer.length
  const text = buffer.toString('utf8')
  if (Buffer.byteLength(text, 'utf8') !== buffer.length) {
    out.reason = 'kein_utf8'
    return out
  }
  const eol = lineEnding(text, spec.path)
  let content = normalizeEol(text, eol)
  let applied = 0
  for (const edit of spec.edits) {
    // Der Post-Text ist der Beweis, nicht der Anker: bei Einfuegungen bleibt
    // der Anker stehen. Wer nur auf `find` schaut, fuegt beim zweiten Lauf
    // denselben Block noch einmal ein.
    if (edit.replace && content.includes(edit.replace)) {
      applied += 1
      continue
    }
    const hits = countOccurrences(content, edit.find)
    if (hits === 0) {
      out.reason = 'anker_fehlt'
      return out
    }
    if (hits !== edit.count) {
      out.reason = `anker_${hits}x_statt_${edit.count}x`
      return out
    }
    content = content.split(edit.find).join(edit.replace)
  }
  if (applied === spec.edits.length) {
    out.state = 'already'
    out.afterSha256 = out.beforeSha256
    out.bytesAfter = out.bytesBefore
    return out
  }
  if (applied > 0) {
    out.reason = 'teilweise_angewendet'
    return out
  }
  if (content === text) {
    // Defensiv: keine Aenderung ist kein Schreibauftrag.
    out.state = 'already'
    out.afterSha256 = out.beforeSha256
    out.bytesAfter = out.bytesBefore
    return out
  }
  // Der Vor-Hash ist zeilenenden-neutral: Anker werden LF-notiert verglichen,
  // also muss auch die Vorbedingung den LF-Stand hashen. Sonst kann ein Bundle
  // je nach Checkout (CRLF/LF) nie auf beiden Seiten zugleich passen.
  const canonicalBefore = sha256(Buffer.from(normalizeEol(text, eol), 'utf8'))
  if (spec.sha256 && spec.sha256 !== canonicalBefore) {
    out.reason = 'stand_abweichend'
    return out
  }
  const next = Buffer.from(restoreEol(content, eol), 'utf8')
  if (next.length > MAX_FILE_BYTES) {
    out.reason = 'zu_gross'
    return out
  }
  out.state = 'apply'
  out.afterSha256 = sha256(next)
  out.bytesAfter = next.length
  return out
}

export function planBundle(root, bundleInput, options = {}) {
  const bundle = validateBundle(bundleInput)
  const base = canonicalRoot(root)
  const overlay = options.overlay instanceof Map ? options.overlay : null
  const files = bundle.files.map((spec) =>
    spec.create !== undefined ? planCreate(base, spec, overlay) : planEdits(base, spec, overlay))
  const blocked = files.filter((file) => file.state === 'blocked')
  const status = blocked.length
    ? 'conflict'
    : files.every((file) => file.state === 'already') ? 'applied' : 'clean'
  const fingerprint = sha256(JSON.stringify({
    id: bundle.id,
    files: files.map((file) => [file.path, file.state, file.beforeSha256, file.afterSha256]),
  }))
  return {
    id: bundle.id,
    title: bundle.title,
    status,
    fingerprint,
    files,
    blocked: blocked.map(({ path: blockedPath, reason }) => ({ path: blockedPath, reason })),
  }
}

// Plan fuer eine Patch-Reihe: Bundle N+1 wird gegen den in Erinnerung
// simulierten Stand nach N geprueft. Ohne das meldet `plan --all` bei
// aufeinander aufbauenden Vor-Hashes faelschlich Konflikte.
export function planSeries(root, bundles) {
  const base = canonicalRoot(root)
  const overlay = new Map()
  const plans = []
  for (const input of bundles) {
    // Validieren, bevor simuliert wird: die Rohform hat noch kein normiertes
    // `count`, und applyEditsToText wuerde daran scheitern.
    const bundle = validateBundle(input)
    const plan = planBundle(base, bundle, { overlay })
    plans.push(plan)
    if (plan.status !== 'clean') continue
    for (const file of plan.files) {
      if (file.state !== 'apply') continue
      const spec = bundle.files.find((entry) => entry.path === file.path)
      if (!spec) continue
      if (spec.create !== undefined) {
        overlay.set(file.path, spec.create)
        continue
      }
      const previous = overlay.has(file.path)
        ? overlay.get(file.path)
        : readFileSync(resolveInside(base, file.path), 'utf8')
      overlay.set(file.path, applyEditsToText(previous, spec))
    }
  }
  return { sequential: true, plans }
}
