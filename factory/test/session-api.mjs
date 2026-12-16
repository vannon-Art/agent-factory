// Integrationsbeweis fuer den Session-Manager: echte HTTP-API, echter Daemon,
// lokaler OpenAI-kompatibler Stub. Kein Mock der Session-Routen.
import http from 'node:http'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { assureOwnDaemon, portHold } from './lib/daemon-identity.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.session-api')
const PORT = 7806
const BASE = `http://127.0.0.1:${PORT}`
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })

// Der Port gehoert dieser Suite. Ist er belegt, liegt dort ein fremder Prozess:
// ein Start gegen ihn waere kein Test, sondern ein Vergleich mit einem
// Unbekannten. Deshalb ein namentlicher FAIL statt neun Sammelfehler.
const held = await portHold(PORT)
if (held) {
  console.log(`FAIL  session.api.port — ${held}; die Suite startet keinen zweiten Daemon auf einem fremden Port.`)
  process.exit(1)
}

const stub = http.createServer(async (req, res) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  let parsed = {}
  // Testaufbau: Fehler absichtlich ignoriert
  try { parsed = JSON.parse(raw) } catch {}
  const messages = parsed.messages || []
  const text = messages.map((message) => typeof message.content === 'string' ? message.content : '').join('\n')
  const role = [...text.matchAll(/role="([a-z0-9-]+)"/g)].at(-1)?.[1] || 'thinker'
  const hasTool = messages.some((message) => message.role === 'tool')
  // Ein resumed Manager hat die Kind-Ergebnisse bereits im Prompt. Er darf
  // nicht erneut delegieren, sondern antwortet direkt mit dem finalen Contract.
  const resumed = text.includes('DELEGATIONS-RUNDE')
  // Der code-researcher ist in dieser Kette der Leaf. Er antwortet direkt mit
  // dem Contract; das Werkzeug-Loop wird am ersten thinker-Job geprueft. So
  // bleibt die RPM-Budgetierung des echten Providers im Testfenster.
  if (!hasTool && !resumed && role !== 'code-researcher') {
    const nextRole = { orchestrator: 'department-manager', 'department-manager': 'team-lead', 'team-lead': 'code-researcher' }[role]
    const delegation = Boolean(nextRole)
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      id: 'session-api-tool',
      choices: [{
        index: 0,
        message: {
          role: 'assistant',
          content: null,
          tool_calls: [{
            id: 'session-api-1',
            type: 'function',
            function: delegation
              ? { name: 'dispatch_job', arguments: JSON.stringify({ role: nextRole, task: `Delegation von ${role}: pruefe die Session-API. role="${nextRole}"`, acceptance: `${nextRole} liefert einen Contract mit Status complete und mindestens einem Evidenz-Eintrag.` }) }
              : { name: 'read_file', arguments: JSON.stringify({ path: 'factory/config.json' }) },
          }],
        },
        finish_reason: 'tool_calls',
      }],
      usage: { prompt_tokens: 5, completion_tokens: 5 },
    }))
    return
  }
  const contract = {
    role,
    status: 'complete',
    summary: role === 'code-researcher'
      ? 'Session-API-Stub: Delegationskette geprueft.'
      : `Session-API-Stub für ${role} hat die Konfiguration gelesen.`,
    evidence: [{ path: 'factory/config.json', line: 1, note: 'Session-API-Test' }],
    scope: 'Session-Manager und ein kleiner Batch.',
    acceptance: 'Session, Job, Digest und Batch sind per HTTP belegt.',
    ...(role === 'crosscheck' || role === 'red-team' ? { verdict: 'pass', findings: [] } : {}),
    board: {
      state: 'done',
      summary: 'Session-API-Test abgeschlossen.',
      openTasks: [],
      knownIssues: [],
      checked: role === 'orchestrator' ? ['thinker'] : ['orchestrator'],
      handoff: 'Keine offenen Punkte.',
    },
  }
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({
    id: 'session-api-contract',
    choices: [{
      index: 0,
      message: { role: 'assistant', content: `Bericht.\n\nCONTRACT:\n\`\`\`json\n${JSON.stringify(contract, null, 2)}\n\`\`\`` },
      finish_reason: 'stop',
    }],
    usage: { prompt_tokens: 8, completion_tokens: 12 },
  }))
})

let stubClosed = false
const listen = () => new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve))
await listen()
const stubBase = `http://127.0.0.1:${stub.address().port}/v1`

const json = async (url, options) => {
  const response = await fetch(url, options)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(`${url} -> ${response.status} ${data.error || ''}`)
  return data
}
const post = (url, body) => json(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})
// Fuer Faelle, deren Antwort auch ein Fehler sein darf: der Status ist Teil
// des Ergebnisses, nicht ein Abbruch. Sonst stirbt die ganze Suite an einer
// erwartbaren Antwort und 36 spaetere Pruefungen laufen nie.
const postRaw = async (url, body) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: response.status, body: await response.json().catch(() => ({})) }
}
const waitFor = async (url) => {
  for (let i = 0; i < 300; i++) {
    // Testaufbau: Fehler absichtlich ignoriert
    try { if ((await fetch(url)).ok) return true } catch {}
    await sleep(100)
  }
  return false
}
const waitJob = async (id) => {
  let last = null
  for (let i = 0; i < 160; i++) {
    last = await json(`${BASE}/api/jobs/${id}`)
    if (!['running', 'queued', 'waiting'].includes(last.state)) return last
    await sleep(100)
  }
  return last
}

const env = {
  ...process.env,
  FACTORY_PORT: String(PORT),
  FACTORY_HOST: '127.0.0.1',
  FACTORY_DATA_DIR: path.relative(ROOT, TMP),
  FACTORY_DB: path.relative(ROOT, path.join(TMP, 'factory.db')),
  FACTORY_RUN_SOURCE: 'session-api',
  FACTORY_PROVIDER: 'nvidia',
  FACTORY_MODEL: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  FACTORY_WORKERS: '3',
  FACTORY_RPM_LIMIT: '100',
  FACTORY_BASE_URL: stubBase,
  // Der Metadata-Abruf ignorieren FACTORY_BASE_URL bewusst (offizielle Quelle),
  // also muss die Provider-eigene Base zeigen, wohin der Test will: auf den
  // Stub. Sonst holt der Test die echten /models von api.nvidia.com — dort ist
  // der Endpunkt oeffentlich, und ein geschlossener Stub beweist dann nichts.
  NVIDIA_BASE_URL: stubBase,
  NVIDIA_API_KEY: 'nvapi-session-api-123456',
  NVIDIA_NIM_API_KEY: '',
  NVIDIA_API_KEYS: '',
  FACTORY_API_KEY: '',
  AGENT_KEYS: '',
  AGENT_KEYS_FILE: '',
  AGNES_API_KEY: '',
  OPENROUTER_API_KEY: '',
  GROQ_API_KEY: '',
}
const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
  cwd: ROOT,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
  detached: process.platform !== 'win32',
})
let daemonLog = ''
daemon.stdout.on('data', (data) => (daemonLog += data))
daemon.stderr.on('data', (data) => (daemonLog += data))

try {
  if (!(await waitFor(`${BASE}/api/health`))) throw new Error(`Daemon nicht erreichbar:\n${daemonLog.slice(-3000)}`)
  // 200 auf `/api/health` beweist nur, dass irgendwer antwortet. Ohne diesen
  // Vergleich lief die Suite gegen einen fremden Daemon weiter und jeder Job
  // starb mit `Provider nicht erreichbar (netz)`.
  const own = await assureOwnDaemon(BASE, daemon.pid)
  if (!own.ok) throw new Error(own.reason)

  // Seit S1 ist FACTORY_MODEL nur noch Praeferenz; ohne Pool-Eintrag gibt es
  // keinen routbaren Kandidaten und jeder Job stirbt mit Exit 94 (Route erschoepft). Das Modell
  // wird deshalb wie im e2e explizit in den Pool gelegt.
  const seeded = await post(`${BASE}/api/config/models`, {
    provider: 'nvidia',
    model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    pool: true,
  })
  if (!seeded.saved) throw new Error(`Pool-Auswahl fehlgeschlagen: ${JSON.stringify(seeded).slice(0, 300)}`)

  const capabilityApi = await json(`${BASE}/api/capabilities`)
  const nvidiaCapability = capabilityApi.capabilities?.find((entry) => entry.provider === 'nvidia')
  ok('session.api.capabilities', capabilityApi.capabilities?.length >= 12 && nvidiaCapability?.trust === 'declared' && nvidiaCapability?.maxInputTokens > 0, `${capabilityApi.capabilities?.length} Rows · ${nvidiaCapability?.trust}`)
  // Der offene Fall: `NVIDIA_BASE_URL` zeigt auf den Stub dieser Suite
  // (`capability-store.mjs:195` liest `providerModel().baseUrl`, nicht
  // FACTORY_BASE_URL). Der Stub ist offen, also MUSS die Route 200 liefern.
  // Ein 502 hier ist ein Fehlschlag, kein zulaessiger zweiter Ausgang: sonst
  // beweist die Pruefung nur, dass irgendwer geantwortet hat. Der 502-Fall
  // steht am Ende der Suite als eigener Fall `capabilities_unreachable_typed`,
  // nachdem der Stub geschlossen wurde.
  const capabilityRefresh = await postRaw(`${BASE}/api/capabilities/refresh`, { provider: 'nvidia' })
  const refreshOk = capabilityRefresh.body || {}
  ok('session.api.capabilities_refresh',
    capabilityRefresh.status === 200 && refreshOk.provider === 'nvidia' &&
      Array.isArray(refreshOk.updated) && Array.isArray(refreshOk.skipped),
    `HTTP ${capabilityRefresh.status} · ${refreshOk.code || `updated=${refreshOk.updated?.length} skipped=${refreshOk.skipped?.length}`}`)


  const session = await post(`${BASE}/api/sessions`, { name: 'API-Beweis', project: 'factory' })
  ok('session.api.create', session.id?.startsWith('session-') && session.project === 'factory', session.id)
  const missionList = await json(`${BASE}/api/missions`)
  ok('session.api.missions_list', Array.isArray(missionList.missions), String(missionList.missions?.length))
  const badMission = await fetch(`${BASE}/api/missions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: session.id }),
  })
  ok('session.api.mission_bad_input', badMission.status === 400, `HTTP ${badMission.status}`)

  const job = await post(`${BASE}/api/jobs`, {
    role: 'thinker',
    task: 'Session-API: pruefe die Konfiguration und liefere den Contract.',
    sessionId: session.id,
  })
  ok('session.api.job_session', job.sessionId === session.id, job.id)

  const done = await waitJob(job.id)
  ok('session.api.job_complete', done.state === 'complete' && done.exit === 0, `${done.state}/${done.exit} ${done.contractError || done.error || ''}`)

  const detail = await json(`${BASE}/api/sessions/${session.id}`)
  ok('session.api.note', detail.session?.notes >= 1, JSON.stringify({ notes: detail.session?.notes, bytes: detail.session?.bytes }))
  ok('session.api.digest_budget', detail.digest?.bytes <= detail.digest?.budget, `${detail.digest?.bytes}/${detail.digest?.budget} B`)
  ok('session.api.digest_content', String(detail.digest?.text || '').includes('Session-API-Stub'), detail.digest?.text?.slice(0, 160))

  const swarm = await post(`${BASE}/api/sessions/${session.id}/swarm`, {
    goal: 'Kleiner API-Batch fuer den Session-Manager.',
    collectors: 1,
    thinkers: 1,
    editors: 0,
    reviewers: 1,
  })
  ok('session.api.swarm_count', swarm.jobs?.length === 3, JSON.stringify(swarm.policy))
  ok('session.api.swarm_session', swarm.jobs?.every((entry) => entry.sessionId === session.id), swarm.jobs?.map((entry) => entry.sessionId).join(', '))
  const swarmDone = await Promise.all(swarm.jobs.map((entry) => waitJob(entry.id)))
  ok('session.api.swarm_complete', swarmDone.every((entry) => entry.state === 'complete' && entry.exit === 0), swarmDone.map((entry) => `${entry.role}:${entry.state}/${entry.exit}`).join(' · '))

  const hierarchy = await post(`${BASE}/api/sessions/${session.id}/swarm`, {
    goal: 'Hierarchischer Projektauftrag fuer den Orchestrator.',
    hierarchical: true,
  })
  ok('session.api.hierarchy_job', hierarchy.jobs?.length === 1 && hierarchy.jobs[0]?.role === 'orchestrator', JSON.stringify(hierarchy.jobs?.map((j) => j.role)))
  const hierarchyDone = await waitJob(hierarchy.jobs[0].id)
  ok('session.api.hierarchy_complete', hierarchyDone.state === 'complete' && hierarchyDone.exit === 0, `${hierarchyDone.state}/${hierarchyDone.exit} ${hierarchyDone.contractError || ''}`)
  const hierarchyTrace = await json(`${BASE}/api/trace?limit=300`)
  const childEvent = hierarchyTrace.events.find((event) => event.type === 'job.queued' && event.parentId === hierarchy.jobs[0].id)
  ok('session.api.hierarchy_dispatch', childEvent?.role === 'department-manager', JSON.stringify(childEvent || null))
  if (childEvent) {
    const childDone = await waitJob(childEvent.jobId)
    ok('session.api.hierarchy_child', childDone.state === 'complete' && childDone.exit === 0, `${childDone.role}:${childDone.state}/${childDone.exit}`)
    const childTrace = await json(`${BASE}/api/trace?limit=400`)
    const teamEvent = childTrace.events.find((event) => event.type === 'job.queued' && event.parentId === childEvent.jobId)
    ok('session.api.hierarchy_team', teamEvent?.role === 'team-lead', JSON.stringify(teamEvent || null))
    if (teamEvent) {
      const teamDone = await waitJob(teamEvent.jobId)
      ok('session.api.hierarchy_team_done', teamDone.state === 'complete' && teamDone.exit === 0, `${teamDone.role}:${teamDone.state}/${teamDone.exit}`)
      const teamTrace = await json(`${BASE}/api/trace?limit=500`)
      const devEvent = teamTrace.events.find((event) => event.type === 'job.queued' && event.parentId === teamEvent.jobId)
      ok('session.api.hierarchy_dev', devEvent?.role === 'code-researcher', JSON.stringify(devEvent || null))
      if (devEvent) {
        const devDone = await waitJob(devEvent.jobId)
        ok('session.api.hierarchy_dev_done', devDone.state === 'complete' && devDone.exit === 0, `${devDone.role}:${devDone.state}/${devDone.exit}`)
      }
    }
  }

  // Die Rollenauswahl schickt `role:"orchestrator"`; der Batch-Endpunkt muss
  // daraus einen expliziten, persistierten Orchestrator-Run machen, nicht nur
  // eine Session-ID an die flachen Jobs haengen.
  const picked = await post(`${BASE}/api/sessions/${session.id}/swarm`, {
    goal: 'Orchestrator aus der Rollenauswahl starten.',
    role: 'orchestrator',
  })
  ok('session.api.swarm_orchestrator_job', picked.jobs?.length === 1 && picked.jobs[0]?.role === 'orchestrator' && picked.policy?.orchestrator === true, JSON.stringify({ jobs: picked.jobs?.map((entry) => entry.role), policy: picked.policy }))
  const pickedDone = await waitJob(picked.jobs[0].id)
  const pickedAgents = await json(`${BASE}/api/agents`)
  const pickedAgent = (pickedAgents.agents || []).find((agent) => agent.id === pickedDone.agentId)
  ok('session.api.swarm_orchestrator_agent', pickedDone.state === 'complete' && pickedDone.exit === 0 && pickedAgent?.role === 'orchestrator' && pickedAgent.state === 'active', JSON.stringify({ state: pickedDone.state, exit: pickedDone.exit, agentId: pickedDone.agentId, agent: pickedAgent?.role || null, agentState: pickedAgent?.state || null }))
  const pickedTrace = await json(`${BASE}/api/trace?limit=700`)
  const pickedRun = pickedTrace.events.find((event) => event.type === 'agent.run' && event.jobId === picked.jobs[0].id && event.agentId === pickedDone.agentId)
  ok('session.api.swarm_orchestrator_run', Boolean(pickedRun) && pickedDone.sessionId === session.id, JSON.stringify(pickedRun || null))
  const pickedChild = pickedTrace.events.find((event) => event.type === 'job.queued' && event.parentId === picked.jobs[0].id)
  ok('session.api.swarm_orchestrator_child', pickedChild?.role === 'department-manager', JSON.stringify(pickedChild || null))

  // Der boolesche Alias muss denselben Wurzel-Run erzeugen wie die
  // Rollenauswahl. Ein reiner Rollen-Test wuerde einen spaeteren Refactor des
  // Alias still durchlassen.
  const pickedBool = await post(`${BASE}/api/sessions/${session.id}/swarm`, {
    goal: 'Orchestrator per booleschem Alias starten.',
    orchestrator: true,
  })
  const boolDone = await waitJob(pickedBool.jobs[0].id)
  ok('session.api.swarm_orchestrator_bool', pickedBool.jobs?.length === 1 && pickedBool.jobs[0]?.role === 'orchestrator' && pickedBool.policy?.orchestrator === true && boolDone.state === 'complete' && boolDone.exit === 0, JSON.stringify({ jobs: pickedBool.jobs?.map((entry) => entry.role), state: boolDone.state, exit: boolDone.exit, error: boolDone.error || null, contractError: boolDone.contractError || null }))

  const after = await json(`${BASE}/api/sessions/${session.id}`)
  ok('session.api.jobs_counted', after.session?.jobs >= 4, String(after.session?.jobs))

  const closed = await post(`${BASE}/api/sessions/${session.id}/close`, {})
  ok('session.api.close',
    closed.state === 'archived' && Boolean(closed.archivedAt) && Boolean(closed.expiresAt),
    `${closed.state} · ${closed.archivedAt} · ${closed.expiresAt}`)
  const rejectedJob = await fetch(`${BASE}/api/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'thinker', task: 'darf nicht starten', sessionId: session.id }),
  })
  ok('session.api.archived_rejects_job', rejectedJob.status === 400, `HTTP ${rejectedJob.status}`)
  const rejectedIntake = await fetch(`${BASE}/api/intake`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ task: 'archiviertes Intake ablehnen', mode: 'quick', sessionId: session.id }),
  })
  const rejectedIntakeBody = await rejectedIntake.json().catch(() => ({}))
  ok('session.api.archived_rejects_intake',
    rejectedIntake.status === 400 && rejectedIntakeBody.code === 'bad_request' && rejectedIntakeBody.feld === 'sessionId' && /geschlossen/.test(rejectedIntakeBody.error || ''),
    `HTTP ${rejectedIntake.status} ${JSON.stringify(rejectedIntakeBody)}`)
  const { jobInputProblem } = await import('../server/routes/flow.mjs')
  let infraFailure = null
  try {
    jobInputProblem({ role: 'thinker', task: 'Infrastrukturfehler nicht als Feldfehler', sessionId: 'guard-test' }, () => {
      throw new Error('DB kaputt')
    })
  } catch (error) {
    infraFailure = error
  }
  ok('session.api.flow_infra_not_field',
    infraFailure?.message === 'DB kaputt' && !infraFailure?.feld,
    `${infraFailure?.message}/${infraFailure?.feld || 'kein Feld'}`)
  const rejectedSwarm = await fetch(`${BASE}/api/sessions/${session.id}/swarm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ goal: 'darf nicht starten', collectors: 1, thinkers: 0, editors: 0, reviewers: 1 }),
  })
  ok('session.api.archived_rejects_swarm', rejectedSwarm.status === 409, `HTTP ${rejectedSwarm.status}`)
  const rejectedOrchestrator = await fetch(`${BASE}/api/sessions/${session.id}/swarm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ goal: 'darf nicht als Orchestrator starten', role: 'orchestrator' }),
  })
  ok('session.api.archived_rejects_orchestrator', rejectedOrchestrator.status === 409, `HTTP ${rejectedOrchestrator.status}`)
  const malformedSwarm = await fetch(`${BASE}/api/sessions/${session.id}/swarm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{',
  })
  ok('session.api.archived_before_body', malformedSwarm.status === 409, `HTTP ${malformedSwarm.status}`)
  const rejectedMission = await fetch(`${BASE}/api/missions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ goal: 'darf als Archiv keine Mission starten', sessionId: session.id }),
  })
  const missionsAfter = await json(`${BASE}/api/missions`)
  ok('session.api.archived_rejects_mission',
    rejectedMission.status === 409 && !(missionsAfter.missions || []).some((entry) => entry.sessionId === session.id && entry.goal === 'darf als Archiv keine Mission starten'),
    `HTTP ${rejectedMission.status}, missions=${(missionsAfter.missions || []).length}`)

  // Der Lifecycle endet nicht beim Archivieren: Restore muss die Session
  // wieder benutzbar machen, Delete muss sie samt Verlauf entfernen.
  const restored = await post(`${BASE}/api/sessions/${session.id}/restore`, {})
  ok('session.api.restore',
    restored.state === 'active' && restored.archivedAt === null && restored.expiresAt === null,
    `${restored.state} · ${restored.archivedAt} · ${restored.expiresAt}`)
  const archivedAgain = await post(`${BASE}/api/sessions/${session.id}/archive`, {})
  ok('session.api.archive',
    archivedAgain.state === 'archived' && Boolean(archivedAgain.archivedAt) && Boolean(archivedAgain.expiresAt),
    `${archivedAgain.state} · ${archivedAgain.expiresAt}`)
  // Loeschen braucht die Bestaetigung im Request: ohne confirm=1 bleibt die
  // Session (400), mit confirm=1 ist sie weg (200, danach 404).
  const unconfirmedResponse = await fetch(`${BASE}/api/sessions/${session.id}`, { method: 'DELETE' })
  const stillThereResponse = await fetch(`${BASE}/api/sessions/${session.id}`)
  ok('session.api.delete_requires_confirm',
    unconfirmedResponse.status === 400 && stillThereResponse.status === 200,
    `DELETE ${unconfirmedResponse.status}, GET ${stillThereResponse.status}`)
  const deletedResponse = await fetch(`${BASE}/api/sessions/${session.id}?confirm=1`, { method: 'DELETE' })
  const deletedBody = await deletedResponse.json().catch(() => ({}))
  const goneResponse = await fetch(`${BASE}/api/sessions/${session.id}`)
  ok('session.api.delete',
    deletedResponse.status === 200 && deletedBody.deleted === true && goneResponse.status === 404,
    `DELETE ${deletedResponse.status}, GET ${goneResponse.status}, deleted=${deletedBody.deleted}`)

  // Der Fehlerpfad des Capability-Abrufs, ohne fremden Port: Der Stub hielt
  // diesen Port, jetzt schliessen wir ihn. Der Port ist danach garantiert zu
  // und gehoert keiner fremden Anwendung — anders als 1234 oder 11434, wo bei
  // einem Entwickler ein lokales Modell laufen kann.
  // `close()` allein reicht nicht: eine offene Keep-Alive-Verbindung des
  // Daemons beantwortet die Anfrage weiter, obwohl der Port zu ist. Erst alle
  // Verbindungen kappen, dann den Listener schliessen.
  stub.closeAllConnections?.()
  await new Promise((resolve) => stub.close(resolve))
  stubClosed = true
  const closedProvider = await postRaw(`${BASE}/api/capabilities/refresh`, { provider: 'nvidia' })
  ok('session.api.capabilities_unreachable_typed',
    closedProvider.status === 502 &&
    closedProvider.body?.code === 'capabilities.unreachable' &&
    closedProvider.body?.error !== 'fetch failed' &&
    /nicht erreichbar/.test(String(closedProvider.body?.error || '')),
    `HTTP ${closedProvider.status} · ${closedProvider.body?.code || 'kein Code'} · ${closedProvider.body?.error || ''}`)
} catch (error) {
  failed += 1
  console.error(`FAIL  session.api.lauf — ${error.message}`)
  if (daemonLog) console.error(daemonLog.slice(-3000))
} finally {
  const exited = new Promise((resolve) => daemon.once('exit', resolve))
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(daemon.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    try { process.kill(-daemon.pid, 'SIGKILL') } catch { daemon.kill('SIGKILL') }
  }
  await Promise.race([exited, sleep(5000)])
  // Der Health-Endpunkt darf nach dem Kill nicht mehr antworten. Sonst hat
  // ein Worker den Parent ueberlebt und blockiert den naechsten Lauf auf 7806.
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(`${BASE}/api/health`)
      await sleep(100)
    } catch { break }
  }
  if (!stubClosed) await new Promise((resolve) => stub.close(resolve))
  for (let i = 0; i < 40; i++) {
    try { await rm(TMP, { recursive: true, force: true }); break } catch { await sleep(250) }
  }
}

if (failed) {
  console.error(`${failed} Session-API-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Session-API-Pruefungen grün')
