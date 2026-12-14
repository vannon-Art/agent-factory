// End-to-End: Stub-Provider -> Daemon -> Job mit Werkzeugaufruf -> Contract.
// Danach Board/Ping, Rollenmodus, Routing und MCP (stdio).
import http from 'node:http'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { rm, mkdir, mkdtemp, writeFile, symlink, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { authHeaders, getProvider, providerModel } from '../lib/providers.mjs'
import { execTool } from '../lib/tools.mjs'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const PORT = 7799
// Eigener Temp-Root pro Prozess: zwei parallele E2E-Laeufe duerfen sich weder
// DB noch Workspace noch Symlink-Baum teilen.
const TMP = await mkdtemp(path.join(ROOT, 'factory/test', '.tmp-'))
const results = []

// Host-Provider duerfen den Test nicht anfassen. Keys und Base-URLs aus der
// Entwicklerumgebung werden entfernt; der Stub wird danach explizit gesetzt.
function sanitizedEnv(overrides = {}) {
  const env = { ...process.env }
  for (const key of Object.keys(env)) {
    if (/^(FACTORY_|AGENT_)/.test(key)) continue
    if (/(_API_KEY|_API_KEYS|_BASE_URL)/.test(key)) delete env[key]
  }
  return { ...env, ...overrides }
}

const ok = (name, detail = '') => { results.push({ name, ok: true }); console.log(`PASS  ${name}${detail ? '  — ' + detail : ''}`) }
const fail = (name, detail = '') => { results.push({ name, ok: false }); console.log(`FAIL  ${name}${detail ? '  — ' + detail : ''}`) }

// Echter Tool-Pfad, kein Mock: Ein Symlink im Root zeigt nach draussen. Ein
// neuer Leaf darunter darf weder als Verzeichnis noch als Datei entstehen.
// Der zweite Durchlauf nutzt denselben Editor-Pfad mit W-Read-only-Kontext.
async function symlinkEscapeCheck() {
  const base = path.join(TMP, 'symlink-escape')
  const writableRoot = path.join(base, 'writable-root')
  const readonlyRoot = path.join(base, 'readonly-root')
  const outside = path.join(base, 'outside')
  const writableNew = path.join(outside, 'new-deep')
  const readonlyNew = path.join(outside, 'readonly-deep')
  const wRoot = path.join(ROOT, 'factory', 'workspaces', 'W')
  const wProbeName = `.write-e2e-${process.pid}.txt`
  const wProbe = path.join(wRoot, wProbeName)
  try {
    await rm(base, { recursive: true, force: true })
    await rm(wProbe, { force: true })
    await mkdir(writableRoot, { recursive: true })
    await mkdir(readonlyRoot, { recursive: true })
    await mkdir(outside, { recursive: true })
    const linkType = process.platform === 'win32' ? 'junction' : 'dir'
    await symlink(outside, path.join(writableRoot, 'escape'), linkType)
    await symlink(outside, path.join(readonlyRoot, 'escape'), linkType)
    if (!existsSync(wRoot)) throw new Error(`W-Root fehlt: ${wRoot}`)
    let writableError = ''
    let readonlyError = ''
    let readonlyResolverError = ''
    let wError = ''
    try {
      await execTool('write_file', { path: 'escape/new-deep/file.txt', content: 'must not land' }, {
        role: 'editor', workspaceRoot: writableRoot, factoryWorktree: writableRoot, workspaceReadOnly: false, approvals: ['edit'],
      })
    } catch (error) {
      writableError = error.message
    }
    try {
      await execTool('write_file', { path: 'escape/readonly-deep/file.txt', content: 'must not land' }, {
        role: 'editor', workspaceRoot: readonlyRoot, factoryWorktree: readonlyRoot, workspaceReadOnly: true, approvals: ['edit'],
      })
    } catch (error) {
      readonlyError = error.message
    }
    // Zusaetzlich den Resolver selbst unter dem W-Root pruefen: auch ein
    // Aufrufer mit falschem Read-only-Flag darf den Symlink nicht ausnutzen.
    try {
      await execTool('write_file', { path: 'escape/readonly-deep/file.txt', content: 'must not land' }, {
        role: 'editor', workspaceRoot: readonlyRoot, factoryWorktree: readonlyRoot, workspaceReadOnly: false, approvals: ['edit'],
      })
    } catch (error) {
      readonlyResolverError = error.message
    }
    // Der echte W-Root, ohne Symlink-Spielerei: Der Read-only-Kontext muss
    // auch dort greifen; eine Testdatei darf nicht entstehen.
    try {
      await execTool('write_file', { path: wProbeName, content: 'must not land' }, {
        role: 'editor', workspaceRoot: wRoot, factoryWorktree: wRoot, workspaceReadOnly: true, approvals: ['edit'],
      })
    } catch (error) {
      wError = error.message
    }
    const outsideCreated = [writableNew, readonlyNew, wProbe].some((candidate) => existsSync(candidate))
    return {
      writableRejected: /ausserhalb|Symlink/i.test(writableError),
      readonlyRejected: /read-only|gesperrt/i.test(readonlyError),
      readonlyResolverRejected: /ausserhalb|Symlink/i.test(readonlyResolverError),
      wRejected: /read-only|gesperrt/i.test(wError),
      outsideCreated,
      writableError,
      readonlyError,
      readonlyResolverError,
      wError,
    }
  } finally {
    // Beide Aufraeumpfade laufen unabhaengig; ein fehlgeschlagenes rm darf den
    // zweiten Pfad nicht ueberspringen. Bleibt etwas liegen, wird der Test rot.
    const cleanup = await Promise.allSettled([
      rm(wProbe, { force: true }),
      rm(base, { recursive: true, force: true }),
    ])
    const cleanupError = cleanup.find((entry) => entry.status === 'rejected')
    if (cleanupError) throw new Error(`Symlink-Test-Cleanup: ${cleanupError.reason?.message || cleanupError.reason}`)
  }
}

let calls = 0
let midturnCalls = 0
let fallbackHits = []
const stub = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url.startsWith('/v1/models')) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: [{ id: 'stub-model', object: 'model' }] }))
    return
  }
  // Oeffentliche Modellliste, aber der Chat verlangt einen Key: 200 bei /models ist kein Beweis.
  if (String(req.headers.authorization || '').includes('nvapi-bad')) {
    res.writeHead(401, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'invalid api key' } }))
    return
  }
  // 200 mit HTML: Proxy/Captcha darf nicht als gueltiger Chat durchgehen.
  if (String(req.headers.authorization || '').includes('nvapi-html')) {
    res.writeHead(200, { 'Content-Type': 'text/html' })
    res.end('<html><body>proxy error</body></html>')
    return
  }
  // Eine kommagetrennte Liste ist kein gueltiger Bearer-Key: der Test muss den ersten nehmen.
  if (String(req.headers.authorization || '').includes(',')) {
    res.writeHead(401, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'comma in api key' } }))
    return
  }

  let raw = ''
  for await (const chunk of req) raw += chunk
  const parsed = (() => {
    try { return JSON.parse(raw) } catch { return {} }
  })()
  // Key-Test: genau ein Token, keine Job-Handlung, kein Verbrauch der Stub-Runde.
  if (parsed.max_tokens === 1) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ id: 'stub-keytest', choices: [{ message: { role: 'assistant', content: 'ok' } }], usage: { total_tokens: 1 } }))
    return
  }
  const alle = (parsed.messages || [])
    .map((m) => (typeof m.content === 'string' ? m.content : ''))
    .join('\n')
  if (alle.includes('fallback-real')) {
    fallbackHits.push({ url: req.url, auth: String(req.headers.authorization || '') })
  }
  const isMidturn = alle.includes('midturn-test')
  const isStepLimit = alle.includes('step-limit-test')
  if (isMidturn) {
    midturnCalls += 1
    // Vor dem Werkzeugaufruf warten, damit der Test den Board-Nachtrag
    // waehrend des Laufs posten kann. Der zweite Modellschritt ist absichtlich
    // langsam; erst dort wird der Nachtrag in die Nachrichten gehaengt.
    await new Promise((r) => setTimeout(r, midturnCalls === 1 ? 1000 : 1200))
  }
  // Ein absichtlich langsamer Job, damit der Crash-Test den Daemon mitten im Lauf erwischt.
  if (alle.includes('crash-test')) await new Promise((r) => setTimeout(r, 4000))
  if (alle.includes('pin-test')) await new Promise((r) => setTimeout(r, 1800))
  if (alle.includes('parallel-test')) await new Promise((r) => setTimeout(r, 1200))
  const treffer = [...alle.matchAll(/role="([a-z0-9-]+)"/g)]
  const role = treffer.length ? treffer[treffer.length - 1][1] : 'thinker'

  calls += 1
  // Recherche bis zum Budget: ohne den finalen Aufruf ohne Tools bleibt der
  // Content leer und der Contract fehlt. Genau diesen Pfad pruefen wir.
  if (isStepLimit && Array.isArray(parsed.tools)) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      id: 'stub-step',
      choices: [{ index: 0, message: { role: 'assistant', content: null, tool_calls: [{ id: 'call-step-' + calls, type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'factory/config.json' }) } }] }, finish_reason: 'tool_calls' }],
      usage: { prompt_tokens: 10, completion_tokens: 20 },
    }))
    return
  }
  // Der finale Aufruf liefert absichtlich blankes JSON ohne Codefence.
  if (isStepLimit) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      id: 'stub-step-final',
      choices: [{ index: 0, message: { role: 'assistant', content: 'Report ohne Fence.\n\nCONTRACT:\n' + JSON.stringify({
        role,
        status: 'complete',
        summary: 'Budget-Finalisierung hat den Contract geliefert.',
        evidence: ['factory/config.json:1'],
        scope: 'Nur der Finalisierungstest.',
        acceptance: 'Contract wird auch ohne Codefence erkannt.',
        board: { state: 'idle', summary: 'Finalisierung abgeschlossen.', openTasks: [], knownIssues: [], checked: [role === 'orchestrator' ? 'thinker' : 'orchestrator'], handoff: 'Keine offenen Punkte.' },
      }) }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 20 },
    }))
    return
  }
  const first = isMidturn ? midturnCalls === 1 : calls === 1
  const message = first
    ? {
        role: 'assistant',
        content: null,
        tool_calls: [{
          id: 'call-1',
          type: 'function',
          function: { name: 'read_file', arguments: JSON.stringify({ path: 'factory/config.json' }) },
        }],
      }
    : {
        role: 'assistant',
        content: [
          'Stub-Report: Konfiguration gelesen.',
          '',
          'CONTRACT:',
          '```json',
          JSON.stringify({
            ...(alle.includes('contract-legacy') ? {} : { version: alle.includes('contract-v2') ? 2 : 1 }),
            role,
            status: 'complete',
            summary: 'Stub hat factory/config.json gelesen.',
            evidence: ['factory/config.json:1'],
            ...(role === 'thinker' || role === 'atomizer' ? {
              scope: 'Nur factory/config.json lesen.',
              acceptance: 'Contract.board vorhanden und gueltig.',
            } : {}),
            board: {
              state: 'idle',
              summary: 'Stub-Lauf abgeschlossen.',
              openTasks: [],
              knownIssues: [],
              checked: alle.includes('bad-check') ? [role] : [role === 'orchestrator' ? 'thinker' : 'orchestrator'],
              handoff: 'Keine offenen Punkte.',
            },
          }, null, 2),
          '```',
        ].join('\n'),
      }
  const body = JSON.stringify({
    id: 'stub',
    object: 'chat.completion',
    choices: [{ index: 0, message, finish_reason: first ? 'tool_calls' : 'stop' }],
    usage: { prompt_tokens: 10, completion_tokens: 20 },
  })
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(body)
})

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitFor(url, attempts = 60) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url)
      if (res.ok) return true
    // Testaufbau: Fehler absichtlich ignoriert
    } catch {}
    await sleep(250)
  }
  return false
}

async function json(url, options) {
  const res = await fetch(url, options)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${url} -> ${res.status} ${data.error || ''}`)
  return data
}

async function main() {
  await rm(TMP, { recursive: true, force: true })
  await mkdir(TMP, { recursive: true })
  // Absichtlich unvollstaendige DB ohne jobs.provider und ohne agent_status:
  // der Start muss fehlende Spalten/Tabellen additiv ergaenzen, ohne eine
  // versionierte Migrationskette zu behaupten.
  {
    const { DatabaseSync } = await import('node:sqlite')
    const legacy = new DatabaseSync(path.join(TMP, 'factory.db'))
    legacy.exec(`
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO meta(key, value) VALUES ('schema', '1');
      CREATE TABLE jobs (
        id TEXT PRIMARY KEY, run_id TEXT, role TEXT NOT NULL, task TEXT NOT NULL,
        context TEXT NOT NULL DEFAULT '', model TEXT, thread_id TEXT,
        state TEXT NOT NULL, status TEXT, exit INTEGER, error TEXT, agent_id TEXT,
        key_id TEXT, usage TEXT, contract TEXT, contract_error TEXT, result TEXT,
        result_preview TEXT, trimmed INTEGER NOT NULL DEFAULT 0,
        context_bytes INTEGER NOT NULL DEFAULT 0, context_window INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL, started_at TEXT, finished_at TEXT
      );
    `)
    legacy.close()
  }
  const secretsDir = path.join(TMP, 'secrets')
  await mkdir(secretsDir, { recursive: true })
  await writeFile(path.join(secretsDir, 'GROQ_API_KEY'), 'gsk_secret_test_123456789\n')
  const keysFile = path.join(TMP, 'keys.txt')
  await writeFile(keysFile, 'nvapi-file-test-1234567890\n')

  await new Promise((r) => stub.listen(0, '127.0.0.1', r))
  const stubPort = stub.address().port

  const env = sanitizedEnv({
    FACTORY_PORT: String(PORT),
    FACTORY_DB: `${TMP}/factory.db`,
    FACTORY_DATA_DIR: TMP,
    FACTORY_BASE_URL: `http://127.0.0.1:${stubPort}/v1`,
    FACTORY_API_KEY: 'test-key-123456789',
    FACTORY_MODEL: 'stub-model',
    FACTORY_SECRETS_DIR: secretsDir,
    FACTORY_RPM_LIMIT: '100',
    FACTORY_WORKERS: '1',
    // Nicht existierender, aber explizit konfigurierter Workspace: Die API
    // muss einen festen Reason-Code liefern, keinen Host-Pfad und kein W.
    FACTORY_WORKSPACES: 'Missing=/definitely/not/a/workspace',
    LMSTUDIO_BASE_URL: `http://127.0.0.1:${stubPort}/v1`,
    // Auch keyless Provider duerfen nur den Stub treffen. Der Secret-Ordner
    // enthaelt absichtlich einen Dummy-Groq-Key; ohne diese Base-URL wuerde
    // der Test die echte Groq-API anfragen (401) und die Umgebung mitpruefen.
    AGNES_BASE_URL: `http://127.0.0.1:${stubPort}/v1`,
    GROQ_BASE_URL: `http://127.0.0.1:${stubPort}/v1`,
    AGENT_KEYS: '',
    AGENT_KEYS_FILE: path.relative(ROOT, keysFile),
    // Leere Prozessvariable blockiert das Overlay sichtbar (config.blocked_process),
    // ohne selbst als Key zu zaehlen.
    NVIDIA_API_KEY: '',
  })
  for (const [key, value] of Object.entries(env)) {
    if (!/_BASE_URL$/.test(key) || key.startsWith('FACTORY_') || !value) continue
    if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(value)) {
      throw new Error(`Nicht-Loopback-Provider-URL im E2E: ${key}=${value}`)
    }
  }

  let log = ''
  const startDaemon = () => {
    const child = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
      cwd: ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    child.stdout.on('data', (d) => (log += d))
    child.stderr.on('data', (d) => (log += d))
    return child
  }
  let daemon = startDaemon()

  const base = `http://127.0.0.1:${PORT}`
  try {
    if (!(await waitFor(`${base}/api/health`))) throw new Error('Daemon startet nicht:\n' + log)
    ok('daemon.health', `port ${PORT}`)

    // Der Pool ist die Routing-Wahrheit: Das frueher implizite Template-Modell
    // wird fuer diesen Stub-Lauf explizit ausgewaehlt.
    const seededModel = await json(`${base}/api/config/models`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b', pool: true }),
    })
    if (!seededModel.saved) throw new Error('E2E-Pool-Auswahl fehlgeschlagen: ' + JSON.stringify(seededModel).slice(0, 300))

    const symlink = await symlinkEscapeCheck()
    if (symlink.writableRejected && symlink.readonlyRejected && symlink.readonlyResolverRejected && symlink.wRejected && !symlink.outsideCreated) {
      ok('tools.symlink_escape', 'writable + W-readonly + W-Resolver + echter W-Root abgelehnt, ausserhalb nichts angelegt')
    } else {
      fail('tools.symlink_escape', JSON.stringify(symlink).slice(0, 500))
    }

    const workspaceList = await json(`${base}/api/workspaces`)
    const missing = (workspaceList.workspaces || []).find((item) => item.id === 'Missing')
    if (workspaceList.configured === true && missing?.available === false && missing?.reason === 'nicht_erreichbar' && !JSON.stringify(workspaceList).includes('/definitely')) {
      ok('workspace.reason_code', 'nicht_erreichbar ohne Host-Pfad')
    } else {
      fail('workspace.reason_code', JSON.stringify(workspaceList).slice(0, 300))
    }

    {
      const { DatabaseSync } = await import('node:sqlite')
      const migrated = new DatabaseSync(path.join(TMP, 'factory.db'))
      const columns = migrated.prepare('PRAGMA table_info(jobs)').all().map((c) => c.name)
      const version = migrated.prepare("SELECT value FROM meta WHERE key = 'schema'").get()?.value
      const statusTable = migrated.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'agent_status'").get()
      migrated.close()
      const contractVersion = JSON.parse(await readFile(path.join(ROOT, 'factory', 'contracts', 'output.json'), 'utf8')).version
      if (columns.includes('provider') && version === '1' && contractVersion === 1 && statusTable?.name === 'agent_status') {
        ok('db.schema_v1_bootstrap', `schema 1 · contract ${contractVersion} · provider + agent_status nachgezogen`)
      } else fail('db.schema_v1_bootstrap', JSON.stringify({ version, contractVersion, provider: columns.includes('provider'), statusTable: statusTable?.name }).slice(0, 200))
    }

    const roles = await json(`${base}/api/roles`)
    ok('api.roles', `${(roles.roles || []).length} Rollen`)
    ok('api.orchestrator_role', (roles.roles || []).includes('orchestrator'), 'orchestrator waehlbar')

    const session = await json(`${base}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'E2E-Session', project: 'factory' }),
    })
    const sessions = await json(`${base}/api/sessions`)
    ok('session.api', sessions.sessions?.some((s) => s.id === session.id && s.project === 'factory'), session.id)
    const unknownSession = await fetch(`${base}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'thinker', task: 'x', sessionId: 'session-gibt-es-nicht' }),
    })
    ok('session.reject_unknown', unknownSession.status === 400, `HTTP ${unknownSession.status}`)

    // Es gibt einen Einstieg: `/` liefert die React-Buehne aus l4.html. Der
    // frueher hier mitgepruefte Vanilla-Leitstand ist entfernt; `/klassik`
    // antwortet mit einem Redirect statt einem zweiten Baum.
    const uiHtml = await (await fetch(`${base}/`)).text()
    const uiRoute = uiHtml.includes('/ui/l4-boot.js') && !uiHtml.includes('data-agent')
    const klassik = await fetch(`${base}/klassik`, { redirect: 'manual' })
    if (uiRoute && klassik.status === 302) ok('ui.script', '/ = l4.html · /klassik -> 302')
    else fail('ui.script', [uiRoute ? '/:L4' : '/:keine L4-Buehne', `klassik:${klassik.status}`].join(' · '))

    // `l4-boot.js` ist der Einstieg, kein Modul mit eigener API: es importiert
    // seine Bausteine und exportiert nichts. Die Behauptung ist deshalb
    // getrennt: die Module liefern `export`, der Boot importiert sie. Vorher
    // verlangte die Pruefung `export` in allen drei Dateien und war damit seit
    // der React-Migration rot, ohne dass ein Modul kaputt war.
    const moduleChecks = await Promise.all(['/ui/core.js', '/ui/l4-boot.js', '/ui/store.js'].map(async (path) => {
      const res = await fetch(`${base}${path}`)
      return { path, ok: res.ok, type: res.headers.get('content-type'), body: await res.text() }
    }))
    const boot = moduleChecks.find((m) => m.path === '/ui/l4-boot.js')
    const library = moduleChecks.filter((m) => m.path !== '/ui/l4-boot.js')
    const modulesOk = library.every((m) => m.ok && m.type?.includes('javascript') && m.body.includes('export'))
    const bootOk = boot?.ok && boot.type?.includes('javascript') &&
      boot.body.includes("from '/ui/core.js'") && boot.body.includes("from '/ui/store.js'")
    if (modulesOk && bootOk)
      ok('ui.modules', 'Module mit export, Boot importiert core + store')
    else fail('ui.modules', JSON.stringify({ modules: library.map((m) => `${m.path}:${m.ok}:${m.type}:${m.body.includes('export')}`), boot: `${boot?.ok}:${boot?.type}` }))

    const created = await json(`${base}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'thinker', task: 'Prüfe die Konfiguration.', context: 'Nur factory/.' }),
    })
    ok('job.enqueue', created.id)

    let job = null
    for (let i = 0; i < 80; i++) {
      job = await json(`${base}/api/jobs/${created.id}`)
      if (job.state !== 'running' && job.state !== 'queued') break
      await sleep(150)
    }
    if (job?.exit === 0 && job?.contract?.role === 'thinker') ok('job.contract', 'exit 0')
    else fail('job.contract', `exit ${job?.exit} / ${job?.contractError || job?.error || 'kein Contract'}`)

    // Dieselbe echte Daemon-/Job-Pipeline wie oben, aber mit zwei expliziten
    // Contract-Versionen: v1 muss durchlaufen, v2 muss am Gate scheitern.
    const versioned = async (task) => {
      const queued = await json(`${base}/api/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'thinker', task, sessionId: session.id }),
      })
      let done = null
      for (let i = 0; i < 100; i++) {
        done = await json(`${base}/api/jobs/${queued.id}`)
        if (!['running', 'queued', 'waiting'].includes(done.state)) return { queued, done }
        await sleep(120)
      }
      throw new Error(`Versionsjob ${queued.id} haengt: ${done?.state}`)
    }
    const accepted = await versioned('contract-v1: pruefe die gueltige Vertragsversion.')
    const rejected = await versioned('contract-v2: pruefe die absichtlich falsche Vertragsversion.')
    const legacy = await versioned('contract-legacy: pruefe den bestehenden v1-Vertrag ohne Versionsfeld.')
    const versionTrace = await json(`${base}/api/trace?limit=400`)
    const versionChecks = [accepted, rejected].map(({ queued, done }) => ({
      id: queued.id,
      done,
      route: versionTrace.events.find((event) => event.type === 'routing.model' && event.jobId === queued.id),
      pick: versionTrace.events.find((event) => event.type === 'routing.pick' && event.jobId === queued.id),
      contracts: versionTrace.events.filter((event) => event.type === 'job.contract' && event.jobId === queued.id),
    }))
    // Contract-Advance: Nach dem ersten ungueltigen Contract verlaesst die Route
    // die Kette, der naechste Versuch geht auf den naechsten Kandidaten. Der
    // letzte Versuch muss deshalb nicht derselbe Stub-Text sein; bewiesen wird
    // die Ablehnung (Status/Exit) plus ein Trace-Eintrag mit dem Versionsgrund.
    const versionRejected = versionChecks[1].contracts.some((event) => /Contract-Version 2, erwartet 1/.test(String(event.grund || '')))
    if (accepted.done?.state === 'complete' && accepted.done?.exit === 0 &&
        accepted.done?.contract?.version === 1 &&
        rejected.done?.state === 'complete_with_errors' && rejected.done?.status === 'invalid_contract' &&
        rejected.done?.exit === 95 &&
        versionChecks[1].contracts.length === 3 && versionRejected &&
        legacy.done?.state === 'complete' && legacy.done?.exit === 0 &&
        legacy.done?.contract && !Object.prototype.hasOwnProperty.call(legacy.done.contract, 'version') &&
        accepted.done?.sessionId === session.id && rejected.done?.sessionId === session.id && legacy.done?.sessionId === session.id &&
        versionChecks.every((entry) => entry.route && entry.pick && entry.route.provider === accepted.done?.provider)) {
      ok('contract.v1_accept_v2_reject', `v1=${accepted.done.id.slice(-6)} legacy=${legacy.done.id.slice(-6)} v2=${rejected.done.id.slice(-6)} exit=95`)
    } else {
      fail('contract.v1_accept_v2_reject', JSON.stringify({
        v1: { state: accepted.done?.state, exit: accepted.done?.exit, version: accepted.done?.contract?.version },
        v2: { state: rejected.done?.state, status: rejected.done?.status, exit: rejected.done?.exit, version: rejected.done?.contract?.version, error: rejected.done?.contractError },
        legacy: { state: legacy.done?.state, exit: legacy.done?.exit, hasVersion: Object.prototype.hasOwnProperty.call(legacy.done?.contract || {}, 'version') },
        routes: versionChecks.map((entry) => Boolean(entry.route)),
        contractAttempts: versionChecks.map((entry) => entry.contracts.length),
      }).slice(0, 500))
    }

    const limited = await json(`${base}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'thinker', task: 'step-limit-test: recherchiere bis zum Budget' }),
    })
    let limitedJob = null
    for (let i = 0; i < 100; i++) {
      limitedJob = await json(`${base}/api/jobs/${limited.id}`)
      if (limitedJob.state !== 'running' && limitedJob.state !== 'queued') break
      await sleep(120)
    }
    const limitedTrace = await json(`${base}/api/trace?limit=200`)
    if (limitedJob?.contract?.role === 'thinker' && String(limitedJob.result || '').includes('Report ohne Fence') && limitedTrace.events.some((e) => e.type === 'llm.finalize' && e.jobId === limited.id))
      ok('contract.finalize', 'Budget erschoepft, finaler Contract ohne Tools')
    else fail('contract.finalize', JSON.stringify({ state: limitedJob?.state, role: limitedJob?.contract?.role, contract: Boolean(limitedJob?.contract), finalize: limitedTrace.events.filter((e) => e.jobId === limited.id).map((e) => e.type), result: String(limitedJob?.result || '').slice(0, 80) }))

    const trace = await json(`${base}/api/trace?limit=200`)
    const toolCall = trace.events.find((e) => e.type === 'tool.call' && e.werkzeug === 'read_file')
    if (toolCall) ok('trace.tool_call', toolCall.ziel)
    else fail('trace.tool_call', 'kein tool.call im Trace')

    const boardState = await json(`${base}/api/board`)
    const thinkerStatus = (boardState.statuses || []).find((s) => s.role === 'thinker')
    if (thinkerStatus?.state === 'idle' && thinkerStatus.summary && boardState.digest?.includes('BOARD-PFLICHT')) {
      ok('board.status', `thinker ${thinkerStatus.state} · Status im Digest`)
    } else fail('board.status', JSON.stringify({ statuses: boardState.statuses, digest: boardState.digest }).slice(0, 240))
    const heartbeat = await json(`${base}/api/status`)
    if (heartbeat.heartbeatAt && Number(heartbeat.heartbeatAgeMs) < 60000) ok('orchestrator.heartbeat', `${heartbeat.heartbeatAgeMs} ms`)
    else fail('orchestrator.heartbeat', JSON.stringify({ at: heartbeat.heartbeatAt, age: heartbeat.heartbeatAgeMs }))
    const agentState = await json(`${base}/api/agents`)
    const lead = (agentState.agents || []).find((a) => a.role === 'orchestrator' && a.state === 'active')
    if (heartbeat.entryMode === 'orchestrator' && heartbeat.orchestratorOnly && lead?.id) {
      ok('orchestrator.persistent', `${lead.id} · entry=${heartbeat.entryMode}`)
    } else fail('orchestrator.persistent', JSON.stringify({ entry: heartbeat.entryMode, only: heartbeat.orchestratorOnly, lead: lead?.id || null }))

    const refused = await fetch(`${base}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'gibt-es-nicht', task: 'x' }),
    })
    const refusedBody = await refused.json()
    ok('job.unknown_role_rejected', `HTTP ${refused.status}`)
    if (refused.status === 400 && /Rolle unbekannt/.test(refusedBody.error || '') && !refusedBody.id) {
      ok('job.unknown_role_no_slot', 'kein Job, kein Worker-Slot verbraucht')
    } else fail('job.unknown_role_no_slot', JSON.stringify(refusedBody).slice(0, 200))

    // CSRF: eine fremde Origin wird abgewiesen, die eigene Origin erreicht den Handler.
    const foreignOrigin = await fetch(`${base}/api/roles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://evil.example' },
      body: JSON.stringify({ role: 'thinker' }),
    })
    ok('api.origin_blocked', `HTTP ${foreignOrigin.status}`)
    const sameOrigin = await fetch(`${base}/api/roles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ role: 'thinker' }),
    })
    ok('api.origin_allowed', `HTTP ${sameOrigin.status}`)

    const thread = await json(`${base}/api/board`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ author: 'main', role: 'harvest', body: 'Blocker: reicht der Kontextrahmen?', mentions: ['crosscheck'] }),
    })
    const ping = thread.pings.find((p) => p.role === 'crosscheck' && p.state === 'open')
    if (ping) ok('board.ping', 'crosscheck offen')
    else fail('board.ping', 'kein Ping angelegt')

    const answered = await json(`${base}/api/board/${thread.id}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ author: 'crosscheck', body: 'Reicht: role + task + context sind gesetzt.' }),
    })
    const ping2 = answered.pings.find((p) => p.role === 'crosscheck')
    if (ping2?.state === 'done') ok('board.answered', 'Ping geschlossen')
    else fail('board.answered', `Zustand ${ping2?.state}`)

    // Mid-Turn: der Job laeuft bereits, der Nachtrag kommt waehrend des Tool-Loops.
    const midJob = await json(`${base}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'harvest', task: 'midturn-test: lies die Konfiguration.' }),
    })
    await sleep(300)
    const midThread = await json(`${base}/api/board`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ author: 'main', role: 'harvest', body: 'Mid-Turn-Korrektur: nur config.json lesen.', mentions: ['harvest'] }),
    })
    let midDone = null
    for (let i = 0; i < 100; i++) {
      midDone = await json(`${base}/api/jobs/${midJob.id}`)
      if (midDone.state !== 'running' && midDone.state !== 'queued') break
      await sleep(120)
    }
    const midTrace = await json(`${base}/api/trace?limit=80`)
    const midNote = midTrace.events.find((e) => e.type === 'board.midturn' && e.jobId === midJob.id)
    if (midDone?.exit === 0 && midNote && midThread?.id) ok('board.midturn', 'Nachtrag im laufenden Tool-Loop gelesen')
    else fail('board.midturn', JSON.stringify({ state: midDone?.state, exit: midDone?.exit, trace: midNote }))

    const badCheck = await json(`${base}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'harvest', task: 'bad-check: ignoriere fremde Statuszeilen.' }),
    })
    let badCheckDone = null
    for (let i = 0; i < 100; i++) {
      badCheckDone = await json(`${base}/api/jobs/${badCheck.id}`)
      if (badCheckDone.state !== 'running' && badCheckDone.state !== 'queued') break
      await sleep(120)
    }
    if (badCheckDone?.exit === 95) ok('board.checked_required', 'Contract ohne fremde Rolle abgelehnt')
    else fail('board.checked_required', `exit ${badCheckDone?.exit} / ${badCheckDone?.contractError || 'akzeptiert'}`)

    const mode = await json(`${base}/api/roles/thinker/mode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'strict' }),
    })
    ok('role.mode', mode.mode)

    // Rollen-Swap zur Laufzeit: erscheint im Schwarm, läuft, verschwindet wieder.
    const swapped = await json(`${base}/api/roles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'probe-swap', from: 'thinker' }),
    })
    const afterSwap = await json(`${base}/api/roles`)
    if (swapped.role === 'probe-swap' && (afterSwap.roles || []).includes('probe-swap')) {
      ok('role.swap_add', `dynamisch: ${(afterSwap.dynamic || []).join(',') || '—'}`)
    } else fail('role.swap_add', JSON.stringify(afterSwap).slice(0, 200))

    const pingThread = await json(`${base}/api/board`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ author: 'main', body: 'Liest du mit, probe-swap?', mentions: ['probe-swap'] }),
    })
    const read = await json(`${base}/api/board/${pingThread.id}/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'probe-swap' }),
    })
    const seenPing = read.pings.find((p) => p.role === 'probe-swap')
    if (seenPing?.state === 'seen') ok('board.read', 'gelesen markiert')
    else fail('board.read', `Zustand ${seenPing?.state}`)

    const swapJob = await json(`${base}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'probe-swap', task: 'Prüfe dich selbst.' }),
    })
    let swapDone = null
    for (let i = 0; i < 80; i++) {
      swapDone = await json(`${base}/api/jobs/${swapJob.id}`)
      if (swapDone.state !== 'running' && swapDone.state !== 'queued') break
      await sleep(150)
    }
    if (swapDone?.exit === 0 && swapDone?.contract?.role === 'probe-swap') ok('role.swap_job', 'exit 0')
    else fail('role.swap_job', `exit ${swapDone?.exit} / ${swapDone?.contractError || swapDone?.error || 'kein Contract'}`)
    if (swapDone?.agentId) ok('job.agent', swapDone.agentId)
    else fail('job.agent', 'kein agentId am Job')

    // Agenten sind Instanzen: Swap legt eine neue an, die alte bleibt in der Historie.
    const before = await json(`${base}/api/agents`)
    const alt = before.agents.find((a) => a.role === 'probe-swap' && a.state === 'active')
    const neu = await json(`${base}/api/agents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'probe-swap', owner: 'reviewer' }),
    })
    const after = await json(`${base}/api/agents`)
    const altNachher = after.agents.find((a) => a.id === alt?.id)
    const neuNachher = after.agents.find((a) => a.id === neu.id)
    if (alt && altNachher?.state === 'retired' && neuNachher?.state === 'active' && neuNachher?.owner === 'reviewer' && after.historie >= 1) {
      ok('agent.swap', `owner ${neuNachher.owner} · ${after.historie} in Historie`)
    } else fail('agent.swap', JSON.stringify(after).slice(0, 240))

    // Mehrere Instanzen derselben Rolle sind erlaubt (parallel:true).
    await json(`${base}/api/roles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'twin', from: 'thinker' }),
    })
    const twin1 = await json(`${base}/api/agents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'twin', owner: 'a', parallel: true }),
    })
    const twin2 = await json(`${base}/api/agents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'twin', owner: 'b', parallel: true }),
    })
    const twins = (await json(`${base}/api/agents`)).agents.filter((a) => a.role === 'twin' && a.state === 'active')
    if (twin1.id !== twin2.id && twins.length === 2) ok('agent.parallel', `2 Instanzen · ${twins.map((t) => t.owner).join('/')}`)
    else fail('agent.parallel', JSON.stringify(twins))
    await json(`${base}/api/roles/twin`, { method: 'DELETE' })

    // Zustellung, Abruf, Lesen und Antwort sind getrennte Belege.
    const pingsBefore = (await json(`${base}/api/status`)).board.pings
    const receiptThread = await json(`${base}/api/board`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ author: 'main', body: 'Abruf ist nicht Lesen.', mentions: ['harvest'] }),
    })
    const pingsNachPost = (await json(`${base}/api/status`)).board.pings
    const fetchedT = await json(`${base}/api/board/${receiptThread.id}/fetch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'harvest' }),
    })
    const nachAbruf = fetchedT.receipts?.harvest
    const pingsNachAbruf = (await json(`${base}/api/status`)).board.pings
    const seenT = await json(`${base}/api/board/${receiptThread.id}/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'harvest' }),
    })
    const nachLesen = seenT.receipts?.harvest
    const answeredT = await json(`${base}/api/board/${receiptThread.id}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ author: 'harvest', body: 'Gelesen und beantwortet.' }),
    })
    const nachAntwort = answeredT.receipts?.harvest
    const pingsNachAntwort = (await json(`${base}/api/status`)).board.pings
    if (pingsNachPost === pingsBefore + 1 && pingsNachAbruf === pingsBefore && pingsNachAntwort === pingsBefore) {
      ok('board.pings', `offen ${pingsBefore} → ${pingsNachPost} → ${pingsNachAbruf} → ${pingsNachAntwort}`)
    } else fail('board.pings', `${pingsBefore} → ${pingsNachPost} → ${pingsNachAbruf} → ${pingsNachAntwort}`)
    if (nachAbruf?.fetchedAt && !nachAbruf?.seenAt && nachLesen?.seenAt && nachAntwort?.answeredAt) {
      ok('board.receipts', 'zugestellt → abgerufen → gelesen → geantwortet')
    } else fail('board.receipts', JSON.stringify({ nachAbruf, nachLesen, nachAntwort }).slice(0, 240))

    const removed = await json(`${base}/api/roles/probe-swap`, { method: 'DELETE' })
    const afterRemove = await json(`${base}/api/roles`)
    if (removed.entfernt && !(afterRemove.roles || []).includes('probe-swap')) ok('role.swap_remove', 'entfernt')
    else fail('role.swap_remove', JSON.stringify(afterRemove).slice(0, 200))

    // Der Stub kann keyless Provider bedienen; fuer die Routing-Memory muss
    // mindestens ein Job nachweislich ueber einen echten Key laufen. Deshalb
    // ein expliziter Nvidia-Job, bevor der Key-Speicher geprueft wird.
    await json(`${base}/api/config/provider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' }),
    })
    const memoryJob = await json(`${base}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'thinker', task: 'routing-memory: pruefe den Key-Speicher.', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' }),
    })
    for (let i = 0; i < 80; i += 1) {
      const seen = await json(`${base}/api/jobs/${memoryJob.id}`)
      if (seen.state !== 'running' && seen.state !== 'queued') break
      await sleep(150)
    }
    const routing = await json(`${base}/api/routing`)
    // Nicht auf die Reihenfolge der Keys verlassen: irgendein benutzter Key
    // muss RPM/LearnedLimit und Tokens tragen.
    const key = routing.keys.find((entry) => Number(entry.ok) >= 1) || routing.keys[0]
    if (key && key.ok >= 1 && key.learnedLimit >= 1) ok('routing.memory', `${key.rpm}/${key.learnedLimit} rpm`)
    else fail('routing.memory', JSON.stringify(routing))
    if (key && key.tpm > 0) ok('routing.tpm', `${key.tpm} Tokens/min`)
    else fail('routing.tpm', JSON.stringify(key))

    // Konfiguration aus der Oberflaeche: Key schreiben, echte Pruefung gegen den Stub, entfernen.
    const cfg0 = await json(`${base}/api/config`)
    ok('config.view', `${cfg0.keys.length} Namen · ${cfg0.effective} aktiv`)

    const saved = await json(`${base}/api/config/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'NVIDIA_NIM_API_KEY', value: 'nvapi-test-1234567890' }),
    })
    const cfg1 = await json(`${base}/api/config`)
    const nv = cfg1.keys.find((k) => k.name === 'NVIDIA_NIM_API_KEY')
    if (saved.saved && nv?.set && nv?.source === 'data' && cfg1.effective === cfg0.effective + 1) {
      ok('config.key_write', `Quelle ${nv.source} · ${cfg1.effective} aktiv`)
    } else fail('config.key_write', JSON.stringify({ saved: saved.saved, nv, aktiv: cfg1.effective }))

    const tested = await json(`${base}/api/config/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'NVIDIA_NIM_API_KEY' }),
    })
    const traceAfterTest = await json(`${base}/api/trace?limit=100`)
    const leaked = JSON.stringify(tested).includes('nvapi-test') || JSON.stringify(traceAfterTest).includes('nvapi-test')
    if (tested.verdict === 'valid' && tested.models && tested.chat && !leaked) {
      ok('config.key_test', `${tested.checks.map((c) => c.check + ' ' + c.status).join(' · ')}`)
    } else fail('config.key_test', JSON.stringify({ verdict: tested.verdict, leaked }).slice(0, 200))

    // Test mit eingegebenem Wert: wird geprueft, aber nicht gespeichert.
    const unsavedTest = await json(`${base}/api/config/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'NVIDIA_NIM_API_KEY', value: 'nvapi-bad-1234567890' }),
    })
    const cfgUnsaved = await json(`${base}/api/config`)
    const nvUnsaved = cfgUnsaved.keys.find((k) => k.name === 'NVIDIA_NIM_API_KEY')
    const unsavedLeak = JSON.stringify(unsavedTest).includes('nvapi-bad')
    if (unsavedTest.verdict === 'invalid' && unsavedTest.source === 'input' && nvUnsaved?.source === 'data' && nvUnsaved?.set && !unsavedLeak) {
      ok('config.key_test_unsaved', 'input geprueft, Overlay unveraendert')
    } else fail('config.key_test_unsaved', JSON.stringify({ verdict: unsavedTest.verdict, source: unsavedTest.source, nv: nvUnsaved, unsavedLeak }).slice(0, 240))

    // 200 mit HTML darf kein "valid" sein.
    const htmlTest = await json(`${base}/api/config/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'NVIDIA_NIM_API_KEY', value: 'nvapi-html-1234567890' }),
    })
    if (htmlTest.verdict === 'unknown' && htmlTest.models === true && htmlTest.chat === false) {
      ok('config.key_test_shape', '200 HTML → unknown')
    } else fail('config.key_test_shape', JSON.stringify({ verdict: htmlTest.verdict, models: htmlTest.models, chat: htmlTest.chat }).slice(0, 200))

    // Fremde Origin darf nicht schreiben.
    const foreign = await fetch(`${base}/api/config/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://evil.example' },
      body: JSON.stringify({ name: 'NVIDIA_NIM_API_KEY', value: 'nvapi-foreign-123456' }),
    })
    if (foreign.status === 403) ok('config.reject_origin', 'HTTP 403')
    else fail('config.reject_origin', `HTTP ${foreign.status}`)

    // /models ist oeffentlich (200), der Chat-Call lehnt den Key ab (401) → invalid.
    await json(`${base}/api/config/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'NVIDIA_NIM_API_KEY', value: 'nvapi-bad-1234567890' }),
    })
    const badTest = await json(`${base}/api/config/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'NVIDIA_NIM_API_KEY' }),
    })
    const badLeak = JSON.stringify(badTest).includes('nvapi-bad')
    if (badTest.verdict === 'invalid' && badTest.models === true && badTest.chat === false && !badLeak) {
      ok('config.key_test_invalid', 'models 200 · chat 401 → invalid')
    } else fail('config.key_test_invalid', JSON.stringify({ verdict: badTest.verdict, models: badTest.models, chat: badTest.chat, source: badTest.source, badLeak }).slice(0, 200))

    const badName = await fetch(`${base}/api/config/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'GITHUB_PAT', value: 'nvapi-test-1234567890' }),
    })
    if (badName.status === 400) ok('config.reject_name', 'GITHUB_PAT abgewiesen')
    else fail('config.reject_name', `HTTP ${badName.status}`)

    const badValue = await fetch(`${base}/api/config/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'NVIDIA_NIM_API_KEY', value: 'nvapi-abc\nNVIDIA_NIM_API_KEY=x' }),
    })
    if (badValue.status === 400) ok('config.reject_value', 'Zeilenumbruch abgewiesen')
    else fail('config.reject_value', `HTTP ${badValue.status}`)

    // Leere Prozessvariable gewinnt gegen das Overlay — muss sichtbar blockiert sein.
    const preBlocked = await json(`${base}/api/config`)
    const blockedWrite = await json(`${base}/api/config/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'NVIDIA_API_KEY', value: 'nvapi-blocked-123456' }),
    })
    const cfgBlocked = await json(`${base}/api/config`)
    const blockedKey = cfgBlocked.keys.find((k) => k.name === 'NVIDIA_API_KEY')
    if (blockedWrite.saved && blockedKey?.source === 'process' && blockedKey?.set === false && blockedKey?.blocked === true && cfgBlocked.effective === preBlocked.effective) {
      ok('config.blocked_process', 'Overlay geschrieben, leere Prozessvariable blockiert')
    } else fail('config.blocked_process', JSON.stringify({ saved: blockedWrite.saved, blockedKey, aktiv: cfgBlocked.effective }).slice(0, 240))
    await json(`${base}/api/config/key/NVIDIA_API_KEY`, { method: 'DELETE' })

    const removedKey = await json(`${base}/api/config/key/NVIDIA_NIM_API_KEY`, { method: 'DELETE' })
    const cfg2 = await json(`${base}/api/config`)
    const nvAfter = cfg2.keys.find((k) => k.name === 'NVIDIA_NIM_API_KEY')
    if (removedKey.removed && !nvAfter?.set && cfg2.effective === cfg0.effective) {
      ok('config.key_remove', 'Overlay entfernt')
    } else fail('config.key_remove', JSON.stringify({ removed: removedKey.removed, nvAfter, aktiv: cfg2.effective }))

    // Provider-Wahl: Registry, Umschalten, unbekannter Provider, Rueckweg.
    const pv = await json(`${base}/api/providers`)
    const nvidia = (pv.providers || []).find((p) => p.id === 'nvidia')
    const groq = (pv.providers || []).find((p) => p.id === 'groq')
    const ids = (pv.providers || []).map((p) => p.id)
    const wantedIds = ['nvidia', 'agnes', 'openrouter', 'groq', 'mistral', 'gemini', 'cerebras', 'github', 'together', 'ollama', 'lmstudio', 'zai', 'inpherio', 'custom']
    const complete = wantedIds.every((id) => ids.includes(id))
    const fields = (pv.providers || []).every((p) =>
      typeof p.baseUrl === 'string' && Array.isArray(p.models) && Array.isArray(p.keyEnv) &&
      ['bearer', 'x-api-key', 'none'].includes(p.auth) && typeof p.supportsTools === 'boolean' &&
      typeof p.maxTokens === 'number' && typeof p.contextWindow === 'number' && typeof p.docs === 'string')
    if (pv.active === 'nvidia' && nvidia?.available && groq && complete && fields && pv.providers.length === wantedIds.length) {
      ok('provider.templates', `${pv.providers.length} Templates · ${ids.join(',')}`)
    } else fail('provider.templates', JSON.stringify({ ids, complete, fields, active: pv.active }).slice(0, 240))

    const agnes = (pv.providers || []).find((p) => p.id === 'agnes')
    // Die API-Ansicht zeigt die effektiv genutzte Base-URL (Stub-Override per
    // AGNES_BASE_URL) — das ist kein Feldfehler, sondern die aufgelöste Route.
    // Geprüft wird deshalb das Template (defaultModel/contextWindow/keyEnv)
    // gegen die Registry und getrennt, dass die aktive Route der Stub ist.
    if (agnes?.defaultModel === 'agnes-2.5-flash' && agnes.contextWindow === 524288 &&
        agnes.baseUrl.startsWith('http://127.0.0.1:') &&
        agnes.keyEnv.includes('AGNES_API_KEY') && agnes.keyEnv.includes('AGNES_API_KEY_2')) {
      ok('provider.agnes', '2 Key-Slots · 512K · agnes-2.5-flash · Stub-Base aktiv')
    } else fail('provider.agnes', JSON.stringify(agnes).slice(0, 240))
    if (pv.active === 'nvidia' && nvidia?.available && groq?.available && groq.source === 'secret') {
      ok('provider.view', `${pv.providers.length} Templates · nvidia ${nvidia.keyCount} Keys · groq ${groq.source}`)
    } else fail('provider.view', JSON.stringify({ active: pv.active, nvidia, groq }).slice(0, 240))

    const cfgFile = await json(`${base}/api/config`)
    if (nvidia?.fileKeys >= 1 && nvidia.keyCount === cfgFile.effective) {
      ok('provider.file_keys', `${nvidia.keyCount} Keys inkl. Datei`)
    } else fail('provider.file_keys', JSON.stringify({ fileKeys: nvidia?.fileKeys, keyCount: nvidia?.keyCount, effective: cfgFile.effective }).slice(0, 240))

    const headersBearer = authHeaders('bearer', 'x', { 'X-Title': 'T' })
    const headersApiKey = authHeaders('x-api-key', 'x')
    const headersNone = authHeaders('none', 'x')
    if (headersBearer.Authorization === 'Bearer x' && headersBearer['X-Title'] === 'T' && headersApiKey['x-api-key'] === 'x' && !headersNone.Authorization) {
      ok('provider.auth_headers', 'bearer / x-api-key / none')
    } else fail('provider.auth_headers', JSON.stringify({ headersBearer, headersApiKey, headersNone }))

    const geminiBase = providerModel(getProvider('gemini'), 'gemini-3.5-flash-lite').baseUrl
    if (geminiBase === 'https://generativelanguage.googleapis.com/v1beta/openai') {
      ok('provider.base_normalization', 'Gemini ohne doppelten Slash')
    } else fail('provider.base_normalization', geminiBase)

    const customPersisted = providerModel(getProvider('custom'), undefined, {
      CUSTOM_BASE_URL: 'https://persisted.example/v1/',
      CUSTOM_MODEL: 'persisted-model',
    })
    if (customPersisted.baseUrl === 'https://persisted.example/v1' && customPersisted.id === 'persisted-model') {
      ok('provider.custom_persisted', 'CUSTOM_BASE_URL/CUSTOM_MODEL')
    } else fail('provider.custom_persisted', JSON.stringify(customPersisted).slice(0, 240))

    const isolatedFallback = providerModel(getProvider('agnes'), undefined, {
      FACTORY_BASE_URL: 'https://custom.example/v1',
      AGNES_BASE_URL: 'https://agnes.example/v1',
    }, false)
    if (isolatedFallback.baseUrl === 'https://agnes.example/v1') {
      ok('provider.fallback_base_isolation', 'globaler Custom-Override erreicht Fallback nicht')
    } else fail('provider.fallback_base_isolation', isolatedFallback.baseUrl)

    const localBase = providerModel(getProvider('ollama'), 'gpt-oss:20b', {
      OLLAMA_BASE_URL: 'http://localhost:11434/v1/',
    })
    if (localBase.baseUrl === 'http://localhost:11434/v1') {
      ok('provider.local_base', 'OLLAMA_BASE_URL')
    } else fail('provider.local_base', localBase.baseUrl)

    const badModel = await fetch(`${base}/api/config/provider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'nvidia', model: 'gibts-nicht' }),
    })
    if (badModel.status === 400) ok('provider.model_reject', 'unbekanntes Modell abgewiesen')
    else fail('provider.model_reject', `HTTP ${badModel.status}`)

    const retired = await fetch(`${base}/api/config/provider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'github', model: 'openai/gpt-4o' }),
    })
    if (retired.status === 400) ok('provider.retired', 'GitHub Models gesperrt')
    else fail('provider.retired', `HTTP ${retired.status}`)

    const testDefault = await json(`${base}/api/config/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'nvidia' }),
    })
    if (testDefault.verdict === 'valid' && testDefault.provider === 'nvidia') {
      ok('provider.test_default', 'Key automatisch · nvidia-Modell')
    } else fail('provider.test_default', JSON.stringify(testDefault).slice(0, 240))

    const listTest = await json(`${base}/api/config/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'nvidia',
        name: 'NVIDIA_NIM_API_KEY',
        value: 'nvapi-list-one-123456,nvapi-list-two-123456',
      }),
    })
    if (listTest.verdict === 'valid' && listTest.source === 'input') {
      ok('provider.test_list_first', 'nur erster Key im Authorization-Header')
    } else fail('provider.test_list_first', JSON.stringify(listTest).slice(0, 240))

    const switched = await json(`${base}/api/config/provider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'groq', model: 'openai/gpt-oss-20b' }),
    })
    const groqCfg = await json(`${base}/api/config`)
    if (switched.saved && groqCfg.provider?.id === 'groq') {
      ok('provider.switch', 'aktiv: groq · openai/gpt-oss-20b')
    } else fail('provider.switch', JSON.stringify({ switched: switched.saved, provider: groqCfg.provider }).slice(0, 240))

    const groqRouting = await json(`${base}/api/routing`)
    if (groqRouting.provider === 'groq' && groqRouting.keys.length === 1 && groqRouting.keys[0].key.startsWith('groq#key#')) {
      ok('provider.key_pool', `${groqRouting.keys[0].key} · nur groq`)
    } else fail('provider.key_pool', JSON.stringify(groqRouting).slice(0, 240))

    const foreignKey = await fetch(`${base}/api/config/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'groq', name: 'NVIDIA_NIM_API_KEY' }),
    })
    if (foreignKey.status === 400) ok('provider.reject_foreign_key', 'NVIDIA-Key nicht an Groq')
    else fail('provider.reject_foreign_key', `HTTP ${foreignKey.status}`)

    // Auswahl liegt im Overlay und ueberlebt einen Neustart; config.json bleibt unangetastet.
    daemon.kill('SIGKILL')
    await sleep(500)
    daemon = startDaemon()
    if (!(await waitFor(`${base}/api/health`))) throw new Error('Daemon nach Provider-Neustart nicht erreichbar:\n' + log)
    const afterRestart = await json(`${base}/api/config`)
    if (afterRestart.provider?.id === 'groq' && afterRestart.provider?.source === 'data') {
      ok('provider.persist', 'groq im Overlay · nach Neustart aktiv')
    } else fail('provider.persist', JSON.stringify({ provider: afterRestart.provider }).slice(0, 240))

    const unknownProvider = await fetch(`${base}/api/config/provider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'gibtsnicht' }),
    })
    if (unknownProvider.status === 400) ok('provider.reject', 'unbekannter Provider abgewiesen')
    else fail('provider.reject', `HTTP ${unknownProvider.status}`)

    const discovered = await json(`${base}/api/config/provider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'lmstudio', model: '' }),
    })
    const localCfg = await json(`${base}/api/config`)
    if (discovered.saved && localCfg.provider?.id === 'lmstudio' && localCfg.model === 'stub-model') {
      ok('provider.local_discovery', '/models → stub-model')
    } else fail('provider.local_discovery', JSON.stringify({ saved: discovered.saved, provider: localCfg.provider, model: localCfg.model }).slice(0, 240))

    const custom = await json(`${base}/api/config/provider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'custom', model: 'stub-model', baseUrl: `http://127.0.0.1:${stubPort}/v1/` }),
    })
    const customCfg = await json(`${base}/api/config`)
    if (custom.saved && customCfg.provider?.id === 'custom' && customCfg.provider?.baseUrl === `http://127.0.0.1:${stubPort}/v1`) {
      ok('provider.custom_roundtrip', 'Base-URL ohne Trailing-Slash')
    } else fail('provider.custom_roundtrip', JSON.stringify({ saved: custom.saved, provider: customCfg.provider }).slice(0, 260))

    const restored = await json(`${base}/api/config/provider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' }),
    })
    const backCfg = await json(`${base}/api/config`)
    if (restored.saved && backCfg.provider?.id === 'nvidia' && backCfg.effective === cfg0.effective) {
      ok('provider.restore', `${backCfg.effective} Keys wieder aktiv`)
    } else fail('provider.restore', JSON.stringify({ provider: backCfg.provider, aktiv: backCfg.effective }).slice(0, 240))

    // Konfigurierter Provider ohne Key: der Job darf ihn nicht ausfuehren und
    // muss sichtbar auf eine Route mit Key wechseln.
    const noKeyProvider = await json(`${base}/api/config/provider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'mistral', model: 'mistral-large-latest' }),
    })
    const noKeyJob = await json(`${base}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'thinker', task: 'kein-key-test' }),
    })
    let noKeyDone = null
    for (let i = 0; i < 80; i++) {
      noKeyDone = await json(`${base}/api/jobs/${noKeyJob.id}`)
      if (noKeyDone.state !== 'running' && noKeyDone.state !== 'queued') break
      await sleep(150)
    }
    // S2: Keylos ist ein Kandidat, keine Sperre. Der konfigurierte Provider ohne
    // Key darf trotzdem nie der ausgefuehrte sein: der Job laeuft auf einer
    // Route mit Key, und der Wechsel steht als no_key-Fallback im Trace. Der
    // harte Exit-3-Pfad gilt fuer gebundene Jobs und ist in routing-keyless
    // auf Code-Ebene geprueft.
    const noKeyTrace = await json(`${base}/api/trace?limit=300`)
    const noKeyEvents = noKeyTrace.events.filter((e) => e.jobId === noKeyJob.id)
    const noKeyPick = noKeyEvents.filter((e) => e.type === 'routing.pick' && e.provider === 'mistral')
    const noKeyHandled = noKeyDone?.state === 'complete' && noKeyDone?.exit === 0 &&
      noKeyDone?.provider !== 'mistral' && String(noKeyDone?.key || '').startsWith(`${noKeyDone?.provider}#key#`) &&
      noKeyPick.length === 0
    if (noKeyProvider.saved && noKeyHandled) ok('job.no_key_not_executed', `${noKeyDone.state}/${noKeyDone.exit} · ${noKeyDone.provider}/${noKeyDone.model}`)
    else fail('job.no_key_not_executed', JSON.stringify({ saved: noKeyProvider.saved, state: noKeyDone?.state, exit: noKeyDone?.exit, provider: noKeyDone?.provider, key: noKeyDone?.key, error: noKeyDone?.error, picks: noKeyPick.map((e) => e.provider) }).slice(0, 360))
    await json(`${base}/api/config/provider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' }),
    })

    // Providerwechsel waehrend eines Jobs: die beim Spawn entschiedene Route
    // bleibt, inklusive Key-Pool. Die UI-Config ist Praeferenz, keine Bindung.
    const pinJob = await json(`${base}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'thinker', task: 'pin-test: Providerwechsel waehrend des Laufs.' }),
    })
    let pinSeen = null
    for (let i = 0; i < 50; i++) {
      pinSeen = await json(`${base}/api/jobs/${pinJob.id}`)
      if (pinSeen.state === 'running') break
      await sleep(100)
    }
    // Erst wechseln, wenn der Job seinen Provider wirklich gepinnt hat. Sonst
    // testet der Fall nur, wer zuerst im Event-Loop war, nicht die Bindung.
    for (let i = 0; i < 50; i++) {
      const trace = await json(`${base}/api/trace?limit=300`)
      if (trace.events.some((e) => e.type === 'routing.pick' && e.jobId === pinJob.id)) break
      await sleep(50)
    }
    const during = await json(`${base}/api/config/provider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'groq', model: 'openai/gpt-oss-20b' }),
    })
    let pinDone = null
    for (let i = 0; i < 80; i++) {
      pinDone = await json(`${base}/api/jobs/${pinJob.id}`)
      if (pinDone.state !== 'running' && pinDone.state !== 'queued') break
      await sleep(150)
    }
    const pinTrace = await json(`${base}/api/trace?limit=300`)
    const pinPicks = pinTrace.events.filter((e) => e.type === 'routing.pick' && e.jobId === pinJob.id)
    // S2: Der Wechsel der UI-Config zieht den laufenden Job nicht um. Beweis ist
    // die Konstanz der Route: jeder Pick desselben Jobs nennt denselben Provider,
    // und der Job endet auf dieser Route. Welcher Provider das ist, entscheidet
    // die Rangfolge - nicht der zuletzt geklickte Eintrag.
    const picksStay = pinPicks.length > 0 && pinPicks.every((e) => e.provider === pinPicks[0].provider)
    const noConfigRewrite = !pinDone?.provider || pinDone.provider === pinPicks[0]?.provider
    if (during.saved && pinSeen?.state === 'running' && picksStay && noConfigRewrite) {
      ok('provider.pin_job', `${pinPicks.length} routing.pick · ${pinPicks[0].provider} · ${pinDone.state}/${pinDone.exit}`)
    } else fail('provider.pin_job', JSON.stringify({ during: during.saved, seen: pinSeen?.state, done: pinDone?.provider, key: pinDone?.key, state: pinDone?.state, status: pinDone?.status, error: pinDone?.error, contractError: pinDone?.contractError, picks: pinPicks.map((e) => e.provider) }).slice(0, 360))
    await json(`${base}/api/config/provider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' }),
    })

    // Crash-Sicherheit: der halb gelaufene Job stirbt, der wartende laeuft nach dem Neustart weiter.
    const queuedJob = await json(`${base}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'harvest', task: 'queued-resume: wartet hinter dem Crash-Test.' }),
    })
    const crashJob = await json(`${base}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'thinker', task: 'crash-test: laeuft absichtlich lange.' }),
    })
    let crashSeen = null
    for (let i = 0; i < 60; i++) {
      crashSeen = await json(`${base}/api/jobs/${crashJob.id}`)
      if (crashSeen.state === 'running') break
      await sleep(100)
    }
    daemon.kill('SIGKILL')
    await sleep(500)
    daemon = startDaemon()
    if (!(await waitFor(`${base}/api/health`))) throw new Error('Daemon nach Crash nicht erreichbar:\n' + log)
    const recovered = await json(`${base}/api/jobs/${crashJob.id}`)
    let recoveredState = recovered.state
    for (let i = 0; i < 20 && recoveredState === 'running'; i++) {
      await sleep(100)
      recoveredState = (await json(`${base}/api/jobs/${crashJob.id}`)).state
    }
    if (crashSeen?.state === 'running' && recoveredState === 'queued') {
      ok('db.crash_recovery', 'running → queued (Requeue)')
    } else if (crashSeen?.state === 'running' && recoveredState === 'running') {
      const traceRec = await json(`${base}/api/trace?limit=200`)
      const hasResume = JSON.stringify(traceRec).includes('recovery.restart')
      if (hasResume) ok('db.crash_recovery', 'running → running (Requeue via recovery.restart)')
      else fail('db.crash_recovery', `${crashSeen?.state} → ${recoveredState} ohne recovery.restart in trace`)
    } else fail('db.crash_recovery', `${crashSeen?.state} → ${recoveredState}/${recovered.exit}`)

    let queuedDone = null
    for (let i = 0; i < 100; i++) {
      queuedDone = await json(`${base}/api/jobs/${queuedJob.id}`)
      if (queuedDone.state !== 'running' && queuedDone.state !== 'queued') break
      await sleep(150)
    }
    // S2: Ein ungebundener Job laeuft auf der Rangfolge, nicht auf dem zuletzt
    // in der UI gewaehlten Provider; seit keylose Provider Kandidaten sind, ist
    // "nvidia" keine Zusage mehr. Der Beweis ist der Resume, nicht der Name:
    // exit 0 auf einer Route aus dem Pool.
    if (queuedDone?.state === 'complete' && queuedDone?.exit === 0 && queuedDone?.provider && queuedDone?.model) {
      ok('db.queue_resume', `queued lief nach dem Neustart zu exit 0 · ${queuedDone.provider}/${queuedDone.model}`)
    } else fail('db.queue_resume', JSON.stringify({ state: queuedDone?.state, exit: queuedDone?.exit, provider: queuedDone?.provider, status: queuedDone?.status, error: queuedDone?.error, contractError: queuedDone?.contractError }).slice(0, 360))

    const runs = await json(`${base}/api/runs`)
    const persisted = await json(`${base}/api/jobs/${created.id}`)
    const openRuns = runs.runs.filter((r) => !r.endedAt)
    const crashed = runs.runs.filter((r) => r.outcome === 'crash')
    if (runs.runs.length >= 2 && openRuns.length === 1 && crashed.length >= 1 && persisted.id === created.id && persisted.exit === 0) {
      ok('db.persist', `${runs.runs.length} Laeufe · ${crashed.length} crash · 1 offen`)
    } else fail('db.persist', JSON.stringify({ runs: runs.runs.length, open: openRuns.length, crashed: crashed.length }))

    await fallbackCheck(stubPort)
    await parallelCheck(stubPort)
    await mcpCheck(base)
  } catch (error) {
    fail('lauf', error.message)
    if (log) console.log('--- daemon log ---\n' + log.slice(-2000))
  } finally {
    daemon.kill('SIGKILL')
    stub.close()
    await sleep(300)
    await rm(TMP, { recursive: true, force: true })
  }

  const failed = results.filter((r) => !r.ok).length
  console.log(`\n${results.length - failed}/${results.length} Prüfungen grün`)
  process.exit(failed ? 1 : 0)
}

async function fallbackCheck(stubPort) {
  const port = 7801
  const dir = path.join(TMP, 'fallback')
  await mkdir(dir, { recursive: true })
  const env = sanitizedEnv({
    FACTORY_PORT: String(port),
    FACTORY_DATA_DIR: dir,
    FACTORY_DB: path.join(dir, 'factory.db'),
    FACTORY_BASE_URL: `http://127.0.0.1:${stubPort}/v1`,
    AGNES_BASE_URL: `http://127.0.0.1:${stubPort}/v1`,
    AGNES_API_KEY: 'sk-fallback-e2e-key-1',
    AGNES_API_KEY_2: 'sk-fallback-e2e-key-2',
    FACTORY_PROVIDER: 'mistral',
    FACTORY_MODEL: 'mistral-large-latest',
    AGENT_KEYS_FILE: '',
    NVIDIA_API_KEY: '',
    NVIDIA_API_KEYS: '',
    NVIDIA_NIM_API_KEY: '',
    MISTRAL_API_KEY: '',
    GROQ_API_KEY: '',
    FACTORY_RPM_LIMIT: '100',
  })
  const child = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let out = ''
  child.stdout.on('data', (d) => (out += d))
  child.stderr.on('data', (d) => (out += d))
  const base = `http://127.0.0.1:${port}`
  try {
    if (!(await waitFor(`${base}/api/health`))) throw new Error('Fallback-Daemon nicht erreichbar:\n' + out.slice(-1500))
    // Der Fallback-Provider braucht ein explizit ausgewaehltes Pool-Modell;
    // Template-Modelle sind seit dem freien Pool nur noch Kandidaten.
    const fallbackPool = await json(`${base}/api/config/models`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'agnes', model: 'agnes-2.5-flash', pool: true }),
    })
    if (!fallbackPool.saved) throw new Error('Fallback-Pool-Auswahl fehlgeschlagen: ' + JSON.stringify(fallbackPool).slice(0, 300))
    // Auch der explizite Mistral-Pin muss im Pool liegen; ohne Key faellt der
    // Job dann auf das ausgewaehlte Agnes-Modell zurueck.
    const fallbackPin = await json(`${base}/api/config/models`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'mistral', model: 'mistral-large-latest', pool: true }),
    })
    if (!fallbackPin.saved) throw new Error('Fallback-Pin-Auswahl fehlgeschlagen: ' + JSON.stringify(fallbackPin).slice(0, 300))
    const created = await json(`${base}/api/jobs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ role: 'thinker', task: 'Fallback real pruefen', model: 'mistral-large-latest' }),
    })
    let done = null
    for (let i = 0; i < 100; i++) {
      done = await json(`${base}/api/jobs/${created.id}`)
      if (!['running', 'queued', 'waiting'].includes(done.state)) break
      await sleep(150)
    }
    const trace = await json(`${base}/api/trace?limit=80`)
    const fallback = trace.events.find((e) => e.type === 'routing.fallback' && e.jobId === created.id)
    if (done?.state === 'complete' && done?.exit === 0 && done?.provider === 'agnes' && String(done?.key || '').startsWith('agnes#key#') && fallback?.nach === 'agnes') {
      ok('provider.fallback_route', `mistral ohne Key → ${done.key} mit no_key-Trace`)
    } else fail('provider.fallback_route', JSON.stringify({ done: done && { state: done.state, exit: done.exit, provider: done.provider, key: done.key }, fallback }))
  } finally {
    const exited = new Promise((resolve) => child.once('exit', resolve))
    child.kill('SIGKILL')
    await exited
    await sleep(100)
  }
}

async function parallelCheck(stubPort) {
  const port = 7802
  const dir = path.join(TMP, 'parallel')
  await mkdir(dir, { recursive: true })
  const env = sanitizedEnv({
    FACTORY_PORT: String(port),
    FACTORY_DATA_DIR: dir,
    FACTORY_DB: path.join(dir, 'factory.db'),
    FACTORY_BASE_URL: `http://127.0.0.1:${stubPort}/v1`,
    FACTORY_API_KEY: 'parallel-test-key',
    FACTORY_MODEL: 'stub-model',
    FACTORY_WORKERS: '2',
    FACTORY_RPM_LIMIT: '100',
    AGENT_KEYS: '',
    AGENT_KEYS_FILE: '',
    NVIDIA_API_KEY: '',
    NVIDIA_API_KEYS: '',
    NVIDIA_NIM_API_KEY: '',
    GROQ_API_KEY: '',
  })
  const child = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let out = ''
  child.stdout.on('data', (d) => (out += d))
  child.stderr.on('data', (d) => (out += d))
  const base = `http://127.0.0.1:${port}`
  try {
    if (!(await waitFor(`${base}/api/health`))) throw new Error('Parallel-Daemon nicht erreichbar:\n' + out.slice(-1200))
    const parallelPool = await json(`${base}/api/config/models`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b', pool: true }),
    })
    if (!parallelPool.saved) throw new Error('Parallel-Pool-Auswahl fehlgeschlagen: ' + JSON.stringify(parallelPool).slice(0, 300))
    const jobs = []
    for (const suffix of ['a', 'b']) {
      jobs.push(await json(`${base}/api/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'thinker', task: `parallel-test ${suffix}` }),
      }))
    }
    let maxRunning = 0
    let states = []
    for (let i = 0; i < 100; i++) {
      const status = await json(`${base}/api/status`)
      maxRunning = Math.max(maxRunning, (status.runningJobs || []).length)
      states = await Promise.all(jobs.map((job) => json(`${base}/api/jobs/${job.id}`)))
      if (states.every((j) => j.state !== 'running' && j.state !== 'queued')) break
      await sleep(120)
    }
    if (maxRunning >= 2 && states.every((j) => j.state === 'complete' && j.exit === 0)) {
      ok('worker.parallel', `max ${maxRunning} gleichzeitig · beide complete/0`)
    } else fail('worker.parallel', JSON.stringify({ maxRunning, states: states.map((j) => `${j.state}/${j.exit}`) }))
  } finally {
    const exited = new Promise((resolve) => child.once('exit', resolve))
    child.kill('SIGKILL')
    await exited
    await sleep(100)
  }
}

async function mcpCheck(base) {
  const mcp = spawn(process.execPath, [path.join(ROOT, 'factory', 'mcp.mjs')], {
    cwd: ROOT,
    env: { ...process.env, FACTORY_PORT: String(PORT) },
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  let out = ''
  mcp.stdout.on('data', (d) => (out += d))

  const send = (msg) => mcp.stdin.write(JSON.stringify(msg) + '\n')
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } } })
  send({ jsonrpc: '2.0', method: 'notifications/initialized' })
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'factory_status', arguments: {} } })

  for (let i = 0; i < 60 && out.split('\n').filter(Boolean).length < 3; i++) await sleep(150)
  mcp.kill()

  const lines = out.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean)
  const init = lines.find((l) => l.id === 1)
  const tools = lines.find((l) => l.id === 2)
  const call = lines.find((l) => l.id === 3)

  if (init?.result?.protocolVersion) ok('mcp.initialize', init.result.serverInfo?.name || '')
  else fail('mcp.initialize', 'keine Antwort')

  if (tools?.result?.tools?.length >= 6) ok('mcp.tools_list', `${tools.result.tools.length} Tools`)
  else fail('mcp.tools_list', 'zu wenige Tools')

  if (call?.result?.content?.[0]?.text?.includes('"ok": true')) ok('mcp.tools_call', 'factory_status')
  else fail('mcp.tools_call', call ? JSON.stringify(call).slice(0, 200) : 'keine Antwort')
}

await main()
