// Migrationsregister: Jeder Pfad des Originals hat genau einen Eintrag.
// Das Register ist Nachweis, keine Freigabe: Der one-engine-Wachhund liest
// seine Verbote nicht hieraus, sonst koennte ein Agent sich selbst freischalten.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const SCHEMA = 'factory.migration-register.v1'
export const SOURCE_REPO = 'https://github.com/vannon091118/agent-factory'
export const SOURCE_COMMIT = '2cdf4b7da472019b6804302ae0b18883143a3b12'
export const STATUSES = Object.freeze(['open', 'ported', 'merged-into', 'dropped'])
export const DEFAULT_REGISTER_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'register.json')

// Gepinnter Anker ausserhalb der editierbaren register.json: Wer Eintraege
// streicht und Hash samt Zaehler in der JSON neu berechnet, scheitert hier.
export const EXPECTED_PATH_COUNT = 1035
export const EXPECTED_PATHS_HASH = 'a37bfb28494bb04dca967506676e7db3e35b489e1b4fcdd03e2597e3cf011fb3'

const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const isText = (value) => clean(value).length > 0

function git(repoDir, args) {
  return execFileSync('git', ['-C', repoDir, ...args], { encoding: 'utf8' }).trim()
}

// Liest die Dateiliste des festen Vergleichsstands aus dem Git-Objektbaum.
// ls-tree haengt nicht am ausgecheckten HEAD; ein wandernder Branch liefert
// dadurch nicht still eine andere Liste.
export function originalPathsFromGit({ repoDir, commit = SOURCE_COMMIT } = {}) {
  const root = clean(repoDir)
  if (!root) throw new Error('repoDir fehlt')
  const resolved = git(root, ['rev-parse', '--verify', `${commit}^{commit}`])
  if (resolved !== commit) throw new Error(`Original-Commit ${commit} nicht gefunden (${resolved})`)
  const raw = execFileSync('git', ['-C', root, 'ls-tree', '-r', '--name-only', '-z', commit], { encoding: 'utf8' })
  const paths = raw.split('\0').filter(Boolean).sort()
  if (!paths.length) throw new Error('git ls-tree liefert keine Pfade')
  if (new Set(paths).size !== paths.length) throw new Error('git ls-tree liefert doppelte Pfade')
  return paths
}

// Eine stabile Hashbasis fuer 100-%-Abdeckung ohne zweiten Original-Klon.
export function pathHash(paths) {
  if (!Array.isArray(paths) || paths.some((entry) => typeof entry !== 'string' || !entry)) {
    throw new Error('pathHash braucht ein String-Array ohne leere Pfade')
  }
  const sorted = paths.slice().sort()
  return createHash('sha256').update(sorted.join('\n')).digest('hex')
}

export function buildRegister(paths, { repo = SOURCE_REPO, commit = SOURCE_COMMIT } = {}) {
  if (!Array.isArray(paths) || !paths.length) throw new Error('buildRegister braucht Pfade')
  if (!isText(repo) || !isText(commit)) throw new Error('buildRegister: repo/commit fehlt')
  const sorted = paths.slice().sort()
  if (new Set(sorted).size !== sorted.length) throw new Error('buildRegister: doppelte Pfade')
  const entries = sorted.map((entryPath) => ({
    path: entryPath,
    status: 'open',
    owner: '',
    reason: '',
    target: '',
    wave: null,
  }))
  return {
    schema: SCHEMA,
    source: { repo, commit },
    sourcePathCount: sorted.length,
    sourcePathsHash: pathHash(sorted),
    entries,
    additions: [],
  }
}

export function loadRegister(file = DEFAULT_REGISTER_FILE) {
  let raw
  try {
    raw = fs.readFileSync(file, 'utf8')
  } catch (error) {
    throw new Error(`Register ${file} nicht lesbar: ${error?.message || 'Fehler'}`)
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    throw new Error(`Register ${file} ist kein gueltiges JSON: ${error.message}`)
  }
  return parsed
}

// Reine Pruefung mit optionalem Repo-Root fuer Ziel-Existenz. Alle Fehler
// werden gesammelt; der erste Fehler darf nicht den Rest verdecken.
export function validateRegister(register, { repoRoot = null } = {}) {
  const errors = []
  const push = (code, message) => errors.push(`${code}: ${message}`)
  if (!register || typeof register !== 'object' || Array.isArray(register)) {
    return { ok: false, errors: ['register_invalid: Objekt erwartet'] }
  }
  if (register.schema !== SCHEMA) push('schema_invalid', `erwartet ${SCHEMA}`)
  const source = register.source && typeof register.source === 'object' ? register.source : null
  if (!source || source.repo !== SOURCE_REPO) push('source_repo_invalid', 'Quell-Repo stimmt nicht')
  if (!source || source.commit !== SOURCE_COMMIT) push('source_commit_invalid', 'Quell-Commit stimmt nicht')
  if (!Number.isInteger(register.sourcePathCount) || register.sourcePathCount < 1) {
    push('source_count_invalid', 'sourcePathCount muss eine positive ganze Zahl sein')
  } else if (register.sourcePathCount !== EXPECTED_PATH_COUNT) {
    push('source_count_invalid', `sourcePathCount ${register.sourcePathCount} weicht vom Anker ${EXPECTED_PATH_COUNT} ab`)
  }
  if (typeof register.sourcePathsHash !== 'string' || !/^[0-9a-f]{64}$/.test(register.sourcePathsHash)) {
    push('source_hash_invalid', 'sourcePathsHash muss ein sha256-Hexwert sein')
  } else if (register.sourcePathsHash !== EXPECTED_PATHS_HASH) {
    push('source_hash_anchor_mismatch', 'sourcePathsHash weicht vom gepinnten Anker ab')
  }
  if (!Array.isArray(register.entries)) {
    push('entries_invalid', 'entries muss ein Array sein')
    return { ok: false, errors }
  }
  const additionsIsArray = Array.isArray(register.additions)
  if (!additionsIsArray) push('additions_invalid', 'additions muss ein Array sein')
  const seen = new Set()
  const paths = []
  let openCount = 0
  for (const entry of register.entries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      push('entry_invalid', 'Eintrag ist kein Objekt')
      continue
    }
    const entryPath = clean(entry.path)
    if (!isText(entryPath)) {
      push('path_invalid', 'Eintrag ohne Pfad')
      continue
    }
    if (seen.has(entryPath)) {
      push('path_duplicate', `Pfad doppelt: ${entryPath}`)
      continue
    }
    seen.add(entryPath)
    paths.push(entryPath)
    if (!STATUSES.includes(entry.status)) {
      push('status_invalid', `${entryPath}: Status ${JSON.stringify(entry.status)}`)
      continue
    }
    if (entry.status === 'open') openCount += 1
    if (entry.status === 'dropped') {
      if (!isText(entry.owner)) push('dropped_owner_missing', `${entryPath}: Owner fehlt`)
      if (!isText(entry.reason)) push('dropped_reason_missing', `${entryPath}: Grund fehlt`)
    }
    if (entry.status === 'ported' || entry.status === 'merged-into') {
      const target = clean(entry.target)
      if (!target) {
        push('ported_target_missing', `${entryPath}: Ziel fehlt`)
      } else if (repoRoot && !fs.existsSync(path.join(repoRoot, target))) {
        push('target_missing', `${entryPath}: Ziel ${target} fehlt im Baum`)
      }
    }
  }
  if (additionsIsArray) {
    for (const addition of register.additions) {
      if (!addition || typeof addition !== 'object' || Array.isArray(addition)) {
        push('addition_invalid', 'Eintrag ist kein Objekt')
        continue
      }
      const additionPath = clean(addition.path)
      if (!isText(additionPath) || !STATUSES.includes(addition.status)) {
        push('addition_invalid', `${JSON.stringify(addition.path ?? '')}: Pfad oder Status ungueltig`)
        continue
      }
      if (seen.has(additionPath)) push('addition_duplicate', `${additionPath}: kollidiert mit Bestand`)
    }
  }
  if (openCount > 0) push('open_entries', `${openCount} Pfad(e) sind noch nicht klassifiziert (Status open)`)
  if (paths.length !== register.sourcePathCount) {
    push('coverage_count_mismatch', `${paths.length} von ${register.sourcePathCount} Pfaden`)
  }
  if (paths.length !== EXPECTED_PATH_COUNT) {
    push('coverage_count_mismatch', `${paths.length} von ${EXPECTED_PATH_COUNT} gepinnten Pfaden`)
  }
  const actualHash = pathHash(paths)
  if (actualHash !== register.sourcePathsHash) {
    push('coverage_hash_mismatch', 'Pfadmenge passt nicht zum Quell-Hash')
  }
  if (actualHash !== EXPECTED_PATHS_HASH) {
    push('coverage_hash_mismatch', 'Pfadmenge passt nicht zum gepinnten Hash')
  }
  return { ok: errors.length === 0, errors }
}
