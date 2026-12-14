// Baum- und Store-Pflege der Workspaces: Auswahl-Baum, Loesch-Guards fuer
// den lokalen Ordner und die einmalige Ueberfuehrung des Bestands in die
// eigenen Stores. Aus workspaces.mjs geschnitten, damit die Registry-Datei
// unter der 400-Zeilen-Grenze bleibt; die Registry selbst bleibt dort.
import os from 'node:os'
import path from 'node:path'
import { promises as fsp, statSync } from 'node:fs'
import { storeConnection, tx, withGlobal } from './db.mjs'
import { ROOT } from './store.mjs'
import { isAbsoluteProtectedPath } from './paths.mjs'

const MAX_BROWSE_ENTRIES = 500

function badRequest(message, feld = null) {
  return Object.assign(new Error(message), { code: 'bad_request', ...(feld ? { feld } : {}) })
}

function conflict(message) {
  return Object.assign(new Error(message), { code: 'conflict' })
}

// Standard-Shell-Ordner eines Profils sind keine Projektbaeume. Ein Baum mit
// solchem Namen (z. B. der Desktop eines fremden Profils) darf per Registry-
// Loeschung niemals rekursiv fallen; nur der Eintrag geht.
const SHELL_FOLDER_NAMES = new Set([
  'desktop', 'documents', 'downloads', 'pictures', 'music', 'videos',
  '3d objects', 'saved games', 'searches', 'links', 'contacts', 'favorites',
])

function insideOrEqual(parent, child) {
  const fold = (v) => (process.platform === 'win32' ? v.toLowerCase() : v)
  const p = fold(path.resolve(String(parent || '')))
  const c = fold(path.resolve(String(child || '')))
  return c === p || c.startsWith(p + path.sep)
}

// Der Baum darf nur fallen, wenn er ein eigener Projektordner ist: keine
// Wurzel, kein geschuetzter Pfad, keine Ueberlappung mit der Factory selbst,
// nicht das Heimatprofil oder ein Vorfahr davon, kein Profil-Shell-Ordner und
// kein Vorfahr eines anderen Workspaces. Jede Verletzung verweigert die
// ganze Loeschung — Registry-Eintrag und Baum bleiben dann stehen.
export function assertTreeDeletable(id, real, others) {
  const base = path.basename(real)
  if (real === path.parse(real).root) {
    throw conflict(`Workspace ${id}: Dateisystemwurzel wird nie geloescht`)
  }
  if (isAbsoluteProtectedPath(real)) {
    throw conflict(`Workspace ${id}: ${base} ist ein geschuetzter interner Pfad; Baum bleibt`)
  }
  if (insideOrEqual(real, ROOT) || insideOrEqual(ROOT, real)) {
    throw conflict(`Workspace ${id}: ${base} liegt in oder ueber der Factory; Baum bleibt`)
  }
  if (insideOrEqual(real, os.homedir())) {
    throw conflict(`Workspace ${id}: ${base} ist das Heimatprofil oder ein Vorfahr davon; Baum bleibt`)
  }
  if (SHELL_FOLDER_NAMES.has(base.toLowerCase())) {
    throw conflict(`Workspace ${id}: ${base} ist ein Profil-Ordner, kein Projektbaum; Baum bleibt`)
  }
  const other = (others || []).find((entry) => entry.id !== id && insideOrEqual(real, entry.root))
  if (other) {
    throw conflict(`Workspace ${id}: ${base} enthaelt Workspace ${other.id}; Baum bleibt`)
  }
}

// Ein Ordnerbaum fuer die explizite Auswahl. Es werden nur Verzeichnisnamen
// geliefert, keine Dateien und keine Inhalte. Symlinks werden nicht verfolgt:
// die Auswahl wird beim Registrieren ohnehin per realpath aufgeloest.
export async function browseWorkspaceDirectories(inputPath = '') {
  const raw = String(inputPath || '').trim()
  let requested = raw || os.homedir()
  if (!path.isAbsolute(requested)) throw badRequest('Pfad muss absolut sein', 'path')
  requested = path.resolve(requested)
  // Vor dem realpath: ein geschuetzter Pfad bleibt geschuetzt, auch wenn er
  // gerade nicht existiert (z. B. ein fehlendes `.git` in einem Export).
  if (isAbsoluteProtectedPath(requested)) throw badRequest('Ordner ist ein geschuetzter interner Pfad', 'path')
  let real
  try {
    // Netz- und OneDrive-Pfade duerfen den Daemon-Eventloop nicht blockieren.
    real = await fsp.realpath(requested)
  } catch {
    throw badRequest('Ordner ist nicht erreichbar', 'path')
  }
  // Die Schutzpruefung steht vor der Typ-Pruefung: ein geschuetzter Pfad ist
  // geschuetzt, gleich ob Verzeichnis oder Datei. In einem Git-Worktree ist
  // `.git` eine Datei; vorher hiess die Absage dort "Pfad ist kein
  // Verzeichnis", und die Schutzgrenze war an ihrer Antwort nicht erkennbar.
  if (isAbsoluteProtectedPath(real)) throw badRequest('Ordner ist ein geschuetzter interner Pfad', 'path')
  let directory = false
  // Bestand: ein unloesbarer Pfad ist ein Negativtreffer, kein Fehler.
  try { directory = (await fsp.stat(real)).isDirectory() } catch {}
  if (!directory) throw badRequest('Pfad ist kein Verzeichnis', 'path')
  let dirents = []
  try {
    dirents = await fsp.readdir(real, { withFileTypes: true })
  } catch {
    throw badRequest('Ordner ist nicht lesbar', 'path')
  }
  const names = dirents
    .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b))
  return {
    path: real,
    parent: path.dirname(real) === real ? null : path.dirname(real),
    entries: names.slice(0, MAX_BROWSE_ENTRIES),
    total: names.length,
    truncated: names.length > MAX_BROWSE_ENTRIES,
  }
}

// Bestand aus der Zeit vor den Workspace-Stores in die eigenen Stores
// ueberfuehren. Idempotent: bleibt ein Lauf haengen, kopiert der naechste
// die Reste erneut (INSERT OR IGNORE) und loescht erst dann global. Kinder
// werden vor ihren Eltern geloescht, damit die Fremdschluessel des globalen
// Stores (FK an) unterwegs nie brechen.
export function migrateWorkspaceStoresForIds(ids) {
  const global = storeConnection('')
  const hasColumn = (conn, table, column) => conn
    .prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)
  const moved = []
  for (const id of ids) {
    if (!id) continue
    const ws = storeConnection(id)
    const sessionIds = global.prepare('SELECT id FROM sessions WHERE workspace = ?').all(id).map((r) => r.id)
    const jobIds = global.prepare('SELECT id FROM jobs WHERE workspace = ?').all(id).map((r) => r.id)
    if (!sessionIds.length && !jobIds.length) continue
    const inList = (values) => (values.length ? values.map(() => '?').join(',') : null)
    const copyBy = (table, column, values) => {
      if (!values || !values.length || !hasColumn(global, table, column)) return []
      const rows = global.prepare(`SELECT * FROM ${table} WHERE ${column} IN (${inList(values)})`).all(...values)
      if (!rows.length) return rows
      const cols = Object.keys(rows[0]).filter((c) => hasColumn(ws, table, c))
      const stmt = ws.prepare(`INSERT OR IGNORE INTO ${table}(${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`)
      for (const row of rows) stmt.run(...cols.map((c) => row[c]))
      return rows
    }
    copyBy('sessions', 'workspace', [id])
    copyBy('session_notes', 'session_id', sessionIds)
    copyBy('session_messages', 'session_id', sessionIds)
    copyBy('session_reports', 'session_id', sessionIds)
    copyBy('context_compressions', 'session_id', sessionIds)
    copyBy('permission_requests', 'session_id', sessionIds)
    copyBy('tool_grants', 'session_id', sessionIds)
    copyBy('jobs', 'workspace', [id])
    copyBy('job_inbox', 'job_id', jobIds)
    copyBy('job_waits', 'job_id', jobIds)
    copyBy('write_denials', 'job_id', jobIds)
    const missions = copyBy('missions', 'session_id', sessionIds)
    const missionIds = missions.map((r) => r.id)
    copyBy('mission_stages', 'mission_id', missionIds)
    copyBy('mission_steps', 'mission_id', missionIds)
    copyBy('mission_reports', 'mission_id', missionIds)
    copyBy('mission_rights', 'mission_id', missionIds)
    copyBy('mission_revisions', 'mission_id', missionIds)
    copyBy('escalations', 'mission_id', missionIds)
    copyBy('battles', 'mission_id', missionIds)
    copyBy('contract_requests', 'mission_id', missionIds)
    copyBy('contract_requests', 'session_id', sessionIds)
    copyBy('batches', 'mission_id', missionIds)
    const del = (table, column, values) => {
      if (!values.length || !hasColumn(global, table, column)) return
      global.prepare(`DELETE FROM ${table} WHERE ${column} IN (${inList(values)})`).run(...values)
    }
    withGlobal(() => tx(() => {
      del('job_inbox', 'job_id', jobIds)
      del('job_waits', 'job_id', jobIds)
      del('write_denials', 'job_id', jobIds)
      del('mission_stages', 'mission_id', missionIds)
      del('mission_steps', 'mission_id', missionIds)
      del('mission_reports', 'mission_id', missionIds)
      del('mission_rights', 'mission_id', missionIds)
      del('mission_revisions', 'mission_id', missionIds)
      del('escalations', 'mission_id', missionIds)
      del('battles', 'mission_id', missionIds)
      del('contract_requests', 'mission_id', missionIds)
      del('contract_requests', 'session_id', sessionIds)
      del('batches', 'mission_id', missionIds)
      del('missions', 'session_id', sessionIds)
      del('jobs', 'workspace', [id])
      del('session_notes', 'session_id', sessionIds)
      del('session_messages', 'session_id', sessionIds)
      del('session_reports', 'session_id', sessionIds)
      del('context_compressions', 'session_id', sessionIds)
      del('permission_requests', 'session_id', sessionIds)
      del('tool_grants', 'session_id', sessionIds)
      del('sessions', 'workspace', [id])
    }))
    moved.push(id)
  }
  return moved
}
