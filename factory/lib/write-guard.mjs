// Schreib-Guard: Die Fabrik schreibt nur in einem Arbeitsbaum, den sie selbst
// angelegt hat und der zu diesem Auftrag gehoert. Alles andere wird abgelehnt,
// nicht ermahnt. Jede Ablehnung landet im Rechtfertigungsprotokoll.
//
// Der Arbeitsbaum kommt aus dem Auftrag (`context.factoryWorktree`), nicht aus
// dem aktuellen Verzeichnis und nicht aus dem Modell. Fehlt er, ist Schreiben
// gesperrt — fail-closed, auch fuer den Hauptbaum.
import path from 'node:path'
import { realpathSync } from 'node:fs'
import { all, run } from './db.mjs'
import { newId, nowIso } from './store.mjs'

const fold = (value) => (process.platform === 'win32' ? value.toLowerCase() : value)

function inside(root, full) {
  const rel = path.relative(root, full)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

export function factoryWorktreeRoot(context = {}) {
  const raw = String(context.factoryWorktree || '').trim()
  return raw ? path.resolve(raw) : ''
}

// Ergebnis ist immer benannt: `code` ist der Grund, `reason` der Satz, den der
// Aufrufer sieht. Kein stiller Boolean.
export function checkFactoryWrite(context, target) {
  // Read-only zuerst: ein geschlossener Workspace meldet seinen Grund, statt
  // dass ein Symlink oder ein anderer Pfadfehler die eigentliche Sperre
  // verdeckt. Der Schutz bleibt derselbe (ablehnend), der Grund wird ehrlich.
  if (context?.workspaceReadOnly) {
    return {
      ok: false,
      code: 'workspace_readonly',
      reason: 'Workspace ist read-only; Schreiben ist gesperrt',
    }
  }
  const root = factoryWorktreeRoot(context)
  if (!root) {
    return {
      ok: false,
      code: 'kein_fabrik_arbeitsbaum',
      reason: 'Schreiben nur in einem Fabrik-Arbeitsbaum; dieser Auftrag hat keinen',
    }
  }
  const rel = String(target || '').trim()
  if (!rel) return { ok: false, code: 'pfad_fehlt', reason: 'Pfad fehlt' }
  let realRoot
  try {
    realRoot = realpathSync(root)
  } catch {
    return { ok: false, code: 'arbeitsbaum_fehlt', reason: `Fabrik-Arbeitsbaum fehlt: ${root}` }
  }
  // Lexikalisch zuerst: `..` und absolute Pfade duerfen den Baum nicht
  // verlassen, auch wenn das Ziel noch nicht existiert.
  const lexical = path.resolve(realRoot, rel)
  if (!inside(realRoot, lexical)) {
    return { ok: false, code: 'ausserhalb', reason: `Pfad ausserhalb des Fabrik-Arbeitsbaums: ${rel}` }
  }
  // Dann real: ein Symlink im Baum darf nicht nach draussen zeigen.
  let realTarget = lexical
  try {
    realTarget = realpathSync(lexical)
  } catch {
    // Neues Blatt: den naechsten existierenden Vorfahren aufloesen.
    let parent = path.dirname(lexical)
    while (parent !== realRoot && inside(realRoot, parent)) {
      try {
        const realParent = realpathSync(parent)
        if (!inside(realRoot, realParent)) {
          return { ok: false, code: 'symlink_ausserhalb', reason: `Pfad verlaesst den Arbeitsbaum ueber einen Symlink: ${rel}` }
        }
        realTarget = path.join(realParent, path.relative(parent, lexical))
        break
      } catch {
        parent = path.dirname(parent)
      }
    }
  }
  if (!inside(realRoot, realTarget)) {
    return { ok: false, code: 'symlink_ausserhalb', reason: `Pfad verlaesst den Arbeitsbaum ueber einen Symlink: ${rel}` }
  }
  return {
    ok: true,
    root: realRoot,
    full: realTarget,
    relative: path.relative(realRoot, realTarget).split(path.sep).join('/'),
  }
}

export function recordWriteDenial({ jobId = null, role = null, tool = '', path: target = '', code = '', reason = '' } = {}) {
  try {
    run(
      'INSERT INTO write_denials(id, at, job_id, role, tool, path, code, reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      newId('deny'), nowIso(), jobId || null, role || null, String(tool || ''),
      String(target || '').slice(0, 1000), String(code || ''), String(reason || '').slice(0, 1000),
    )
  } catch {
    // Ein Protokoll, das den Guard zum Absturz bringt, waere kein Protokoll.
  }
}

export function listWriteDenials(limit = 50) {
  return all(
    'SELECT id, at, job_id, role, tool, path, code, reason FROM write_denials ORDER BY at DESC LIMIT ?',
    Math.max(1, Math.min(200, Number(limit) || 50)),
  )
}

// Der Hook-Eintrag selbst: die Praedikate von `hooks.mjs` (allow/deny) bleiben
// dort, die Entscheidung steht hier.
export function factoryWorktreeGuard({ allow, deny, toolPath, isWriteTool }) {
  return {
    name: 'fabrik-arbeitsbaum',
    check({ tool, args = {}, context = {} }) {
      if (!isWriteTool(tool)) return allow()
      const role = String(context.role || '').toLowerCase()
      if (role === 'host' && context.hostAdapter === true) return allow()
      const check = checkFactoryWrite(context, toolPath(args))
      return check.ok ? allow() : deny(`${check.reason} (${check.code})`)
    },
  }
}

// Der Ausfuehrungspfad: prueft, protokolliert und wirft. Ein Aufrufer, der die
// Protokollzeile vergisst, kann es hier nicht mehr falsch machen.
export function guardWriteTarget(context, tool, target) {
  const check = checkFactoryWrite(context, target)
  if (check.ok) return check
  recordWriteDenial({ jobId: context.jobId, role: context.role, tool, path: target, code: check.code, reason: check.reason })
  throw Object.assign(new Error(`${check.reason} (${check.code})`), { code: check.code })
}

// Ablehnungen aus Hook und Capability landen im selben Protokoll.
export function noteWriteDenial(context, tool, target, code, reason) {
  recordWriteDenial({ jobId: context.jobId, role: context.role, tool, path: target, code, reason })
}

export { fold }
