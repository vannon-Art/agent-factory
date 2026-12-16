// Werkzeuge für Modelljobs: Lesen für alle Rollen, Schreiben und Shell nur
// mit Work-Fähigkeit (Rolle editor oder Agent in FACTORY_CAPABLE_AGENTS).
// Kein Secret-Pfad; die Pfadgrenzen stehen in paths.mjs und write-guard.mjs.
import path from 'node:path'; import { readFile, readdir, stat, lstat, writeFile, mkdir, realpath } from 'node:fs/promises'
import { ROOT } from './store.mjs'; import { get } from './db.mjs'
import { dispatchJobs } from './dispatch.mjs'
import { repairChild, releaseChild, runApprovedTest } from './self-repair.mjs'
import {
  isAbsoluteProtectedPath,
  isProtectedPath, isWriteProtectedPath, isWalkSkipped,
} from './paths.mjs'
import { WRITE_ROLES } from './domain/hierarchy.mjs'
import { preToolUse, postToolUse, WRITE_TOOLS } from './hooks.mjs'
import { guardWriteTarget, noteWriteDenial } from './write-guard.mjs'
import { contractOrNull, resolveCapabilities } from './tools/defs.mjs'
import { hasWorkCapability } from './capabilities.mjs'
import { phaseForJob } from './tools/job-phase.mjs'
import { trace } from './trace.mjs'
export { HIERARCHY } from './dispatch.mjs'
// Die Sperrliste lebt in ./paths.mjs und wird mit der Test-Kopie geteilt.
// Eine eigene Kopie hier war der Grund, warum `factory/secrets` in der
// Sandbox fehlte und im Alltagspfad offen blieb.
// Schreiben ist keine allgemeine Modellfaehigkeit. Nur der Editor bekommt die
// beiden mutierenden Werkzeuge; alle anderen Rollen sehen sie nicht einmal.
// Die Menge liegt in domain/hierarchy.mjs, damit Guard und Tool-Definition
// dieselbe Wahrheit lesen.
// Die Definitionen liegen in tools/defs.mjs; hier bleibt die Ausfuehrung.
export { toolDefsFor, TOOL_DEFS } from './tools/defs.mjs'
function inside(root, full) {
  const rel = path.relative(root, full)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

// Ein realer Pfad (auch ein aufgeloester Verzeichnis-Symlink) muss innerhalb
// des Roots und ausserhalb der geschuetzten Baeume liegen. Das gilt fuer das
// Ziel, seinen Parent und jeden existierenden Vorfahren.
function assertWritableReal(realPath, rootReal) {
  if (!inside(rootReal, realPath)) throw new Error('Pfad ausserhalb des Workspaces (Symlink)')
  const rel = path.relative(rootReal, realPath).split(path.sep).join('/')
  // Keine absolute Schutzliste hier: realPath liegt per Pruefung oben im
  // Arbeitsbaum. Ist der Baum selbst ein Klon unter factory/data, wuerde
  // die absolute Liste den Baum als Ganzes sperren und kein relativer
  // Schutz mehr greifen muessen. Die relativen Listen schuetzen die
  // geschuetzten Namen innerhalb jedes Baums.
  if (isProtectedPath(rel) || isWriteProtectedPath(rel)) {
    throw new Error(`Pfad ist gesperrt: ${rel}`)
  }
}

async function resolveSafe(rel, root = ROOT) {
  const rootPath = path.resolve(root)
  const lexical = path.resolve(rootPath, rel || '.')
  if (!inside(rootPath, lexical)) throw new Error('Pfad ausserhalb des Workspaces')
  const rootReal = await realpath(rootPath).catch(() => rootPath)
  const normalized = path.relative(rootPath, lexical).split(path.sep).join('/')
  let real = await realpath(lexical).catch((error) => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  const realNormalized = real ? path.relative(rootReal, real).split(path.sep).join('/') : normalized
  // Die absolute Schutzliste greift nur ausserhalb des Arbeitsbaums: ein
  // Baum unter factory/data (GitHub-Klon) ist innen ueber die relativen
  // Namen geschuetzt, nicht als Ganzes. Ein Symlink nach draussen faellt
  // weiter der inside-Pruefung unten zum Opfer.
  if (isProtectedPath(normalized) || isProtectedPath(realNormalized)
    || (real && !inside(rootReal, real) && isAbsoluteProtectedPath(real))) {
    throw new Error(`Pfad ist gesperrt: ${normalized}`)
  }
  if (real && !inside(rootReal, real)) throw new Error('Pfad ausserhalb des Workspaces (Symlink)')
  return { full: real || lexical, lexical, normalized, realNormalized, rootReal }
}

// Glob statt Suffix: `*.mjs` war vorher ein Suffix-Vergleich und fand nichts.
// Muster mit `*`, `**` und `?` werden gegen den relativen Pfad geprueft —
// `*` bleibt im Segment, `**` kreuzt Verzeichnisse. Ein zusaetzlicher Test
// gegen den Basisnamen machte vorher `*` und `**` identisch (`*.mjs` traf
// `sub/gamma.mjs` ueber den Namen). Eingaben ohne Platzhalter bleiben
// abwaertskompatibel Suffixe (`.mjs`), weil bestehende Aufrufe das schicken.
function compileGlob(spec) {
  const text = String(spec || '').trim()
  if (!text) return null
  if (!/[*?]/.test(text)) return (rel, name) => name.endsWith(text)
  let out = ''
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === '*') {
      if (text[i + 1] === '*') {
        i += 1
        if (text[i + 1] === '/') {
          i += 1
          out += '(?:.*/)?'
        } else {
          out += '.*'
        }
      } else {
        out += '[^/]*'
      }
    } else if (ch === '?') {
      out += '[^/]'
    } else {
      out += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    }
  }
  const re = new RegExp(`^${out}$`)
  return (rel) => re.test(rel)
}

function clip(text, max = 20000) {
  return text.length > max ? `${text.slice(0, max)}\n[... gekuerzt, ${text.length} Zeichen]` : text
}

async function resolveWritable(rel, root = ROOT) {
  const { full, lexical, normalized, realNormalized, rootReal } = await resolveSafe(rel, root)
  // Defense in depth: auch ein aufgeloester Pfad darf den Werkzeugkern nicht
  // umschreiben, selbst wenn der Guard davor manipuliert wuerde.
  if (isWriteProtectedPath(normalized) || isWriteProtectedPath(realNormalized)) {
    throw new Error(`Runtime-Datei ist schreibgeschuetzt: ${normalized}`)
  }
  const parent = path.dirname(full)
  // Vor mkdir den naechsten existierenden Vorfahren durch realpath pruefen.
  // Sonst koennte ein neuer Leaf unter einem Symlink ausserhalb des Roots
  // angelegt werden, bevor der Parent-Check greift.
  let existing = parent
  while (true) {
    try {
      const existingReal = await realpath(existing)
      assertWritableReal(existingReal, rootReal)
      break
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      const next = path.dirname(existing)
      if (next === existing) throw new Error('Pfad ausserhalb des Workspaces')
      existing = next
    }
  }
  await mkdir(parent, { recursive: true })
  const parentReal = await realpath(parent)
  assertWritableReal(parentReal, rootReal)
  // Das Blatt selbst pruefen: ein existierender Symlink (auch auf ein Ziel
  // innerhalb des Roots) und ein dangling Symlink sind keine Schreibziele.
  let leaf = null
  try {
    leaf = await lstat(lexical)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (leaf?.isSymbolicLink()) throw new Error('Schreibziel ist ein Symlink')
  if (leaf) {
    const fileReal = await realpath(full)
    assertWritableReal(fileReal, rootReal)
  }
  return { full, normalized }
}

// Der eigentliche Werkzeugkoerper. Oeffentlich ist nur execTool(), das die
// internen Guards (PreToolUse/PostToolUse) fail-closed erzwingt.
async function runTool(name, args = {}, context = {}) {
  if (name === 'factory_tool') {
    const { factoryTool } = await import('./factory-tool.mjs')
    return factoryTool(args, context)
  }
  if (name === 'dispatch_job' || name === 'dispatch_jobs') return dispatchJobs(context, args)
  if (name === 'report_progress') {
    const { reportProgress } = await import('./mission.mjs')
    return reportProgress(context, args)
  }
  if (name === 'read_job_result') {
    const row = get(
      'SELECT id, role, parent_id, state, status, exit, result, result_preview FROM jobs WHERE id = ?',
      String(args.job_id || ''),
    )
    if (!row) throw new Error('Job unbekannt')
    if (!context.jobId) throw new Error('read_job_result braucht einen Parent-Job')
    // Der Stufen-Prompt verweist auf tiefere Ergebnisse des Auftragsbaums.
    // Ein Werkzeug, das sie ablehnt, ist eine Luege im Prompt.
    if (row.parent_id !== context.jobId) {
      let cursor = row.parent_id
      let related = false
      for (let hops = 0; cursor && hops < 32; hops += 1) {
        if (cursor === context.jobId) { related = true; break }
        cursor = get('SELECT parent_id FROM jobs WHERE id = ?', cursor)?.parent_id || null
      }
      if (!related) throw new Error('read_job_result nur fuer Jobs im eigenen Auftragsbaum')
    }
    const text = String(row.result || row.result_preview || '')
    const offset = Math.max(0, Number(args.offset) || 0)
    const limit = Math.min(20000, Math.max(500, Number(args.limit) || 12000))
    const slice = text.slice(offset, offset + limit)
    return {
      jobId: row.id,
      role: row.role,
      state: row.state,
      status: row.status,
      exit: row.exit,
      bytes: Buffer.byteLength(text, 'utf8'),
      chars: text.length,
      offset,
      truncated: offset + limit < text.length,
      text: clip(slice, limit),
    }
  }
  if (name === 'read_session_note') {
    const noteId = String(args.note_id || '').trim()
    if (!noteId) throw new Error('read_session_note braucht eine note_id')
    // Die Session kommt aus dem Job, nicht aus dem Argument: sonst koennte ein
    // Agent fremde Notizen lesen, indem er eine ID behauptet.
    if (!context.jobId) throw new Error('read_session_note braucht einen Job-Kontext')
    const caller = get('SELECT session_id FROM jobs WHERE id = ?', context.jobId)
    if (!caller?.session_id) throw new Error('read_session_note: aufrufender Job hat keine Session')
    const { readSessionNote } = await import('./session-repo.mjs')
    const note = readSessionNote(noteId, { sessionId: caller.session_id })
    const text = String(note.body || '')
    const offset = Math.max(0, Number(args.offset) || 0)
    const limit = Math.min(20000, Math.max(500, Number(args.limit) || 4000))
    const slice = text.slice(offset, offset + limit)
    return {
      noteId: note.id,
      sessionId: note.session_id,
      role: note.role,
      weight: Number(note.weight),
      source: note.source ?? null,
      trust: note.trust ?? null,
      revision: note.revision ?? null,
      archived: Boolean(note.archived_at),
      createdAt: note.created_at,
      bytes: Buffer.byteLength(text, 'utf8'),
      chars: text.length,
      offset,
      truncated: offset + limit < text.length,
      text: clip(slice, limit),
    }
  }
  if (name === 'github_issues' || name === 'github_issue') return (await import('./tools/github.mjs')).runGithubTool(name, args, context)
  if (name === 'write_comparison_artifact') {
    const { writeComparisonArtifact } = await import('./mission/artifact.mjs')
    // Die Job-ID kommt aus dem Kontext, nicht aus dem Argument: ein Modell darf
    // kein Artefakt in einen fremden Job schreiben. Gleiche Regel wie bei
    // `read_session_note`.
    if (!context.jobId) throw new Error('write_comparison_artifact braucht einen Job-Kontext')
    return writeComparisonArtifact({
      jobId: context.jobId,
      role: context.role || '',
      title: args.title,
      body: args.body,
      slug: args.slug,
    })
  }
  if (name === 'shell') return (await import('./shell-tool.mjs')).runShellTool(args, context)
  if (name === 'run_test') return runApprovedTest(args, context)
  if (name === 'release_job') return releaseChild(args, context)
  if (name === 'repair_job') return repairChild(args, context)
  if (name === 'read_file') {
    const { full, normalized } = await resolveSafe(args.path, context.workspaceRoot || ROOT)
    const info = await stat(full)
    if (info.size > 2_000_000) {
      throw new Error('Datei zu gross (max 2 MB); nutze search_code fuer gezielte Treffer oder eine kleinere Datei')
    }
    const text = await readFile(full, 'utf8')
    // Eine leere Datei hat null Zeilen. `''.split(/\r?\n/)` liefert [''] — das
    // war die einzige Stelle, an der `totalLines` log.
    const lines = text === '' ? [] : text.split(/\r?\n/)
    const offset = Math.max(1, Number(args.offset) || 1)
    const limit = Math.min(400, Math.max(1, Number(args.limit) || lines.length))
    const slice = lines.slice(offset - 1, offset - 1 + limit)
    // Stille Kappung war eine Luege im Werkzeug: 400 von 1915 Zeilen sahen wie
    // die ganze Datei aus. `totalLines`, `truncated` und `beyondEnd` sind additiv.
    return {
      path: normalized,
      offset,
      lines: slice.length,
      totalLines: lines.length,
      truncated: offset - 1 + slice.length < lines.length,
      beyondEnd: offset - 1 >= lines.length,
      text: clip(slice.join('\n')),
    }
  }

  if (name === 'list_dir') {
    const { full, normalized } = await resolveSafe(args.path, context.workspaceRoot || ROOT)
    const entries = await readdir(full, { withFileTypes: true })
    const names = entries.map((e) => (e.isDirectory() ? `${e.name}/` : e.name)).sort()
    return {
      path: normalized,
      entries: names.slice(0, 300),
      total: names.length,
      truncated: names.length > 300,
    }
  }

  if (name === 'search_code') {
    const pattern = String(args.pattern || '')
    if (pattern.length < 2) throw new Error('Muster zu kurz')
    let re
    let literalFallback = false
    try {
      re = new RegExp(pattern, 'i')
    } catch {
      // Ein ungueltiges Regex wurde vorher still zum Literal umgedeutet. Jetzt
      // steht im Ergebnis, dass die Suche keine Regex-Semantik hatte.
      literalFallback = true
      re = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
    }
    const matchesGlob = compileGlob(args.glob)
    const root = path.resolve(context.workspaceRoot || ROOT)
    const hits = []
    let scanned = 0
    const walk = async (dir) => {
      if (hits.length >= 80 || scanned > 4000) return
      const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
      for (const e of entries) {
        if (hits.length >= 80 || scanned > 4000) return
        if (e.isSymbolicLink()) continue
        const full = path.join(dir, e.name)
        const rel = path.relative(root, full).split(path.sep).join('/')
        if (isWalkSkipped(rel) || isWalkSkipped(e.name)) continue
        // Kein absoluter Schutz: die Suche laeuft ab dem Arbeitsbaum; ein
        // Baum unter factory/data waere sonst komplett unsichtbar.
        if (isProtectedPath(rel)) continue
        if (e.isDirectory()) {
          await walk(path.join(dir, e.name))
          continue
        }
        if (matchesGlob && !matchesGlob(rel, e.name)) continue
        const info = await stat(path.join(dir, e.name)).catch(() => null)
        if (!info || info.size > 400_000) continue
        scanned += 1
        const text = await readFile(path.join(dir, e.name), 'utf8').catch(() => null)
        if (!text) continue
        for (const [i, line] of text.split(/\r?\n/).entries()) {
          if (re.test(line)) {
            hits.push(`${rel}:${i + 1}: ${line.trim().slice(0, 200)}`)
            if (hits.length >= 80) break
          }
        }
      }
    }
    await walk(root)
    // 80 Treffer waren ein Deckel, den niemand sah. Jetzt steht er im Ergebnis.
    return { pattern, scanned, hits, filesScanned: scanned, literalFallback, truncated: hits.length >= 80 || scanned > 4000 }
  }

  if (name === 'write_file' || name === 'replace_in_file') {
    if (!hasWorkCapability(String(context.role || '').toLowerCase(), context.agentId || null)) {
      throw new Error(`Schreibwerkzeug braucht Work-Fähigkeit (Rolle editor oder Agent in FACTORY_CAPABLE_AGENTS), nicht für ${context.role || 'unbekannt'}`)
    }
    if (context.workspaceReadOnly) throw new Error('Workspace ist read-only; Schreiben ist gesperrt')
    // Der Arbeitsbaum kommt aus dem Auftrag; `..`, absolute Pfade und
    // Symlinks nach draussen enden hier.
    const worktree = guardWriteTarget(context, name, args.path)
    const { full, normalized } = await resolveWritable(args.path, worktree.root)
    if (name === 'write_file') {
      const content = String(args.content ?? '')
      if (Buffer.byteLength(content, 'utf8') > 1_000_000) throw new Error('Datei zu gross (max 1 MB)')
      await writeFile(full, content, 'utf8')
      return { path: normalized, bytes: Buffer.byteLength(content, 'utf8'), written: true }
    }
    const oldString = String(args.oldString ?? '')
    const newString = String(args.newString ?? '')
    if (!oldString) throw new Error('oldString fehlt')
    const current = await readFile(full, 'utf8')
    // Zeilenenden sind kein Inhalt: Der Editor sendet LF-Ausschnitte, ein
    // Windows-Checkout traegt CRLF. Der Abgleich laeuft LF-normalisiert,
    // geschrieben wird in den Zeilenenden der Datei zurueck.
    const crlf = current.includes('\r\n')
    const normCurrent = current.replace(/\r\n/g, '\n')
    const normOld = oldString.replace(/\r\n/g, '\n')
    const normNew = newString.replace(/\r\n/g, '\n')
    const count = normCurrent.split(normOld).length - 1
    if (!count) throw new Error('oldString kommt in der Datei nicht vor')
    if (!args.replaceAll && count > 1) throw new Error(`oldString kommt ${count}x vor; replaceAll oder eindeutigen Text waehlen`)
    let next = args.replaceAll ? normCurrent.split(normOld).join(normNew) : normCurrent.replace(normOld, normNew)
    if (crlf) next = next.replace(/\n/g, '\r\n')
    await writeFile(full, next, 'utf8')
    return { path: normalized, replacements: args.replaceAll ? count : 1, bytes: Buffer.byteLength(next, 'utf8'), written: true }
  }

  throw new Error(`Unbekanntes Werkzeug: ${name}`)
}

// Einmal je Auftrag reicht: der Altbestand ohne Rechteblock bleibt erlaubt,
// aber der Trace soll zeigen, dass hier keine Rechte entschieden haben.
const RIGHTS_ABSENT_TRACED = new Set()

export async function execTool(name, args = {}, context = {}) {
  const pre = await preToolUse({ tool: name, args, context })
  if (!pre.allow) {
    if (WRITE_TOOLS.has(name)) noteWriteDenial(context, name, args?.path, pre.guard || 'hook_denied', pre.reason)
    await trace('hook.deny', {
      guard: pre.guard,
      werkzeug: name,
      role: context.role || null,
      jobId: context.jobId || null,
      missionId: pre.evidence?.missionId || null,
      recht: pre.evidence?.rightsRight || null,
      ziel: args?.path || args?.job_id || '',
      grund: pre.reason,
    })
    throw Object.assign(new Error(`Werkzeug ${name} blockiert (${pre.guard}): ${pre.reason}`), { code: 'hook_denied' })
  }
  if (pre.evidence?.rights === 'absent' && pre.evidence.rightsNote !== 'keine-rechteklasse') {
    const key = `${context.jobId || context.sessionId || 'host'}:${pre.evidence.missionId || '-'}`
    if (!RIGHTS_ABSENT_TRACED.has(key) && RIGHTS_ABSENT_TRACED.size < 500) {
      RIGHTS_ABSENT_TRACED.add(key)
      await trace('hook.rights_absent', {
        werkzeug: name,
        role: context.role || null,
        jobId: context.jobId || null,
        sessionId: context.sessionId || null,
        missionId: pre.evidence.missionId || null,
        grund: pre.evidence.rightsNote || 'ohne-rechteblock',
      })
    }
  }
  // Serverseitige Capability-Pruefung nach den Rollen-Guards: die Guards
  // liefern die spezifischeren Meldungen, diese Schicht prueft die Phase.
  // Dieselbe Aufloesung wie fuer die Tool-Definitionen im Prompt, hier
  // unumgehbar. Die Phase kommt aus der Mission-Stage des Jobs in der DB,
  // nicht aus dem Aufrufkontext des Modells; ohne Mission aus dem Contract.
  const jobRow = context.jobId
    ? get('SELECT contract, mission_id FROM jobs WHERE id = ?', context.jobId)
    : null
  const jobContract = jobRow ? contractOrNull(jobRow.contract) : null
  // Die Mission-Stage ist die tatsaechliche Arbeit; der gespeicherte Contract
  // kann von einem frueheren Versuch stammen und darf die Phase nicht allein
  // bestimmen. Keine Mission -> bisheriges Verhalten (Contract-Status).
  const actualPhase = jobRow ? phaseForJob(jobRow) : null
  const capability = resolveCapabilities({ role: context.role || '', phase: actualPhase || undefined, contract: jobContract, agentId: context.agentId || null })
  if (!capability.tools.includes(name)) {
    if (WRITE_TOOLS.has(name)) noteWriteDenial(context, name, args?.path, 'capability_denied', `Phase ${capability.phase}: ${name} nicht freigegeben`)
    // Genau ein Event pro Ablehnung. Die fruehere Doppelung aus `trace` plus
    // `emitEvent` erzeugte zwei Zeilen fuer denselben blockierten Aufruf und
    // damit zwei UI-Animationen. `trace` schreibt und publiziert jetzt ueber
    // denselben Bus.
    await trace('capability.denied', {
      tool: name,
      werkzeug: name,
      role: capability.role || null,
      phase: capability.phase,
      jobId: context.jobId || null,
      contractVersion: capability.contractVersion,
      erlaubt: capability.tools,
    })
    throw Object.assign(
      new Error(`Werkzeug ${name} ist fuer Rolle ${capability.role || '-'} in Phase ${capability.phase} nicht freigegeben (${capability.reason})`),
      { code: 'capability_denied', phase: capability.phase, capabilities: capability.tools },
    )
  }
  try {
    const result = await runTool(name, args, context)
    const post = await postToolUse({ tool: name, args, context, ok: true })
    if (post.violations.length) {
      await trace('hook.violation', {
        werkzeug: name,
        role: context.role || null,
        jobId: context.jobId || null,
        grund: post.violations.map((item) => item.reason).join('; '),
      })
    }
    return result
  } catch (error) {
    await postToolUse({ tool: name, args, context, ok: false, error })
    throw error
  }
}
