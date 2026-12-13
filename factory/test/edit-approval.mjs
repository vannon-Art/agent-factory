// Edit-Freigaben ueber echtes HTTP: `POST /api/jobs/:id/release` existierte,
// aber `edit` stand in keiner Whitelist — eine Schreibfreigabe war damit
// nirgends erteilbar, auch nicht im e2e. Dieser Test faehrt den echten Daemon
// und prueft Erteilen, Rollenbindung, Ablehnung und Trace.
import { spawn } from 'node:child_process'
import http from 'node:http'
import path from 'node:path'
import { mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { preToolUse } from '../lib/hooks.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.edit-approval')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let failed = 0
let checks = 0
const baseOk = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

async function freePort() {
  const probe = http.createServer()
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const port = probe.address().port
  await new Promise((resolve) => probe.close(resolve))
  return port
}

const ok = (name, condition, detail = '') => { checks += 1; baseOk(name, condition, detail) }

const waitFor = async (url, tries = 100) => {
  for (let i = 0; i < tries; i++) {
    try {
      const response = await fetch(url)
      if (response.ok) return true
    // Testaufbau: Fehler absichtlich ignoriert
    } catch {}
    await sleep(100)
  }
  return false
}

await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
const WS_E = path.join(TMP, 'ws-e')
await mkdir(WS_E, { recursive: true })
const port = await freePort()
const base = `http://127.0.0.1:${port}`
const env = {
  ...process.env,
  FACTORY_PORT: String(port),
  FACTORY_HOST: '127.0.0.1',
  FACTORY_DATA_DIR: path.relative(ROOT, TMP),
  FACTORY_DB: path.relative(ROOT, path.join(TMP, 'factory.db')),
  FACTORY_WORKERS: '0',
  FACTORY_WORKSPACES: `E=${WS_E}|rw`,
  FACTORY_API_KEY: '',
  AGENT_KEYS: '',
  AGENT_KEYS_FILE: '',
  NVIDIA_API_KEY: '',
  NVIDIA_API_KEYS: '',
  NVIDIA_NIM_API_KEY: '',
  AGNES_API_KEY: '',
}
delete env.FACTORY_MODEL
const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] })
let log = ''
daemon.stdout.on('data', (chunk) => { log += chunk })
daemon.stderr.on('data', (chunk) => { log += chunk })

const json = async (url, options) => {
  const response = await fetch(base + url, options)
  const data = await response.json().catch(() => ({}))
  return { status: response.status, data }
}
const post = (url, body) => json(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

try {
  ok('edit.daemon', await waitFor(`${base}/api/health`), `Port ${port}`)

  const editorJob = await post('/api/jobs', { role: 'editor', task: 'edit-approval: Schreibfreigabe erteilen' })
  const editorId = editorJob.data?.id
  const granted = await post(`/api/jobs/${editorId}/release`, { scope: 'edit', note: 'e2e-Schreibfreigabe' })
  ok('edit.http_grant', granted.status === 200 && Array.isArray(granted.data?.approvals) && granted.data.approvals.includes('edit'), JSON.stringify({ status: granted.status, approvals: granted.data?.approvals, error: granted.data?.error }))

  const reread = await json(`/api/jobs/${editorId}`)
  ok('edit.http_persisted', Array.isArray(reread.data?.approvals) && reread.data.approvals.includes('edit'), JSON.stringify(reread.data?.approvals))

  const again = await post(`/api/jobs/${editorId}/release`, { scope: 'edit' })
  ok('edit.http_idempotent', again.status === 200 && again.data?.approvals?.filter((scope) => scope === 'edit').length === 1, JSON.stringify(again.data?.approvals))

  const thinkerJob = await post('/api/jobs', { role: 'thinker', task: 'edit-approval: falsche Rolle' })
  const denied = await post(`/api/jobs/${thinkerJob.data?.id}/release`, { scope: 'edit' })
  ok('edit.http_reject_non_writer', denied.status === 400 && /Schreibrolle/.test(denied.data?.error || ''), JSON.stringify({ status: denied.status, error: denied.data?.error }))

  const bogus = await post(`/api/jobs/${editorId}/release`, { scope: 'root' })
  ok('edit.http_reject_unknown_scope', bogus.status === 400 && /Freigabe-Scope nicht erlaubt/.test(bogus.data?.error || ''), JSON.stringify({ status: bogus.status, error: bogus.data?.error }))

  const trace = await json('/api/trace?limit=200')
  const events = (trace.data?.events || []).filter((event) => event.type === 'job.release' && event.jobId === editorId)
  ok('edit.trace', events.length >= 1 && events.some((event) => (event.approvals || []).includes('edit')), JSON.stringify(events.slice(0, 1)))

  const hook = await preToolUse({ tool: 'release_job', args: { job_id: editorId, scope: 'edit' }, context: { role: 'team-lead', jobId: 'job-parent' } })
  ok('edit.hook_allows', hook.allow === true, JSON.stringify(hook))

  // Auto-Freigabe im Workspace: der Betreiber hat E als schreibbar registriert
  // (`|rw`). Ein Editor-Job dort bekommt `edit` ohne release-Aufruf; ein
  // Denker im selben Workspace und ein Editor ohne Workspace bekommen nichts.
  const wsEditor = await post('/api/jobs', { role: 'editor', task: 'edit-approval: auto workspace', workspace: 'E' })
  ok('edit.workspace_auto_edit', Array.isArray(wsEditor.data?.approvals) && wsEditor.data.approvals.includes('edit'), JSON.stringify(wsEditor.data?.approvals))
  const wsThinker = await post('/api/jobs', { role: 'thinker', task: 'edit-approval: kein editor', workspace: 'E' })
  ok('edit.workspace_auto_no_edit_for_non_writer', !(wsThinker.data?.approvals || []).includes('edit'), JSON.stringify(wsThinker.data?.approvals))
  const plainEditor = await post('/api/jobs', { role: 'editor', task: 'edit-approval: standardbaum' })
  ok('edit.workspace_auto_absent_default', !(plainEditor.data?.approvals || []).includes('edit'), JSON.stringify(plainEditor.data?.approvals))

  // Agenten-gesteuerte Freigabe: `release_job` ist ein Manager-Werkzeug. Ein
  // Denker darf nicht freigeben, ein Team-Lead schon — und danach darf der
  // Editor mit der persisted Freigabe schreiben.
  const agentDeny = await preToolUse({ tool: 'release_job', args: { job_id: editorId, scope: 'edit' }, context: { role: 'thinker', jobId: 'job-x' } })
  ok('edit.agent_release_denied_for_non_manager', agentDeny.allow === false, JSON.stringify(agentDeny))
  const writeAfter = await preToolUse({ tool: 'write_file', args: { path: 'a.txt' }, context: { role: 'editor', workspaceRoot: TMP, factoryWorktree: TMP, approvals: reread.data?.approvals || [] } })
  ok('edit.write_after_agent_release', writeAfter.allow === true, JSON.stringify(writeAfter))
} catch (error) {
  failed += 1
  console.log('FAIL  edit.exception — ' + (error.stack || error.message))
  if (log) console.log(log.slice(-2000))
} finally {
  daemon.kill('SIGKILL')
  await sleep(200)
  await rm(TMP, { recursive: true, force: true })
}

console.log(failed === 0 ? `\nPASS  edit-approval (${checks} Pruefungen, 0 Fehler)` : `\nFAIL  edit-approval (${failed} Fehler)`)
process.exit(failed === 0 ? 0 : 1)
