// Contract-Snapshots: Der Orchestrator legt seine Contracts als echte
// JSON-Dateien im Workspace ab (.factory/contracts/<id>.json). Sie bleiben
// ueber Jobs und Missionen hinweg erhalten, sind wiederverwendbar und lassen
// sich revisioniert anpassen; alte Revisionen werden archiviert.
import fs from 'node:fs'
import path from 'node:path'
import { validateContract } from '../core/contract.mjs'
import { RuntimeError } from './errors.mjs'

export const CONTRACT_SNAPSHOT_DIR = '.factory/contracts'
const ID_RE = /^[a-z0-9][a-z0-9-]{2,79}$/
const ARCHIVE_RE = /\.rev\d+\.json$/
const PATCH_FIELDS = new Set(['title', 'summary', 'scope', 'acceptance'])

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')
const clip = (value, max) => (value.length > max ? `${value.slice(0, max - 1)}…` : value)
const iso = (value) => new Date(Number.isFinite(value) ? value : Date.now()).toISOString()

function cleanId(raw) {
  const id = cleanText(raw).toLowerCase()
  return ID_RE.test(id) ? id : ''
}

export function contractSnapshotIdForJob(job) {
  const base = cleanText(job?.id).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  const id = `contract-${base || Date.now().toString(36)}`.slice(0, 76).replace(/-+$/g, '')
  return ID_RE.test(id) ? id : `contract-${Date.now().toString(36)}`
}

export function snapshotRel(id) {
  return `${CONTRACT_SNAPSHOT_DIR}/${id}.json`
}

function snapshotFile(workspaceRoot, id) {
  return path.join(String(workspaceRoot), '.factory', 'contracts', `${id}.json`)
}

function viewOf(record) {
  return {
    id: record.id,
    revision: record.revision,
    title: record.title,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    derivedFrom: record.derivedFrom || null,
    source: record.source || {},
    contract: record.contract,
    path: snapshotRel(record.id),
  }
}

function parseSnapshot(file, id) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    if (cleanId(parsed.id) !== id || !parsed.contract || typeof parsed.contract !== 'object') return null
    return viewOf({
      ...parsed,
      id,
      revision: Number.isInteger(parsed.revision) && parsed.revision >= 1 ? parsed.revision : 1,
      title: cleanText(parsed.title) || id,
    })
  } catch {
    return null
  }
}

function writeSnapshot(workspaceRoot, record) {
  const file = snapshotFile(workspaceRoot, record.id)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, 'utf8')
  return viewOf(record)
}

// Neue Snapshot-Datei fuer einen gueltigen Orchestrator-Contract. Ohne
// Workspace oder ohne Contract wird nichts erfunden und nichts geschrieben.
export function saveContractSnapshot({ workspaceRoot, job, contract, source = {}, now = Date.now } = {}) {
  if (!cleanText(workspaceRoot) || !contract || typeof contract !== 'object' || Array.isArray(contract)) return null
  const explicit = cleanId(source?.id)
  const requestedRaw = explicit || cleanId(contract.baseContractId)
  let requested = requestedRaw
  // Ein mitgegebenes baseContractId darf nur innerhalb derselben Mission bzw.
  // desselben Threads fortschreiben; sonst wuerde eine neue Mission den alten
  // Snapshot einer frueheren Mission ueberschreiben.
  if (requestedRaw && !explicit) {
    const prevFile = snapshotFile(workspaceRoot, requestedRaw)
    const prev = fs.existsSync(prevFile) ? parseSnapshot(prevFile, requestedRaw) : null
    const crossMission = Boolean(prev?.source?.missionId && job?.missionId && prev.source.missionId !== job.missionId)
    const crossThread = Boolean(prev?.source?.threadId && source?.threadId && prev.source.threadId !== source.threadId)
    if (crossMission || crossThread) requested = ''
  }
  const id = requested || contractSnapshotIdForJob(job)
  const stamp = iso(now)
  const file = snapshotFile(workspaceRoot, id)
  const previous = fs.existsSync(file) ? parseSnapshot(file, id) : null
  const derivedFrom = cleanId(contract.baseContractId) || previous?.derivedFrom || null
  const title = clip(
    cleanText(contract.title) || cleanText(contract.scope) || cleanText(contract.summary) || id,
    90,
  )
  const record = {
    id,
    revision: previous ? previous.revision + 1 : 1,
    title,
    createdAt: previous?.createdAt || stamp,
    updatedAt: stamp,
    derivedFrom: derivedFrom && derivedFrom !== id ? derivedFrom : null,
    source: {
      kind: cleanText(source.kind) || (job?.missionId ? 'mission' : 'job'),
      jobId: cleanText(job?.id) || null,
      role: cleanText(contract.role) || cleanText(job?.role) || null,
      missionId: cleanText(job?.missionId) || null,
      stage: cleanText(job?.stage) || null,
      threadId: cleanText(source.threadId) || null,
    },
    contract: JSON.parse(JSON.stringify(contract)),
  }
  return writeSnapshot(workspaceRoot, record)
}

export function listContractSnapshots({ workspaceRoot } = {}) {
  if (!cleanText(workspaceRoot)) return []
  const dir = path.join(String(workspaceRoot), '.factory', 'contracts')
  if (!fs.existsSync(dir)) return []
  const out = []
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json') || ARCHIVE_RE.test(name)) continue
    const id = name.slice(0, -5)
    const view = cleanId(id) ? parseSnapshot(path.join(dir, name), id) : null
    if (view) out.push(view)
  }
  return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : a.id < b.id ? -1 : 1))
}

export function getContractSnapshot({ workspaceRoot, id } = {}) {
  const clean = cleanId(id)
  if (!clean) throw new RuntimeError('bad_request', `Contract-Snapshot-ID ungueltig: ${JSON.stringify(id)}`)
  if (!cleanText(workspaceRoot)) throw new RuntimeError('contract_snapshot_missing', `Contract-Snapshot fehlt: ${clean}`)
  const file = snapshotFile(workspaceRoot, clean)
  const view = fs.existsSync(file) ? parseSnapshot(file, clean) : null
  if (!view) throw new RuntimeError('contract_snapshot_missing', `Contract-Snapshot fehlt: ${clean}`)
  return view
}

// Anpassen heisst: neuer Stand derselben Snapshot-Datei, alte Revision bleibt
// als Archivdatei erhalten. Der angepasste Contract muss den Validator bestehen.
export function adaptContractSnapshot({ workspaceRoot, id, patch = {}, knownRoles, now = Date.now } = {}) {
  const current = getContractSnapshot({ workspaceRoot, id })
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new RuntimeError('bad_request', 'Anpassung braucht ein JSON-Objekt')
  }
  const keys = Object.keys(patch)
  if (keys.length === 0) throw new RuntimeError('bad_request', 'Anpassung braucht mindestens ein Feld')
  for (const key of keys) {
    if (!PATCH_FIELDS.has(key)) throw new RuntimeError('bad_request', `Feld nicht anpassbar: ${key}`)
  }
  const nextContract = { ...current.contract }
  for (const field of ['summary', 'scope', 'acceptance']) {
    if (patch[field] === undefined) continue
    const value = cleanText(patch[field])
    if (!value) throw new RuntimeError('contract_snapshot_invalid', `${field} darf nicht leer sein`)
    nextContract[field] = value
  }
  const check = validateContract(nextContract, {
    role: cleanText(nextContract.role) || undefined,
    knownRoles: Array.isArray(knownRoles) && knownRoles.length ? knownRoles : undefined,
  })
  if (!check.ok) {
    throw new RuntimeError('contract_snapshot_invalid', check.errors.map((entry) => `${entry.field}: ${entry.message}`).join('; '))
  }
  const nextTitle = patch.title === undefined ? current.title : cleanText(patch.title)
  if (!nextTitle) throw new RuntimeError('contract_snapshot_invalid', 'title darf nicht leer sein')
  const stamp = iso(now)
  const dir = path.join(String(workspaceRoot), '.factory', 'contracts')
  const archive = path.join(dir, `${current.id}.rev${current.revision}.json`)
  fs.copyFileSync(snapshotFile(workspaceRoot, current.id), archive)
  const record = {
    id: current.id,
    revision: current.revision + 1,
    title: clip(nextTitle, 90),
    createdAt: current.createdAt,
    updatedAt: stamp,
    derivedFrom: current.derivedFrom || null,
    source: { ...current.source, adaptedAt: stamp },
    contract: nextContract,
  }
  return writeSnapshot(workspaceRoot, record)
}

export function latestSnapshotForMission({ workspaceRoot, missionId } = {}) {
  const wanted = cleanText(missionId)
  if (!wanted) return null
  return listContractSnapshots({ workspaceRoot }).find((snap) => snap.source?.missionId === wanted) || null
}
