// Interne Guards der Factory. Kein IDE-Hook und keine Alt-Runtime: jeder
// Modellwerkzeug-Aufruf laeuft durch diese Schicht, bevor er Dateien, Jobs oder
// Freigaben beruehrt. Ein Guard-Fehler ist ein Deny (fail-closed), kein
// stilles Weiterlaufen. Die Evidenz landet im normalen Trace; der optionale
// IDE-Adapter schreibt zusaetzlich nach factory/state/hooks.jsonl.
import path from 'node:path'; import { isProtectedPath, isWriteProtectedPath, normalizeRelative } from './paths.mjs'
import { factoryWorktreeGuard } from './write-guard.mjs'
import { MANAGER_ROLES, RELEASE_SCOPES, WRITE_ROLES } from './domain/hierarchy.mjs'
import { hasWorkCapability } from './capabilities.mjs'
import { RIGHT_PRIORITY, PATH_SCOPED_RIGHTS, decisiveRight, parseRightPaths, pathInAreas, rightClassOf } from './mission/tool-rights.mjs'
import { parsePreflight } from './mission/preflight.mjs'
import { SHELL_TOOLS, shellDenialReason } from './shell-policy.mjs'

export const READ_TOOLS = new Set(['read_file', 'list_dir', 'search_code', 'github_issues', 'github_issue']); export const WRITE_TOOLS = new Set(['write_file', 'replace_in_file'])
// report_progress und read_job_result gehoeren zur Managerrolle: ein Manager
// berichtet dem Nutzer und liest das vollstaendige Kind-Ergebnis, auch wenn es
// nicht in sein Prompt-Budget gepasst hat.
export const MANAGER_TOOLS = new Set(['dispatch_job', 'dispatch_jobs', 'release_job', 'repair_job', 'report_progress', 'read_job_result'])
// Der Falsifizierer (`evil-twin`/Lillith) ist eine eigene Ebene in
// `domain/hierarchy.mjs` und damit Teil von MANAGER_ROLES: er muss offene
// Punkte zurueckschicken koennen. Eine zweite Werkzeugliste waere eine zweite
// Wahrheit ueber dieselbe Frage.
export const TEST_TOOLS = new Set(['run_test'])
// Factory_tool ist die interne Fassade; Manager duerfen sie aufrufen, aber ein
// Terminalbefehl darin braucht eine persistierte Nutzerfreigabe.
export const FACTORY_TOOLS = new Set(['factory_tool'])
// Nachlesen verdraengter Notizen ist Lesen, nicht Fuehren: jede Rolle darf es,
// die Session-Grenze prueft der Handler.
export const READ_SESSION_TOOLS = new Set(['read_session_note'])
// Das Vergleichsartefakt der Falsifizierung ist ein Schreibziel ohne
// `write`-Recht: nur die Rollen aus `ARTIFACT_ROLES` erhalten es, und der
// Handler begrenzt Pfad und Groesse. Ein unbekanntes Werkzeug waere ein Deny
// fuer die Rolle, die es braucht.
export const ARTIFACT_TOOLS = new Set(['write_comparison_artifact'])
export const KNOWN_TOOLS = new Set([...READ_TOOLS, ...WRITE_TOOLS, ...MANAGER_TOOLS, ...TEST_TOOLS, ...SHELL_TOOLS, ...READ_SESSION_TOOLS, ...ARTIFACT_TOOLS, ...FACTORY_TOOLS])
// search_code ist bewusst pfadlos: der rekursive Walker prueft die
// geschuetzten Pfade selbst. Nur Werkzeuge mit einem konkreten Ziel brauchen
// die Pfadgrenze.
const PATH_TOOLS = new Set(['read_file', 'list_dir', 'write_file', 'replace_in_file'])
// Der optionale IDE-Adapter meldet sich als Rolle `host` UND mit
// hostAdapter: true. Eine Daemon-Rolle namens `host` kann damit nicht
// schreiben; die Schreibmenge selbst kommt aus domain/hierarchy.mjs.
function allow() {
  return { allow: true }
}
function deny(reason) {
  return { allow: false, reason }
}

function inside(root, full) {
  const rel = path.relative(root, full)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

function toolPath(args = {}) {
  return normalizeRelative(args.path ?? args.file_path ?? args.notebook_path ?? '')
}

// --- Rechte-Preflight als Grenze -----------------------------------------
// Der Preflight schreibt die Rechte als Fakt in den Prompt und als Zeile in
// `mission_rights`. Bis hierher war das eine Ermahnung: ein Modell, das seinen
// Rechteblock ignorierte, lief weiter. Dieser Guard liest dieselben Zeilen bei
// jedem Aufruf neu und entscheidet.
//
// Fail-closed heisst hier: existiert ein Rechteblock, dann braucht das Werkzeug
// eine erlaubte Zeile fuer seine Klasse und — bei schreibenden Klassen — einen
// Pfad im erlaubten Bereich. Altbestand ohne Rechteblock bleibt beim heutigen
// Verhalten und wird als `rights_absent` markiert, statt still erlaubt oder
// pauschal gesperrt zu werden.
//
// Die DB wird erst beim ersten Bedarf geladen: der IDE-Adapter (Rolle `host`)
// hat keinen Auftrag und darf fuer eine Dateipruefung kein Schema anlegen.
let rightsDbModule = null
async function rightsDb() {
  if (!rightsDbModule) rightsDbModule = await import('./db.mjs')
  return rightsDbModule
}

/**
 * Entscheidet ein Werkzeug gegen den Rechteblock seines Auftrags.
 * Rueckgabe: { state: 'allow' | 'absent' | 'deny', ... }.
 */
async function rightsVerdict({ tool, args = {}, context = {} } = {}) {
  const right = rightClassOf(tool)
  if (!right) return { state: 'absent', note: 'keine-rechteklasse' }
  const role = String(context.role || '').toLowerCase()
  if (role === 'host' && context.hostAdapter === true) return { state: 'absent', note: 'host-adapter' }
  let missionId = String(context.missionId || '').trim()
  const jobId = String(context.jobId || '').trim()
  if (!missionId && !jobId) return { state: 'absent', note: 'kein-auftrag' }
  let db
  try {
    db = await rightsDb()
  } catch (error) {
    return { state: 'absent', note: 'db-nicht-lesbar', error: String(error?.message || error) }
  }
  if (!missionId) {
    const job = db.get('SELECT mission_id FROM jobs WHERE id = ?', jobId)
    if (!job) return { state: 'absent', note: 'job-unbekannt', jobId }
    missionId = String(job.mission_id || '').trim()
    if (!missionId) return { state: 'absent', note: 'job-ohne-mission', jobId }
  }
  const mission = db.get('SELECT rights FROM missions WHERE id = ?', missionId)
  if (!mission) {
    // Ein Job zeigt auf eine Mission, die es nicht gibt: die Bindung ist
    // unklar, und eine unklare Bindung ist keine Erlaubnis.
    return { state: 'deny', reason: `Rechte unklar: Mission ${missionId} fehlt (Job ${jobId || '-'})`, missionId, jobId }
  }
  const rows = db.all(
    'SELECT tool, paths, status, reason, source, updated_at, created_at FROM mission_rights WHERE mission_id = ? ORDER BY rowid ASC',
    missionId,
  )
  const block = parsePreflight(mission.rights)
  const blockEntries = block
    ? [
        ...(Array.isArray(block.allowed) ? block.allowed : []).map((entry) => ({ ...entry, status: 'granted' })),
        ...(Array.isArray(block.pending) ? block.pending : []).map((entry) => ({ ...entry, status: 'pending' })),
        ...(Array.isArray(block.denied) ? block.denied : []).map((entry) => ({ ...entry, status: 'denied' })),
      ]
    : []
  if (!rows.length && !blockEntries.length) {
    // Altbestand: kein Rechteblock, heutiges Verhalten. Sichtbar als
    // `rights_absent`, nicht als stilles Ja.
    return { state: 'absent', note: 'ohne-rechteblock', missionId, jobId }
  }
  const decided = decisiveRight(rows, right)
  let entry
  if (decided) {
    entry = {
      status: decided.status,
      paths: parseRightPaths(decided.paths),
      reason: String(decided.reason || ''),
      source: 'ablage',
    }
  } else {
    const fromBlock = blockEntries
      .filter((item) => item.tool === right)
      .sort((a, b) => (RIGHT_PRIORITY[b.status] || 0) - (RIGHT_PRIORITY[a.status] || 0))[0]
    if (!fromBlock) {
      return { state: 'deny', reason: `Recht ${right} fehlt im Rechteblock der Mission ${missionId}`, right, missionId, jobId }
    }
    entry = {
      status: fromBlock.status,
      paths: Array.isArray(fromBlock.paths) ? fromBlock.paths : [],
      reason: String(fromBlock.reason || ''),
      source: 'prompt-block',
    }
  }
  if (entry.status === 'granted') {
    if (PATH_SCOPED_RIGHTS.has(right)) {
      // Das Recht nennt einen Pfad relativ zum Workspace. Ein Modell darf auch
      // absolut schreiben — im echten Lauf schrieb der Editor
      // `c:\windows\temp\af-live-work\notiz.md`, das Recht nennt `notiz.md`, und
      // derselbe Pfad galt als fremd. Beide Formen werden hier auf denselben
      // relativen Pfad gebracht; was ausserhalb liegt, bleibt ausserhalb.
      const rawRel = toolPath(args)
      const root = path.resolve(context.workspaceRoot || process.cwd())
      const rel = rawRel ? path.relative(root, path.resolve(root, rawRel)).split(path.sep).join('/') : ''
      // Die Shell hat keinen Einzelpfad: ihr cwd ist der Bereich, nicht ein
      // Einzelpfad. Ohne diese Zeile faellt rel === '' durch und das Recht
      // waere fuer `shell` wirkungslos, obwohl es in Klasse `write` steht.
      const shellRel = tool === 'shell'
        ? path.relative(root, path.resolve(root, String(args?.cwd || '.'))).split(path.sep).join('/')
        : ''
      if (!entry.paths.length) {
        return { state: 'deny', right, missionId, jobId,
          reason: `Recht ${right} ohne Pfadbereich: ${tool} braucht einen erlaubten Pfad (Quelle: ${entry.source})` }
      }
      if (rel && !pathInAreas(rel, entry.paths)) {
        return { state: 'deny', right, missionId, jobId,
          reason: `${rel} liegt ausserhalb des Rechts ${right} (${entry.paths.join(', ')})` }
      }
      if (tool === 'shell' && shellRel && !pathInAreas(shellRel, entry.paths)) {
        return { state: 'deny', right, missionId, jobId,
          reason: `cwd ${shellRel} liegt ausserhalb des Rechts ${right} (${entry.paths.join(', ')})` }
      }
    }
    return { state: 'allow', right, paths: entry.paths, source: entry.source, missionId, jobId }
  }
  if (entry.status === 'pending') {
    return {
      state: 'deny',
      right,
      missionId,
      jobId,
      reason: `Recht ${right} ist offen und gilt im Lauf als nicht erlaubt: ${entry.reason || 'Freigabe fehlt'}`,
    }
  }
  if (entry.status === 'revoked') {
    return {
      state: 'deny',
      right,
      missionId,
      jobId,
      reason: `Recht ${right} wurde widerrufen${entry.reason ? `: ${entry.reason}` : ''}`,
    }
  }
  return {
    state: 'deny',
    right,
    missionId,
    jobId,
    reason: `Recht ${right} ist gesperrt: ${entry.reason || 'ohne Grund'}`,
  }
}

// Schreibberechtigung: Rolle oder tatsaechliche Agenten-Identitaet.
// Eine zweite, nur rollenbasierte Probefrage waere eine zweite Wahrheit ueber
// dieselbe Berechtigung und liess Werkzeuge verweigern, die angeboten werden.
function canWrite(role, context = {}) {
  if (WRITE_ROLES.has(role)) return true
  if (role === 'host' && context.hostAdapter === true) return true
  return hasWorkCapability(role, context.agentId)
}

const PRE_GUARDS = [
  {
    name: 'rolle-werkzeug',
    check({ tool, args = {}, context = {} }) {
      const role = String(context.role || '').toLowerCase()
      if (!KNOWN_TOOLS.has(tool)) return deny(`unbekanntes Werkzeug: ${tool}`)
      if (!role) return deny('Rolle fehlt; ohne Rolle gibt es kein Werkzeug')
      // Schreibberechtigung kommt aus der Rolle oder aus der tatsaechlichen
      // Agenten-Identitaet (Work-Capability). Beides muss dasselbe Kriterium
      // sein, sonst wird ein Werkzeug angeboten und im Gate verdeckt verweigert.
      const mayWrite = canWrite(role, context)
      if (WRITE_TOOLS.has(tool) && !mayWrite) {
        return deny(`Schreibwerkzeug ohne Berechtigung fuer ${role} (Rolle oder Agenten-Identitaet)`)
      }
      if (TEST_TOOLS.has(tool) && role !== 'test-agent') {
        return deny(`run_test nur fuer test-agent, nicht fuer ${role}`)
      }
      const shellDenial = shellDenialReason(tool, context, args); if (shellDenial) return deny(shellDenial)
      if ((MANAGER_TOOLS.has(tool) || FACTORY_TOOLS.has(tool)) && !MANAGER_ROLES.has(role)) {
        return deny(`${tool} nur fuer Managerrollen, nicht fuer ${role}`)
      }
      return allow()
    },
  },
  // Fail-closed: ohne Fabrik-Arbeitsbaum gibt es kein Schreiben.
  factoryWorktreeGuard({ allow, deny, toolPath, isWriteTool: (tool) => WRITE_TOOLS.has(tool) }),
  {
    name: 'pfad-grenze',
    check({ tool, args = {}, context = {} }) {
      if (!PATH_TOOLS.has(tool)) return allow()
      const rel = toolPath(args)
      if (!rel) return deny('Pfad fehlt')
      const root = path.resolve(context.workspaceRoot || process.cwd())
      const lexical = path.resolve(root, rel)
      if (!inside(root, lexical)) return deny(`Pfad ausserhalb des Workspaces: ${rel}`)
      // Der aufgeloeste Pfad ist die Wahrheit: `./`, `..` und absolute Pfade
      // duerfen den Runtime-Schutz nicht umgehen.
      const normalized = path.relative(root, lexical).split(path.sep).join('/')
      if (isProtectedPath(normalized)) return deny(`Pfad ist gesperrt: ${normalized}`)
      if (WRITE_TOOLS.has(tool)) {
        if (context.workspaceReadOnly) return deny('Workspace ist read-only')
        const role = String(context.role || '').toLowerCase()
        const hostAdapter = role === 'host' && context.hostAdapter === true
        if (!hostAdapter && isWriteProtectedPath(normalized)) {
          return deny(`Runtime-Datei ist schreibgeschuetzt: ${normalized}`)
        }
      }
      return allow()
    },
  },
  {
    name: 'schreibfreigabe',
    async check(event = {}) {
      const { tool, context = {} } = event
      if (!WRITE_TOOLS.has(tool)) return allow()
      // Der Host-Adapter ist keine Daemon-Rolle und hat keinen Job-Kontext.
      const role = String(context.role || '').toLowerCase()
      if (role === 'host' && context.hostAdapter === true) return allow()
      // Gleiches Kriterium wie im Werkzeug-Gate: Rolle oder Work-Capability.
      if (!canWrite(role, context)) return allow() // Rolle/Identitaet sperrt bereits
      // Eine Work-Capability ist selbst die Freigabe: Wer sie traegt, darf
      // schreiben, ohne einen zusätzlichen release_job-Schritt. Der alte
      // Fixpoint "nur editor" widersprach dem Angebot und verweigerte das
      // Schreiben, das das Modell sehen konnte.
      if (!WRITE_ROLES.has(role)) return allow()
      const approvals = Array.isArray(context.approvals) ? context.approvals : []
      if (approvals.includes('edit')) return allow()
      // Die Mission hat die Schreibentscheidung vor dem Lauf getroffen: mit Pfad,
      // ohne Modell. Dieses Recht fuer genau diesen Pfad ist die Freigabe. Ein
      // Manager, der sie erst weiterreichen muss, ist ein Flaschenhals: im echten
      // Lauf (mission-mxi9xbcy-13236b) rief der Teamlead stattdessen
      // `factory_tool`, der Editor wurde gesperrt und meldete trotzdem
      // "complete". Rolle, Pfadgrenze und Lesesperren bleiben unberuehrt — sie
      // stehen vor diesem Guard.
      const verdict = await rightsVerdict(event)
      if (verdict.state === 'allow' && verdict.right === 'write') return allow()
      // Ein Recht, das den Pfad nicht deckt, nennt den Grund — nicht die
      // allgemeine Erinnerung an `release_job`.
      if (verdict.state === 'deny' && verdict.right === 'write') return deny(verdict.reason)
      // Kein Rechteblock (Altbestand oder Auftrag ohne Mission): die
      // Work-Faehigkeit selbst ist die Freigabe. Sonst wuerde ein gelisteter
      // Agent angeboten bekommen, was der Guard verdeckt verweigert — und
      // der Editor ohne Mission koennte ueberhaupt nicht schreiben.
      if (verdict.state === 'absent') return allow()
      return deny('Schreibfreigabe edit fehlt: erst release_job mit scope "edit" (nur editor), dann schreiben')
    },
  },
  {
    name: 'freigabe-scope',
    check({ tool, args = {} }) {
      if (tool !== 'release_job') return allow()
      const scope = String(args.scope || 'test-exec').trim()
      if (!RELEASE_SCOPES.has(scope)) return deny(`Freigabe-Scope nicht erlaubt: ${scope}`)
      return allow()
    },
  },
  // Zuletzt: bestehende Deny-Gruende dieser Datei bleiben die ersten und damit
  // die erklaerenden. Ein Recht ist eine Freigabe, keine Aufhebung von Rolle
  // oder Pfadgrenze — es kommt nach ihnen. Die `edit`-Freigabe ist die eine
  // Ausnahme: sie ist dieselbe Entscheidung wie das Missionsrecht (welche Datei
  // darf dieser Lauf schreiben) und wird fuer den gedeckten Pfad dort getroffen,
  // vor dem Lauf, ohne Modell.
  {
    name: 'rechte-preflight',
    async check(event = {}) {
      const verdict = await rightsVerdict(event)
      if (verdict.state === 'allow') {
        return { allow: true, rights: 'granted', rightsRight: verdict.right, missionId: verdict.missionId || null }
      }
      if (verdict.state === 'absent') {
        return {
          allow: true,
          rights: 'absent',
          rightsNote: verdict.note || 'ohne-rechteblock',
          missionId: verdict.missionId || null,
        }
      }
      return {
        allow: false,
        reason: verdict.reason,
        rights: 'deny',
        rightsRight: verdict.right || '',
        missionId: verdict.missionId || null,
      }
    },
  },
]

const POST_GUARDS = [
  {
    name: 'schreibziel-nachpruefung',
    check({ tool, args = {}, context = {}, ok }) {
      if (!ok || !WRITE_TOOLS.has(tool)) return allow()
      const rel = toolPath(args)
      if (!rel) return deny('Schreibziel fehlt')
      const root = path.resolve(context.workspaceRoot || process.cwd())
      const normalized = path.relative(root, path.resolve(root, rel)).split(path.sep).join('/')
      if (isProtectedPath(normalized)) return deny(`Schreibziel ist gesperrt: ${normalized}`)
      const role = String(context.role || '').toLowerCase()
      const hostAdapter = role === 'host' && context.hostAdapter === true
      if (!hostAdapter && isWriteProtectedPath(normalized)) {
        return deny(`Schreibziel ist eine Runtime-Datei: ${normalized}`)
      }
      return allow()
    },
  },
]

async function runGuards(guards, event) {
  const decisions = []
  // Evidenz der Rechte-Schicht bis zum ersten Deny. `rights: 'absent'` ist die
  // Marke fuer Altbestand ohne Preflight; `execTool` protokolliert sie einmal
  // je Auftrag als `hook.rights_absent`.
  const evidence = {}
  for (const guard of guards) {
    let result
    try {
      result = await guard.check(event)
    } catch (error) {
      // Fail-closed: ein werfender Guard darf kein Werkzeug durchlassen.
      result = deny(`Guard ${guard.name} fehler: ${error.message}`)
    }
    if (result.rights) {
      evidence.rights = result.rights
      if (result.rightsNote) evidence.rightsNote = result.rightsNote
      if (result.rightsRight) evidence.rightsRight = result.rightsRight
    }
    if (result.missionId) evidence.missionId = result.missionId
    decisions.push({ guard: guard.name, allow: result.allow, reason: result.reason || null })
    if (!result.allow) {
      return { allow: false, guard: guard.name, reason: result.reason, decisions, evidence }
    }
  }
  return { allow: true, decisions, evidence }
}

export async function preToolUse(event = {}) {
  return runGuards(PRE_GUARDS, event)
}

export async function postToolUse(event = {}) {
  const verdict = await runGuards(POST_GUARDS, event)
  return { ...verdict, violations: verdict.allow ? [] : [verdict] }
}

// Terminal-Grenze fuer den IDE-Adapter: Veroeffentlichen nur mit explizitem
// Release-GO. Der Daemon selbst ruft Git ausschliesslich im Release-Service.
//
// Der Filter liest nicht den rohen String, sondern das, was die Shell aus dem
// String macht: `g""it push` ist fuer einen Zeichenvergleich kein Git, fuer
// `/bin/sh -lc` aber genau `git push`. Die Aufloesung steht direkt darunter;
// hier bleibt nur die Frage, ob ein aufgeloestes Wort Git oder `gh` ist.
const OPERATOR_CHARS = new Set([';', '&', '|', '(', ')'])

/**
 * Zerlegt eine Shell-Zeile in Woerter und Operatoren, so wie die Shell sie
 * sieht: Anfuehrungszeichen (einfach, doppelt) entfernt, Backslash aufgeloest,
 * Zeilenfortsetzung zusammengezogen, `$IFS`/`${IFS}` als Feldschluss. Jeder
 * Eintrag ist `{ type: 'word' | 'op', value }`. Kein Ersatz fuer die Shell:
 * Parameter-, Kommando- und Arithmetiksubstitution loest diese Funktion nicht
 * auf, sie bleibt bei allem Unklaren konservativ.
 */
export function shellWords(command) {
  const text = String(command ?? '')
  const tokens = []
  let word = ''
  let open = false
  let quote = ''
  const flush = () => {
    if (!open) return
    tokens.push({ type: 'word', value: word })
    word = ''
    open = false
  }

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]

    if (quote === "'") {
      if (ch === "'") quote = ''
      else word += ch
      continue
    }

    if (quote === '"') {
      if (ch === '"') {
        quote = ''
        continue
      }
      if (ch === '\\') {
        const next = text[i + 1]
        // In doppelten Anfuehrungszeichen verliert der Backslash nur vor
        // $ ` " \ und Zeilenende seine Bedeutung.
        if (next === undefined) {
          word += ch
          continue
        }
        if (next === '\n') {
          i += 1
          continue
        }
        if ('$`"\\'.includes(next)) {
          word += next
          i += 1
          continue
        }
        word += ch
        continue
      }
      word += ch
      continue
    }

    if (ch === '\\') {
      const next = text[i + 1]
      // Backslash am Zeilenende ist eine Zeilenfortsetzung: beide Zeichen
      // verschwinden, das Wort waechst zusammen.
      if (next === '\n') {
        i += 1
        continue
      }
      if (next === undefined) {
        word += ch
        open = true
        continue
      }
      word += next
      open = true
      i += 1
      continue
    }

    if (ch === "'" || ch === '"') {
      quote = ch
      open = true
      continue
    }

    // $IFS und ${IFS} sind der Feldtrenner der Shell, kein Text.
    if (ch === '$' && (text.startsWith('${IFS}', i) || text.startsWith('$IFS', i))) {
      flush()
      i += text.startsWith('${IFS}', i) ? 5 : 3
      continue
    }

    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      flush()
      continue
    }

    if (OPERATOR_CHARS.has(ch)) {
      flush()
      let op = ch
      while (text[i + 1] === ch) {
        op += ch
        i += 1
      }
      tokens.push({ type: 'op', value: op })
      continue
    }

    word += ch
    open = true
  }

  flush()
  return tokens
}

/**
 * Die Befehle einer Zeile: jeder Operator (`;`, `;;`, `&`, `&&`, `|`, `||`,
 * Klammern) beginnt einen neuen Abschnitt. Ein Abschnitt ist eine Wortliste.
 */
export function shellSegments(command) {
  const segments = []
  let current = []
  for (const token of shellWords(command)) {
    if (token.type === 'op') {
      segments.push(current)
      current = []
      continue
    }
    current.push(token.value)
  }
  segments.push(current)
  return segments
}

const PUBLISH_SUBCOMMANDS = new Set(['push', 'commit', 'merge'])
const SHELL_NAMES = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'ash', 'busybox'])
// Ein Skript in einem Skript ist endlich tief. Mehr als vier Verpackungen
// (`sudo sh -c "sh -c ..."`) sind kein Befehl mehr, sondern ein Spiel.
const MAX_SHELL_DEPTH = 4

function programName(word) {
  // Eine Kommandosubstitution im Wort loest die Shell vor dem Start auf:
  // `git$(echo) push` ist `git push`. Fuer den Namensvergleich faellt sie weg.
  const bare = String(word ?? '').replace(/\$\([^)]*\)|`[^`]*`/g, '')
  const base = bare.split(/[\\/]/).pop() || ''
  return base.toLowerCase().replace(/\.exe$/, '')
}

// Kommandosubstitution laeuft vor dem Befehl, der sie enthaelt: `$(git push)`
// ist ein Publish, auch wenn das erste Wort `echo` heisst.
function substitutionsOf(text) {
  const source = String(text ?? '')
  const found = []
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === '`') {
      const end = source.indexOf('`', i + 1)
      if (end > i) {
        found.push(source.slice(i + 1, end))
        i = end
      }
      continue
    }
    if (source[i] === '$' && source[i + 1] === '(') {
      let depth = 0
      for (let j = i + 1; j < source.length; j += 1) {
        if (source[j] === '(') depth += 1
        else if (source[j] === ')') {
          depth -= 1
          if (depth === 0) {
            found.push(source.slice(i + 2, j))
            i = j
            break
          }
        }
      }
    }
  }
  return found
}

function verbOfSegment(words, depth) {
  if (!words.length) return ''
  const names = words.map(programName)

  // `git\ push` ist fuer die Shell ein Programm namens `git push` und damit
  // kein Publish. Der Filter hat es vorher gesperrt, und ein Filter, der
  // ploetzlich mehr durchlaesst als gestern, ist keine Verbesserung. Gesperrt
  // bleibt nur die Kommandoposition: `echo "git push"` ist Text, kein Befehl.
  const commandWord = words[0].trim().split(/\s+/)
  if (commandWord.length > 1 && programName(commandWord[0]) === 'git') {
    const glued = commandWord.slice(1).map((part) => part.toLowerCase())
      .find((part) => PUBLISH_SUBCOMMANDS.has(part))
    if (glued) return glued
  }

  // `git -c user.name=x push` ist derselbe Veroeffentlichungsbefehl wie
  // `git push`; `sudo git push` und `env git push` ebenso.
  const gitAt = names.indexOf('git')
  if (gitAt >= 0) {
    const verb = words.slice(gitAt + 1).map((word) => word.toLowerCase())
      .find((word) => PUBLISH_SUBCOMMANDS.has(word))
    if (verb) return verb
  }

  const ghAt = names.indexOf('gh')
  if (ghAt >= 0) {
    const args = words.slice(ghAt + 1).map((word) => word.toLowerCase())
    if (args.includes('pr') && (args.includes('create') || args.includes('merge'))) return 'pr'
  }

  if (depth >= MAX_SHELL_DEPTH) return ''

  // `sh -c '...'`, `bash -lc "..."`: der Skripttext ist ausfuehrbarer Text.
  // Ihn als Argument zu behandeln waere die Luecke, die der Filter schliessen
  // soll.
  if (SHELL_NAMES.has(names[0])) {
    const flag = words.findIndex((word, index) => index > 0 && /^-[a-z]*c[a-z]*$/i.test(word))
    if (flag > 0 && words[flag + 1] !== undefined) {
      const nested = publishVerbOf(words[flag + 1], depth + 1)
      if (nested) return nested
    }
  }

  if (names[0] === 'eval') {
    const nested = publishVerbOf(words.slice(1).join(' '), depth + 1)
    if (nested) return nested
  }

  return ''
}

function publishVerbOf(text, depth = 0) {
  if (depth > MAX_SHELL_DEPTH) return ''
  for (const segment of shellSegments(text)) {
    const verb = verbOfSegment(segment, depth)
    if (verb) return verb
  }
  for (const inner of substitutionsOf(text)) {
    const verb = publishVerbOf(inner, depth + 1)
    if (verb) return verb
  }
  return ''
}

/**
 * Das Veroeffentlichungsverb eines Befehls, oder `''`. Geprueft werden die
 * Woerter, die die Shell bildet — nicht der Text, den jemand getippt hat.
 */
export function gitPublishVerb(command) {
  return publishVerbOf(String(command || ''))
}
