// Blocker-Ledger: zaehlt blockierte Missionen und Jobs nach Blocker-Typ.
//
// Zwei Modi, eine Zaehlung:
//   --db <pfad>   liest eine vorhandene Factory-DB (read-only, kein Key, kein Netz)
//   --repro       faehrt den echten Daemon mit Stub-Modell und erzeugt je
//                 belegbarem Typ genau einen blockierten Job, dann dieselbe Zaehlung
//
// Warum das Werkzeug existiert: eine Zahl wie "19 blockierte Missionen" ohne
// Typ, Job-ID und ausloesende Codezeile ist eine Behauptung, kein Befund.
// Jeder Typ hier nennt Guard, Codezeile und einen echten Job als Beleg.
import http from 'node:http'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Die Typen sind die Wahrheit dieser Zaehlung. `match` prueft den Deny-Grund,
// `guard` den Guard-Namen; `code` ist die Zeile, die den Blocker ausloest.
export const BLOCKER_TYPES = Object.freeze([
  {
    key: 'schreibrecht-rolle',
    label: 'Rolle ohne Schreibrecht',
    guard: 'rolle-werkzeug',
    match: /Schreibwerkzeug nur fuer/,
    code: 'factory/lib/hooks.mjs:68',
  },
  {
    key: 'schreibfreigabe',
    label: 'Schreibfreigabe edit fehlt',
    guard: 'schreibfreigabe',
    match: /Schreibfreigabe edit fehlt/,
    code: 'factory/lib/hooks.mjs:113',
  },
  {
    key: 'runtime-datei',
    label: 'Runtime-Datei schreibgeschuetzt',
    guard: 'pfad-grenze',
    match: /^Runtime-Datei ist schreibgeschuetzt:/,
    code: 'factory/lib/hooks.mjs:97',
  },
  {
    key: 'pfad-gesperrt',
    label: 'Pfad gesperrt (Daten/Secrets/Historie/W)',
    guard: 'pfad-grenze',
    match: /^Pfad ist gesperrt:/,
    code: 'factory/lib/hooks.mjs:91',
  },
  {
    key: 'workspace-read-only',
    label: 'Workspace read-only',
    guard: 'pfad-grenze',
    match: /^Workspace ist read-only/,
    code: 'factory/lib/hooks.mjs:93',
  },
  {
    key: 'pfad-ausserhalb',
    label: 'Pfad ausserhalb des Workspaces',
    guard: 'pfad-grenze',
    match: /^Pfad ausserhalb des Workspaces/,
    code: 'factory/lib/hooks.mjs:87',
  },
  {
    key: 'capability-phase',
    label: 'Werkzeug nicht in Rolle oder Phase',
    guard: 'capability',
    match: null,
    code: 'factory/lib/tools.mjs:392',
  },
])

const OTHER = {
  key: 'sonstiges-deny',
  label: 'sonstiger Guard-Deny',
  code: 'factory/lib/hooks.mjs:60',
}

export function typeOfDeny(event) {
  if (!event) return null
  if (event.type === 'capability.denied') return BLOCKER_TYPES.find((type) => type.key === 'capability-phase')
  if (event.type !== 'hook.deny') return null
  const guard = String(event.guard || '')
  const reason = String(event.grund || '')
  return BLOCKER_TYPES.find((type) => type.guard === guard && (!type.match || type.match.test(reason))) || OTHER
}

const parseJson = (text) => {
  try { return JSON.parse(text) } catch { return {} }
}

// Aus einer Fehlermeldung wird ein Typ: Zahlen und IDs fallen weg, damit
// "Mission abc-1 blockiert" und "Mission def-2 blockiert" zusammen zaehlen.
const normalizeError = (text) => String(text || 'ohne Fehlertext')
  .replace(/\b[a-z0-9]{6,}-[a-z0-9]{4,}\b/gi, '<id>')
  .replace(/\d+/g, '<n>')
  .slice(0, 100)

function emptyType(row) {
  return { ...row, jobs: 0, events: 0, evidence: [] }
}

/**
 * Zaehlt eine bestehende DB. Keine Schreiber, kein Daemon, keine API-Keys.
 * @param {string} dbFile
 * @param {{days?: number, limit?: number}} options
 */
export function countDb(dbFile, { days = 7, limit = 40 } = {}) {
  const db = new DatabaseSync(dbFile, { readOnly: true })
  try {
    const cutoff = new Date(Date.now() - Math.max(1, days) * 86400_000).toISOString()
    const byKey = new Map(BLOCKER_TYPES.map((type) => [type.key, emptyType(type)]))
    byKey.set(OTHER.key, emptyType(OTHER))

    const jobs = db.prepare(
      `SELECT id, role, COALESCE(job_kind, 'work') AS job_kind, state, exit, error, mission_id, created_at, finished_at
       FROM jobs WHERE created_at >= ? ORDER BY created_at ASC`,
    ).all(cutoff)
    const jobById = new Map(jobs.map((job) => [job.id, job]))

    const denies = db.prepare(
      `SELECT seq, type, data FROM events
       WHERE type IN ('hook.deny', 'capability.denied') ORDER BY seq ASC`,
    ).all()
    const deniesByJob = new Map()
    for (const row of denies) {
      const data = parseJson(row.data)
      const jobId = data.jobId || data.job_id || null
      if (!jobId) continue
      // Nur Ereignisse zu Jobs im Fenster zaehlen; alte Jobs verfaelschen sonst.
      if (!jobById.has(jobId)) continue
      if (!deniesByJob.has(jobId)) deniesByJob.set(jobId, [])
      deniesByJob.get(jobId).push({ ...data, seq: row.seq, type: row.type })
    }

    const blocked = []
    const deniedButFinished = []
    for (const job of jobs) {
      const events = deniesByJob.get(job.id) || []
      const first = events[0] || null
      if (job.state === 'blocked') {
        const type = typeOfDeny(first) || {
          key: 'ohne-werkzeug-deny',
          label: 'blockiert ohne Werkzeug-Deny',
          code: 'factory/lib/orchestrator.mjs:1107',
        }
        if (!byKey.has(type.key)) byKey.set(type.key, emptyType(type))
        blocked.push({ job, type, event: first })
      } else if (first) {
        deniedButFinished.push({ job, type: typeOfDeny(first), event: first })
      }
    }

    // Ein Typ zaehlt jeden Job, dessen erster Deny zu ihm gehoert; `events`
    // zaehlt alle Denies, damit "einmal gescheitert, dann umgangen" sichtbar bleibt.
    for (const entry of blocked) {
      const type = byKey.get(entry.type.key)
      type.jobs += 1
      type.events += (deniesByJob.get(entry.job.id) || []).length
      type.evidence.push({
        jobId: entry.job.id,
        jobKind: entry.job.job_kind,
        role: entry.job.role,
        state: entry.job.state,
        exit: entry.job.exit,
        missionId: entry.job.mission_id,
        event: entry.event ? entry.event.type : null,
        stage: entry.event ? (entry.event.werkzeug || entry.event.tool || '') : '',
        reason: entry.event ? String(entry.event.grund || '') : String(entry.job.error || ''),
        code: entry.type.code,
      })
    }

    const missions = db.prepare(
      `SELECT id, stage, state, goal, updated_at FROM missions WHERE state = 'blocked' ORDER BY updated_at DESC`,
    ).all()
    const missionGroups = new Map()
    const stageError = db.prepare(
      `SELECT error FROM mission_stages WHERE mission_id = ? AND state = 'blocked' ORDER BY updated_at DESC LIMIT 1`,
    )
    for (const mission of missions) {
      const error = stageError.get(mission.id)?.error || ''
      const key = normalizeError(error)
      if (!missionGroups.has(key)) {
        missionGroups.set(key, { error: key, count: 0, evidence: [] })
      }
      const group = missionGroups.get(key)
      group.count += 1
      if (group.evidence.length < 3) {
        group.evidence.push({ missionId: mission.id, stage: mission.stage, error: String(error).slice(0, 300) })
      }
    }

    return {
      database: dbFile,
      window: { days, from: cutoff },
      totals: {
        missionsBlocked: missions.length,
        jobsBlocked: blocked.length,
        jobsWithDeny: blocked.length + deniedButFinished.length,
        fullMissions: missions.length,
        fullJobs: jobs.length,
      },
      types: [...byKey.values()]
        .filter((type) => type.jobs > 0)
        .sort((a, b) => b.jobs - a.jobs || a.label.localeCompare(b.label)),
      emptyTypes: [...byKey.values()].filter((type) => type.jobs === 0).map((type) => type.key),
      deniedButFinished: deniedButFinished.slice(0, limit).map((entry) => ({
        jobId: entry.job.id,
        role: entry.job.role,
        jobKind: entry.job.job_kind,
        state: entry.job.state,
        type: entry.type.key,
        reason: String(entry.event?.grund || ''),
      })),
      missions: [...missionGroups.values()].sort((a, b) => b.count - a.count),
    }
  } finally {
    db.close()
  }
}

export function renderLedger(report) {
  const lines = []
  lines.push(`DB: ${report.database}`)
  lines.push(`Fenster: ${report.window.days} Tage ab ${report.window.from}`)
  lines.push(`Missionen blockiert: ${report.totals.missionsBlocked} · Jobs blockiert: ${report.totals.jobsBlocked} · Jobs mit Deny: ${report.totals.jobsWithDeny}`)
  lines.push('')
  lines.push('Typ                          Jobs  Denies  Beleg')
  for (const type of report.types) {
    const first = type.evidence[0]
    const proof = first
      ? `job ${first.jobId} · kind=${first.jobKind} · ${first.event || 'kein Trace'}${first.stage ? `:${first.stage}` : ''} · ${first.code}`
      : 'kein Beleg'
    lines.push(`${type.label.padEnd(28)} ${String(type.jobs).padStart(4)}  ${String(type.events).padStart(6)}  ${proof}`)
    for (const extra of type.evidence.slice(1, 3)) {
      lines.push(`${''.padEnd(28)} ${''.padStart(4)}  ${''.padStart(6)}  job ${extra.jobId} · ${extra.event || '-'} · ${extra.code}`)
    }
  }
  if (!report.types.length) lines.push('(kein blockierter Job im Fenster)')
  if (report.missions.length) {
    lines.push('')
    lines.push('Missionen nach Blockade-Grund')
    for (const group of report.missions) {
      lines.push(`  ${String(group.count).padStart(3)}x  ${group.error}`)
      for (const proof of group.evidence) {
        lines.push(`        ${proof.missionId} · Stufe ${proof.stage} · ${proof.error.slice(0, 120)}`)
      }
    }
  }
  if (report.deniedButFinished.length) {
    lines.push('')
    lines.push('Deny, aber Job endete nicht blockiert (Umgehung statt Reparatur)')
    for (const entry of report.deniedButFinished) {
      lines.push(`  job ${entry.jobId} · ${entry.role} · ${entry.type} · ${entry.state} · ${entry.reason.slice(0, 90)}`)
    }
  }
  return lines.join('\n')
}

// ---------------------------------------------------------------------------
// Reproduktion: echter Daemon, echter Guard, Stub-Modell. Keine API-Keys.
// ---------------------------------------------------------------------------
const CASES = [
  {
    key: 'schreibrecht-rolle',
    marker: 'BT-rolle',
    role: 'thinker',
    approvals: [],
    tool: { name: 'write_file', args: { path: 'notes/probe.md', content: 'darf nicht entstehen' } },
  },
  {
    key: 'schreibfreigabe',
    marker: 'BT-freigabe',
    role: 'editor',
    approvals: [],
    tool: { name: 'write_file', args: { path: 'notes/probe.md', content: 'darf nicht entstehen' } },
  },
  {
    key: 'runtime-datei',
    marker: 'BT-runtime',
    role: 'editor',
    approvals: ['edit'],
    tool: { name: 'replace_in_file', args: { path: 'factory/lib/paths.mjs', oldString: 'export const PROTECTED_PATHS', newString: 'export const PROTECTED_PATHS' } },
  },
  {
    key: 'pfad-gesperrt',
    marker: 'BT-gesperrt',
    role: 'editor',
    approvals: ['edit'],
    tool: { name: 'write_file', args: { path: 'factory/data/blocker-probe.txt', content: 'darf nicht entstehen' } },
  },
  {
    key: 'pfad-ausserhalb',
    marker: 'BT-ausserhalb',
    role: 'editor',
    approvals: ['edit'],
    tool: { name: 'write_file', args: { path: '../blocker-probe.txt', content: 'darf nicht entstehen' } },
  },
]

function sanitizedEnv(overrides = {}) {
  const env = { ...process.env }
  for (const key of Object.keys(env)) {
    if (/^(FACTORY_|AGENT_)/.test(key)) continue
    if (/(_API_KEY|_API_KEYS|_BASE_URL)/.test(key)) delete env[key]
  }
  return { ...env, ...overrides }
}

function freePort() {
  return new Promise((resolve) => {
    const probe = http.createServer()
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
}

function startStub() {
  const calls = []
  const server = http.createServer(async (req, res) => {
    if (req.method === 'GET' && req.url.startsWith('/v1/models')) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ data: [{ id: 'stub-model', object: 'model' }] }))
      return
    }
    let raw = ''
    for await (const chunk of req) raw += chunk
    const body = parseJson(raw)
    const messages = Array.isArray(body.messages) ? body.messages : []
    const text = messages.map((message) => (typeof message.content === 'string' ? message.content : '')).join('\n')
    const marker = (text.match(/BT-[a-z-]+/) || [])[0] || ''
    const role = [...text.matchAll(/role="([a-z0-9-]+)"/g)].pop()?.[1] || 'thinker'
    const afterTool = messages.some((message) => message.role === 'tool')
    const testCase = CASES.find((entry) => entry.marker === marker)
    calls.push({ marker, role, afterTool })
    const send = (message, finish) => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        id: `stub-${calls.length}`,
        object: 'chat.completion',
        choices: [{ index: 0, message, finish_reason: finish }],
        usage: { prompt_tokens: 60, completion_tokens: 40 },
      }))
    }
    if (!afterTool && testCase) {
      send({
        role: 'assistant',
        content: null,
        tool_calls: [{
          id: `stub-call-${calls.length}`,
          type: 'function',
          function: { name: testCase.tool.name, arguments: JSON.stringify(testCase.tool.args) },
        }],
      }, 'tool_calls')
      return
    }
    const contract = {
      role,
      status: 'blocked',
      summary: `Stub: ${marker || 'ohne Marker'} am Guard abgewiesen.`,
      evidence: [testCase ? BLOCKER_TYPES.find((type) => type.key === testCase.key)?.code || 'factory/lib/hooks.mjs:60' : 'factory/lib/hooks.mjs:60'],
      scope: 'Nur der Blocker-Beleg; keine Datei wurde geschrieben.',
      acceptance: 'Job endet als blocked, Trace nennt Guard und Grund.',
      board: {
        state: 'blocked',
        summary: 'Guard hat den Schreibversuch abgewiesen.',
        openTasks: [],
        knownIssues: [marker || 'ohne Marker'],
        // Die Contract-Pruefung verlangt eine fremde Rolle: ein Job darf sich
        // nicht selbst als geprueft eintragen.
        checked: [role === 'orchestrator' ? 'thinker' : 'orchestrator'],
        handoff: 'Freigabe oder Reparatur entscheidet der Nutzer.',
      },
    }
    send({
      role: 'assistant',
      content: 'Bericht.\n\nCONTRACT:\n```json\n' + JSON.stringify(contract, null, 2) + '\n```',
    }, 'stop')
  })
  return { server, calls }
}

const waitFor = async (url, tries = 120) => {
  for (let index = 0; index < tries; index += 1) {
    try {
      const response = await fetch(url)
      if (response.ok) return true
    // Sonde: ein noch nicht erreichbarer Dienst ist der Normalfall bis zum Timeout.
    } catch {}
    await sleep(100)
  }
  return false
}

async function reproduce({ keep = false } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'factory-blocker-'))
  const { server: stub, calls } = startStub()
  await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve))
  const stubPort = stub.address().port
  const port = await freePort()
  const base = `http://127.0.0.1:${port}`
  const env = sanitizedEnv({
    FACTORY_PORT: String(port),
    FACTORY_HOST: '127.0.0.1',
    FACTORY_DATA_DIR: dir,
    FACTORY_DB: path.join(dir, 'factory.db'),
    FACTORY_BASE_URL: `http://127.0.0.1:${stubPort}/v1`,
    FACTORY_API_KEY: 'stub-key-123456789',
    FACTORY_MODEL: 'stub-model',
    FACTORY_RPM_LIMIT: '200',
    FACTORY_WORKERS: '1',
    AGNES_BASE_URL: `http://127.0.0.1:${stubPort}/v1`,
    GROQ_BASE_URL: `http://127.0.0.1:${stubPort}/v1`,
    LMSTUDIO_BASE_URL: `http://127.0.0.1:${stubPort}/v1`,
    AGENT_KEYS: '',
    AGENT_KEYS_FILE: '',
    NVIDIA_API_KEY: '',
    NVIDIA_API_KEYS: '',
    NVIDIA_NIM_API_KEY: '',
    AGNES_API_KEY: '',
  })
  let log = ''
  const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
    cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'],
  })
  daemon.stdout.on('data', (chunk) => { log += chunk })
  daemon.stderr.on('data', (chunk) => { log += chunk })
  const json = async (url, options) => {
    const response = await fetch(base + url, options)
    return { status: response.status, data: await response.json().catch(() => ({})) }
  }
  const post = (url, payload) => json(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  })

  try {
    if (!(await waitFor(`${base}/api/health`))) throw new Error(`Daemon startet nicht:\n${log.slice(-2000)}`)
    // Der Pool ist die Routing-Wahrheit; ohne Eintrag endet der Job vor dem Stub.
    const seeded = await post('/api/config/models', {
      provider: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b', pool: true,
    })
    if (!seeded.data?.saved) throw new Error(`Pool-Auswahl fehlgeschlagen: ${JSON.stringify(seeded.data).slice(0, 300)}`)

    const created = []
    for (const testCase of CASES) {
      const queued = await post('/api/jobs', {
        role: testCase.role,
        task: `${testCase.marker}: pruefe den Guard ${testCase.key}`,
        context: 'Stub-Reproduktion eines blockierten Jobs. Keine Datei darf entstehen.',
        approvals: testCase.approvals,
      })
      if (!queued.data?.id) throw new Error(`Job ${testCase.marker} nicht angelegt: ${JSON.stringify(queued.data).slice(0, 300)}`)
      created.push({ testCase, jobId: queued.data.id })
    }

    const terminal = new Set(['complete', 'complete_with_errors', 'blocked', 'failed', 'cancelled', 'invalid_contract'])
    for (const entry of created) {
      let last = null
      for (let index = 0; index < 200; index += 1) {
        last = await json(`/api/jobs/${entry.jobId}`)
        if (terminal.has(last.data?.state)) break
        await sleep(100)
      }
      entry.state = last?.data?.state || 'unbekannt'
      entry.exit = last?.data?.exit ?? null
      entry.error = last?.data?.error || last?.data?.contractError || ''
    }
    return { dir, created, calls, report: countDb(path.join(dir, 'factory.db'), { days: 1 }) }
  } finally {
    daemon.kill('SIGKILL')
    await sleep(200)
    stub.close()
    if (!keep) rmSync(dir, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------------------
async function main() {
  const args = process.argv.slice(2)
  const option = (name, fallback = null) => {
    const index = args.indexOf(`--${name}`)
    return index >= 0 && args[index + 1] ? args[index + 1] : fallback
  }
  if (args.includes('--repro')) {
    const result = await reproduce({ keep: args.includes('--keep') })
    console.log('Reproduktion: echter Daemon, echter Guard, Stub-Modell; keine API-Keys.\n')
    for (const entry of result.created) {
      console.log(`  ${entry.testCase.marker.padEnd(14)} job ${entry.jobId} · state=${entry.state} · exit=${entry.exit}${entry.error ? ` · ${String(entry.error).slice(0, 80)}` : ''}`)
    }
    console.log('')
    console.log(renderLedger(result.report))
    const missing = CASES.filter((testCase) => {
      const type = result.report.types.find((entry) => entry.key === testCase.key)
      return !type || !type.jobs
    })
    console.log('')
    console.log(missing.length
      ? `FAIL  nicht belegt: ${missing.map((entry) => entry.key).join(', ')}`
      : `PASS  alle ${CASES.length} Typen mit je einem blockierten Job belegt`)
    const blocked = result.created.filter((entry) => entry.state === 'blocked').length
    console.log(`INFO  ${blocked}/${result.created.length} Jobs endeten als blocked`)
    if (result.dir) console.log(`DB   ${path.join(result.dir, 'factory.db')}`)
    process.exit(missing.length || blocked === 0 ? 1 : 0)
  }

  const dbFile = path.resolve(option('db', process.env.FACTORY_DB || path.join(ROOT, 'factory', 'data', 'factory.db')))
  const days = Number(option('days', '7')) || 7
  const report = countDb(dbFile, { days })
  if (args.includes('--json')) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    console.log(renderLedger(report))
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
}
