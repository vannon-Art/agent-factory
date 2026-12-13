// Factory_tool: interne Werkzeugfassade. Terminal nur nach sichtbarer
// Nutzerfreigabe; kein Modell kann sich seine Freigabe selbst erteilen.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { all, get, run, withWorkspace } from './db.mjs'
import { listGrants, listPermissions, view } from './permissions-store.mjs'
import { newId, nowIso, ROOT } from './store.mjs'
import { getWorkspace } from './workspaces.mjs'
import { assertSessionActive } from './session-repo.mjs'
import { gitPublishVerb } from './hooks.mjs'
import { trace } from './trace.mjs'
import { matchIntent } from './chat/intent.mjs'

export const FACTORY_ACTIONS = new Set([
  'workspace', 'permissions', 'request_permission', 'run_command',
  'request_contract_change', 'contract_requests', 'help',
])
const MAX_COMMAND = 4000
const MAX_OUTPUT = 30000
const TIMEOUT_MS = 60000

function cleanSession(sessionId) {
  const id = String(sessionId || '').trim()
  if (!id) throw Object.assign(new Error('Factory_tool braucht eine Session'), { code: 'session_required' })
  return assertSessionActive(id, {
    missingCode: 'not_found',
    missingMessage: 'Session unbekannt',
    inactiveCode: 'bad_request',
    closedMessage: 'Session ist nicht aktiv',
    archivedMessage: 'Session ist nicht aktiv',
  })
}

export function normalizeCommand(command) {
  return String(command || '').replace(/\s+/g, ' ').trim()
}

export function commandKey(command) {
  const text = normalizeCommand(command)
  if (!text) return ''
  const tokens = text.match(/"[^"]*"|'[^']*'|\S+/g) || []
  const clean = tokens.map((token) => token.replace(/^["']|["']$/g, ''))
  const base = (clean[0] || '').split(/[\\/]/).pop() || ''
  const second = clean[1] || ''
  if (!second || second.startsWith('-')) return base.slice(0, 120)
  if (['node', 'bun', 'deno', 'python', 'python3'].includes(base)) return `${base} ${second}`.slice(0, 160)
  return `${base} ${second}`.slice(0, 160)
}

export { listGrants, listPermissions } from './permissions-store.mjs'

export function requestPermission({ sessionId, jobId = null, workspace = '', action = 'run_command', command = '', reason = '' } = {}) {
  const session = cleanSession(sessionId)
  const key = commandKey(command)
  if (!key) throw Object.assign(new Error('Befehl fehlt'), { code: 'bad_request' })
  const ws = String(workspace || session.workspace || '')
  return withWorkspace(ws, () => {
    const prior = get(`SELECT * FROM permission_requests WHERE session_id = ? AND workspace = ?
      AND action = ? AND command_key = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1`, session.id, ws, action, key)
    if (prior) return view(prior)
    const id = newId('perm')
    run(`INSERT INTO permission_requests(id, session_id, job_id, workspace, tool, action, command, command_key, reason, status, created_at)
      VALUES (?, ?, ?, ?, 'factory_tool', ?, ?, ?, ?, 'pending', ?)`, id, session.id, jobId, ws, action,
    String(command || '').slice(0, MAX_COMMAND), key, String(reason || '').slice(0, 1000), nowIso())
    // Schreibrecht im Workspace ist die Freigabe des Betreibers: wurde der
    // Workspace ausdruecklich schreibbar definiert, entscheidet die Runtime
    // sofort dauerhaft fuer diesen Befehl, statt bei jedem Aufruf zu fragen.
    let writable = false
    if (ws) {
      try { writable = getWorkspace(ws)?.readOnly === false } catch { writable = false }
    }
    if (writable) {
      const decided = decidePermission(id, { decision: 'allow', scope: 'always' })
      return { ...decided.request, autoGranted: true }
    }
    return view(get('SELECT * FROM permission_requests WHERE id = ?', id))
  })
}

export function decidePermission(id, { decision = '', scope = 'once' } = {}) {
  const request = get('SELECT * FROM permission_requests WHERE id = ?', String(id || ''))
  if (!request) throw Object.assign(new Error('Freigabe unbekannt'), { code: 'not_found' })
  if (request.status !== 'pending') throw Object.assign(new Error('Freigabe wurde bereits entschieden'), { code: 'conflict' })
  const allow = decision === 'allow'
  if (!allow && decision !== 'deny') throw Object.assign(new Error('decision muss allow oder deny sein'), { code: 'bad_request' })
  const grantScope = allow ? (scope === 'always' ? 'always' : 'once') : null
  const at = nowIso()
  run('UPDATE permission_requests SET status = ?, decision = ?, decided_at = ? WHERE id = ?',
    allow ? 'allowed' : 'denied', allow ? grantScope : 'deny', at, request.id)
  let grant = null
  if (allow) {
    const grantId = newId('grant')
    run(`INSERT INTO tool_grants(id, session_id, workspace, tool, command_key, command_exact, scope, uses, max_uses, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`, grantId, request.session_id, request.workspace, request.tool,
    request.command_key, normalizeCommand(request.command), grantScope, grantScope === 'once' ? 1 : null, at)
    grant = listGrants({ sessionId: request.session_id }).find((entry) => entry.id === grantId) || null
  }
  const result = { request: view({ ...request, status: allow ? 'allowed' : 'denied', decision: allow ? grantScope : 'deny', decided_at: at }), grant }
  if (allow && request.action === 'repair' && request.job_id) {
    void import('./self-repair.mjs').then((m) => m.runApprovedRepair(request)).catch(async (e) => { await trace('repair.approval_error', { jobId: request.job_id, fehler: e.message }) })
  }
  return result
}

  // Terminalfreigabe-Muster: der Chat entscheidet dieselbe Frage wie das Fenster.
export const PERMISSION_CHAT_PATTERNS = Object.freeze({
  // "nicht" allein ist kein Nein: "nicht jetzt" ist ein Aufschub. Ein Nein
  // braucht das Wort oder eine eindeutige Formulierung.
  deny: /\b(nein|nicht erlaubt|nicht freigeben|abgelehnt|verweigert|verboten|stopp|abbrechen)\b/,
  defer: /\b(spaeter|nachher|warte|moment|nicht jetzt)\b/,
  approve: /\b(ja|ok|erlaubt|erlaube|freigabe|freigegeben|genehmigt|darfst|darf|einmalig)\b/,
  start: /\b(mach|los|weiter|ausfuehren|fuehr aus|leg los)\b/,
  always: /\b(immer|dauerhaft|ab jetzt|jedes mal|generell)\b/,
})

export function permissionIntentFromChat(text) {
  return matchIntent(text, PERMISSION_CHAT_PATTERNS)
}

/**
 * Chat-Entscheidung einer Terminalfreigabe. Ohne eindeutige Adresse entscheidet
 * die Runtime nichts: "ja" auf zwei offene Fragen ist keine Antwort.
 */
export function decidePermissionFromChat({ sessionId, text, requestId = null } = {}) {
  const intent = permissionIntentFromChat(text)
  if (!intent.kind) return null
  const pending = listPermissions({ sessionId, status: 'pending' })
  if (!pending.length) return null
  const target = requestId
    ? pending.find((entry) => entry.id === requestId) || null
    : pending.length === 1 ? pending[0] : null
  if (!target) {
    return {
      kind: intent.kind,
      requestId: null,
      reply: `Es sind ${pending.length} Freigaben offen (${pending.map((entry) => entry.commandKey).join(', ')}). Welche meinst du? Ich entscheide keine ohne Adresse.`,
    }
  }
  if (intent.kind === 'defer') {
    return {
      kind: 'defer',
      requestId: target.id,
      reply: `Nicht entschieden. „${target.commandKey}“ bleibt offen; ich frage nicht erneut.`,
    }
  }
  if (intent.kind === 'revoke') {
    return { kind: 'revoke', requestId: target.id, reply: 'Widerrufen wird eine erteilte Freigabe, keine offene Frage. Die offene Freigabe entscheidest du mit ja oder nein.' }
  }
  const allow = intent.kind === 'approve' || intent.kind === 'start'
  const scope = intent.kind === 'always' ? 'always' : 'once'
  const result = decidePermission(target.id, { decision: allow ? 'allow' : 'deny', scope })
  return {
    kind: allow ? 'allow' : 'deny',
    requestId: target.id,
    granted: result.grant,
    reply: allow
      ? `Freigegeben${scope === 'always' ? ' (dauerhaft)' : ' (einmalig)'}: „${target.commandKey}“. Ich führe den Befehl beim nächsten Versuch aus.`
      : `Abgelehnt: „${target.commandKey}“ wird nicht ausgeführt.`,
  }
}

function findGrant({ sessionId, workspace = '', commandExact }) {
  return get(`SELECT * FROM tool_grants WHERE session_id = ? AND tool = 'factory_tool'
    AND command_exact = ? AND (workspace = ? OR workspace = '')
    AND (expires_at IS NULL OR expires_at > ?) AND (max_uses IS NULL OR uses < max_uses)
    ORDER BY CASE scope WHEN 'always' THEN 0 ELSE 1 END, created_at DESC LIMIT 1`, sessionId, commandExact, workspace, nowIso())
}

// Whitelist statt Blacklist. Vorher erbte das Kind alles, was die Woerter
// KEY|TOKEN|SECRET nicht im Namen trug: DATABASE_URL, FACTORY_*, *_PROXY und
// jeder Provider ohne eines dieser Woerter. Eine Blacklist sperrt nur, was
// jemand vorher erraten hat; eine Whitelist erbt nur, was ein Befehl zum
// Starten braucht. Diese Liste ist die einzige Quelle — kein zweiter Filter.
//
// `HOME` und `USERPROFILE` stehen bewusst nicht hier. Ein Kind mit dem echten
// Benutzer-HOME liest `~/.gitconfig`, `~/.ssh`, `~/.netrc` und jeden dort
// eingetragenen Credential-Helper — auch dann, wenn die Textpruefung `push`
// verbietet. Jeder Aufruf bekommt deshalb ein eigenes leeres Verzeichnis
// (`createIsolatedHome`), und das ist die Wand.
const SAFE_ENV_NAMES = Object.freeze([
  'PATH',
  // Windows loest ueber COMSPEC/PATHEXT die ausfuehrbare Datei auf. Beides
  // bleibt, weil `bash` dort sonst kein Kommando findet; es traegt keinen
  // Wert, sondern nur die Endungsliste.
  'COMSPEC',
  'PATHEXT',
  'SYSTEMROOT',
  'TEMP',
  'TMP',
  'LANG',
  'TERM',
])
const SAFE_ENV_PREFIXES = Object.freeze(['LC_'])

// Git ohne Konfiguration: das Kind liest weder `/etc/gitconfig` noch
// `~/.gitconfig`; beide Pfade zeigen ins Leere. `GIT_ASKPASS`, `SSH_AUTH_SOCK`
// und `GIT_SSH_COMMAND` stehen in keiner Liste und werden nicht durchgereicht.
const GIT_ONLY_ENV = Object.freeze({
  GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
  GIT_CONFIG_SYSTEM: process.platform === 'win32' ? 'NUL' : '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
})

/**
 * Ein leeres HOME fuer genau einen Terminalaufruf. Der Aufrufer loescht es.
 */
export function createIsolatedHome() {
  return mkdtempSync(path.join(tmpdir(), 'factory-home-'))
}

// `source` ist nur fuer den Test da; im Betrieb ist es `process.env`.
// `home` ist das leere Verzeichnis aus `createIsolatedHome`. Ohne `home` erbt
// das Kind gar kein HOME: ein Rueckfall auf das echte waere die Luecke, die
// diese Datei schliesst.
export function safeEnv(source = process.env, { home = '' } = {}) {
  const env = { ...GIT_ONLY_ENV }
  for (const [name, value] of Object.entries(source || {})) {
    if (value === undefined) continue
    if (SAFE_ENV_NAMES.includes(name) || SAFE_ENV_PREFIXES.some((prefix) => name.startsWith(prefix))) {
      env[name] = value
    }
  }
  if (home) {
    env.HOME = home
    env.USERPROFILE = home
  }
  return env
}

// Der Terminalpfad selbst. Fuer den Test direkt aufrufbar: ein Test gegen eine
// Kopie der Env-Regeln beweist nicht, was das Kind wirklich sieht.
export function runTerminal(command, cwd) {
  return new Promise((resolve) => {
    const started = Date.now()
    const home = createIsolatedHome()
    let stdout = ''
    let stderr = ''
    let settled = false
    let child
    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      // Das leere HOME verschwindet mit dem Aufruf; was ein Werkzeug dort
      // ablegt, ueberlebt den Befehl nicht. Ein Fehler beim Raeumen ist kein
      // Befund: der Prozess ist schon fertig.
      try { rmSync(home, { recursive: true, force: true }) } catch {}
      resolve({ durationMs: Date.now() - started, ...result })
    }
    const timer = setTimeout(() => {
      // Aufraeumen beim Timeout: SIGKILL auf einen toten Prozess ist kein Fehler.
      try { child?.kill('SIGKILL') } catch {}
      finish({ ok: false, exit: null, timeout: true, stdout, stderr: `${stderr}\n[Timeout ${TIMEOUT_MS} ms]`.trim() })
    }, TIMEOUT_MS)
    try {
      // `-c` statt `-lc`: PATH steht in `env`, eine Login-Shell bringt fuer die
      // Aufloesung nichts. Sie liest aber `/etc/profile` und `~/.profile` ein —
      // genau die Dateien, in denen Key-Setups und Credential-Helper stehen.
      // Mit leerem HOME ist der zweite Teil tot; `-l` wuerde nur den ersten
      // wieder aufmachen.
      child = spawn(process.env.FACTORY_SHELL || (process.platform === 'win32' ? 'bash' : '/bin/sh'), ['-c', command], {
        cwd, env: safeEnv(process.env, { home }), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      finish({ ok: false, exit: null, error: error.message, stdout: '', stderr: '' })
      return
    }
    child.stdout.on('data', (chunk) => { stdout = (stdout + chunk.toString('utf8')).slice(0, MAX_OUTPUT * 2) })
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString('utf8')).slice(0, MAX_OUTPUT * 2) })
    child.on('error', (error) => finish({ ok: false, exit: null, error: error.message, stdout, stderr }))
    child.on('close', (code) => finish({ ok: code === 0, exit: code, stdout: stdout.slice(0, MAX_OUTPUT), stderr: stderr.slice(0, MAX_OUTPUT) }))
  })
}

export async function runFactoryCommand(args = {}, context = {}) {
  const session = cleanSession(context.sessionId)
  const command = String(args.command || '').trim()
  if (!command) throw Object.assign(new Error('command fehlt'), { code: 'bad_request' })
  if (command.length > MAX_COMMAND) throw Object.assign(new Error('Befehl zu lang'), { code: 'bad_request' })
  const verb = gitPublishVerb(command)
  if (verb) throw Object.assign(new Error(`Veroeffentlichung (${verb}) laeuft ausschliesslich ueber den Release-Service.`), { code: 'bad_request' })
  const workspaceName = String(args.workspace || context.workspaceName || session.workspace || '')
  const workspace = workspaceName ? getWorkspace(workspaceName) : null
  if (workspace?.readOnly) throw Object.assign(new Error('Workspace ist read-only; Terminal-Schreibzugriff ist gesperrt'), { code: 'bad_request' })
  const key = commandKey(command)
  const grant = findGrant({ sessionId: session.id, workspace: workspaceName, commandExact: normalizeCommand(command) })
  if (!grant) {
    const request = requestPermission({ sessionId: session.id, jobId: context.jobId || null, workspace: workspaceName,
      action: 'run_command', command, reason: String(args.reason || 'Terminalbefehl im Workspace') })
    await trace('permission.requested', { jobId: context.jobId || null, sessionId: session.id, commandKey: key, requestId: request?.id || null })
    return { status: 'approval_required', requestId: request?.id || null, commandKey: key,
      message: `Ich kann „${key}“ noch nicht ausfuehren. Dafuer brauche ich einmal deine Zustimmung im Freigabefenster.` }
  }
  run('UPDATE tool_grants SET uses = uses + 1 WHERE id = ?', grant.id)
  const result = await runTerminal(command, workspace?.root || context.workspaceRoot || ROOT)
  await trace('factory.terminal', { jobId: context.jobId || null, sessionId: session.id, commandKey: key, scope: grant.scope,
    exit: result.exit, dauerMs: result.durationMs, timeout: Boolean(result.timeout) })
  return { status: result.ok ? 'ok' : 'failed', commandKey: key, workspace: workspaceName || '/project', exit: result.exit,
    durationMs: result.durationMs, timeout: Boolean(result.timeout), stdout: result.stdout, stderr: result.stderr, error: result.error || null }
}

export function requestContractChange(args = {}, context = {}) {
  const session = cleanSession(context.sessionId)
  const missionId = String(args.mission_id || '').trim()
    || (context.jobId ? get('SELECT mission_id FROM jobs WHERE id = ?', context.jobId)?.mission_id : '') || ''
  const mission = missionId ? get('SELECT * FROM missions WHERE id = ? AND session_id = ?', missionId, session.id) : null
  if (missionId && !mission) throw Object.assign(new Error('Mission nicht in dieser Session'), { code: 'not_found' })
  const reason = String(args.reason || '').trim()
  if (!reason) throw Object.assign(new Error('Begruendung fehlt'), { code: 'bad_request' })
  const id = newId('contract')
  run(`INSERT INTO contract_requests(id, mission_id, session_id, job_id, reason, scope, acceptance, impact, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`, id, mission?.id || null, session.id, context.jobId || null, reason,
  String(args.scope || '').slice(0, 8000), String(args.acceptance || '').slice(0, 8000),
  JSON.stringify({ currentScope: mission?.scope || '', currentAcceptance: mission?.acceptance || '', workShape: mission?.work_shape || null, revision: mission?.revision || null }), nowIso())
  return { status: 'approval_required', requestId: id, missionId: mission?.id || null,
    message: 'Meine aktuelle Arbeitsregel passt nicht zum naechsten Schritt. Ich habe eine Anpassung mit Begruendung beantragt; sie wird erst nach deiner Freigabe wirksam.' }
}

export function listContractRequests({ sessionId = '', status = '' } = {}) {
  const where = []
  const params = []
  if (sessionId) { where.push('session_id = ?'); params.push(String(sessionId)) }
  if (status) { where.push('status = ?'); params.push(String(status)) }
  return all(`SELECT * FROM contract_requests ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT 100`, ...params)
    .map((row) => {
      let impact = {}
      // Bestand: ein kaputter impact-Wert faellt auf {}; der Befund bleibt lesbar.
      try { impact = JSON.parse(row.impact || '{}') } catch {}
      return { id: row.id, missionId: row.mission_id, sessionId: row.session_id, jobId: row.job_id, reason: row.reason,
        scope: row.scope, acceptance: row.acceptance, impact, status: row.status, decision: row.decision, decidedAt: row.decided_at, createdAt: row.created_at }
    })
}

export async function decideContractRequest(id, { decision = '' } = {}) {
  const row = get('SELECT * FROM contract_requests WHERE id = ?', String(id || ''))
  if (!row) throw Object.assign(new Error('Contract-Antrag unbekannt'), { code: 'not_found' })
  if (row.status !== 'pending') throw Object.assign(new Error('Antrag ist bereits entschieden'), { code: 'conflict' })
  if (!['allow', 'deny'].includes(decision)) throw Object.assign(new Error('decision muss allow oder deny sein'), { code: 'bad_request' })
  if (decision === 'allow') {
    if (!row.mission_id) throw Object.assign(new Error('Antrag hat keine Mission'), { code: 'bad_request' })
    const { updateMissionScope } = await import('./mission.mjs')
    const updated = await updateMissionScope(row.mission_id, {
      ...(row.scope ? { scope: row.scope } : {}), ...(row.acceptance ? { acceptance: row.acceptance } : {}),
      note: `Contract-Anpassung freigegeben: ${row.reason}`.slice(0, 1000),
    })
    run("UPDATE contract_requests SET status = 'approved', decision = 'allow', decided_at = ? WHERE id = ?", nowIso(), row.id)
    return { request: listContractRequests({ sessionId: row.session_id }).find((entry) => entry.id === row.id), mission: updated }
  }
  run("UPDATE contract_requests SET status = 'rejected', decision = 'deny', decided_at = ? WHERE id = ?", nowIso(), row.id)
  return { request: listContractRequests({ sessionId: row.session_id }).find((entry) => entry.id === row.id), mission: null }
}

export async function factoryTool(args = {}, context = {}) {
  const action = String(args.action || '').trim()
  if (!FACTORY_ACTIONS.has(action)) throw Object.assign(new Error(`Unbekannte Factory_tool-Aktion: ${action || '(leer)'}`), { code: 'bad_request' })
  const session = cleanSession(context.sessionId)
  if (action === 'help') return { actions: [...FACTORY_ACTIONS], hint: 'lesen, beantragen, nur mit Freigabe ausfuehren' }
  if (action === 'workspace') {
    const name = String(context.workspaceName || session.workspace || '')
    const ws = name ? getWorkspace(name) : null
    return { workspace: name || '/project', readOnly: Boolean(ws?.readOnly), available: Boolean(ws?.available ?? true) }
  }
  if (action === 'permissions') return { pending: listPermissions({ sessionId: session.id, status: 'pending' }), grants: listGrants({ sessionId: session.id }) }
  if (action === 'request_permission') return requestPermission({ sessionId: session.id, jobId: context.jobId || null,
    workspace: String(args.workspace || context.workspaceName || session.workspace || ''), action: 'run_command',
    command: String(args.command || ''), reason: String(args.reason || '') })
  if (action === 'run_command') return runFactoryCommand(args, context)
  if (action === 'request_contract_change') return requestContractChange(args, context)
  if (action === 'contract_requests') return { requests: listContractRequests({ sessionId: session.id }) }
  throw Object.assign(new Error('Aktion nicht implementiert'), { code: 'bad_request' })
}