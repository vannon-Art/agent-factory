// Pflichtfaelle fuer GitHub-Anbindung und Branch-Pipeline: ehrliche Parser,
// feste Argumentlisten ohne Shell, API-Routen mit injiziertem Runner und die
// Guards (unbekannter Workspace, schreibgeschuetzt, falsche Bodies).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { createWorkspaceRegistry } from '../../factory/runtime/workspaces.mjs'
import { createStoreRouter } from '../../factory/runtime/store-router.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'
import { ensureFactoryHome } from '../../factory/core/factory-home.mjs'
import {
  branchNameError, commitMessageError, gitStatus, isGithubHost, parseGhAuthStatus, parseRemoteUrl, redactCredentials,
  runBranchPipeline, factoryBranchName, sanitizeRemoteUrl,
} from '../../factory/api/github.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const required = [
  'api.github.branch_and_message_validation',
  'api.github.remote_url_and_auth_parsing',
  'api.github.pipeline_steps_with_fake_runner',
  'api.github.pipeline_stops_at_failed_preflight',
  'api.github.routes_status_connect_pipeline',
  'api.github.pipeline_route_guards',
  'api.github.pipeline_default_factory_branch',
  'api.github.remote_credentials_never_exposed',
]

test('api.github.branch_and_message_validation', () => {
  eq(branchNameError(''), 'Branch-Name fehlt.')
  eq(branchNameError('feature/bericht'), '')
  eq(branchNameError('sammel'), '')
  notOk(branchNameError('-x') === '', 'fuehrendes Minus ist verboten')
  notOk(branchNameError('a..b') === '', 'doppelter Punkt ist verboten')
  notOk(branchNameError('mit leerzeichen') === '')
  notOk(branchNameError('a//b') === '')
  includes(branchNameError('x'.repeat(81)), 'zu lang')
  eq(commitMessageError('Ein Satz.'), '')
  eq(commitMessageError(''), 'Commit-Nachricht fehlt.')
  includes(commitMessageError('a\nb'), 'einer Zeile')
  includes(commitMessageError('x'.repeat(201)), 'zu lang')
})

test('api.github.remote_url_and_auth_parsing', () => {
  eq(parseRemoteUrl('https://github.com/vannon-Art/agent-factory.git'), { host: 'github.com', owner: 'vannon-Art', repo: 'agent-factory' })
  eq(parseRemoteUrl('git@github.com:owner/repo.git'), { host: 'github.com', owner: 'owner', repo: 'repo' })
  eq(parseRemoteUrl('https://user:token@github.com/o/r'), { host: 'github.com', owner: 'o', repo: 'r' })
  eq(parseRemoteUrl('kein remote'), null)
  eq(parseRemoteUrl(''), null)
  eq(parseRemoteUrl('https://github.com/nur-ein-name'), null)
  ok(isGithubHost('github.com'))
  ok(isGithubHost('WWW.GitHub.com'))
  notOk(isGithubHost('gitlab.com'))
  const loggedIn = parseGhAuthStatus({ status: 0, stdout: 'github.com\n  Logged in to github.com account octocat (keyring)\n  Token scopes: repo, read:org', stderr: '' })
  eq(loggedIn, { authenticated: true, user: 'octocat', scopes: ['repo', 'read:org'] })
  const loggedOut = parseGhAuthStatus({ status: 1, stdout: '', stderr: 'You are not logged into any GitHub hosts.' })
  eq(loggedOut, { authenticated: false, user: null, scopes: [] })
  eq(parseGhAuthStatus({ status: 0, stdout: 'irgendwas' }).authenticated, false)
})

test('api.github.remote_credentials_never_exposed', () => {
  eq(sanitizeRemoteUrl('https://user:token@github.com/o/r.git?access_token=geheim#x'), 'https://github.com/o/r.git')
  eq(sanitizeRemoteUrl('git@github.com:owner/repo.git'), 'git@github.com:owner/repo.git')
  eq(sanitizeRemoteUrl('ssh://git@github.com/owner/repo.git'), 'ssh://github.com/owner/repo.git')
  eq(sanitizeRemoteUrl('ghp_ABCDEFGHIJKLMNOPQRSTUVWX99@github.com:o/r.git'), 'github.com:o/r.git')
  eq(sanitizeRemoteUrl('/tmp/lokales-repo'), null)
  eq(sanitizeRemoteUrl(''), null)
  const redacted = redactCredentials("fatal: unable to access 'https://x-access-token:ghs_ABCDEFGHIJKLMNOPQRSTUVWX@github.com/o/r.git/': 403")
  ok(!redacted.includes('ghs_'), 'bekannter Token wird redigiert')
  ok(!redacted.includes('x-access-token'), 'URL-Zugangsdaten verschwinden')
  includes(redacted, 'github.com/o/r.git')
  ok(!redactCredentials('Token ghp_ABCDEFGHIJKLMNOPQRSTUVWX1234').includes('ghp_'))
  const scp = redactCredentials("fatal: 'ghp_ABCDEFGHIJKLMNOPQRSTUVWX99@github.com:o/r.git' denied")
  ok(!scp.includes('ghp_'), 'SCP-Benutzer mit Token verschwindet')
  includes(scp, 'github.com:o/r.git')
  const query = redactCredentials('push failed https://github.com/o/r.git?token=SUPERSECRET&x=1#frag')
  ok(!query.includes('SUPERSECRET'), 'Query-Token verschwindet')
  ok(!query.includes('frag'), 'Fragment verschwindet')
  includes(query, 'https://github.com/o/r.git')
  const { run } = fakeGit({ 'remote get-url origin': { status: 0, stdout: 'https://user:secret-token@github.com/o/r.git?sig=geheim\n' } })
  const status = gitStatus({ root: '/tmp/ws', workspaceId: 'default', run })
  eq(status.git.remote, 'https://github.com/o/r.git')
  eq(status.git.remoteHost, 'github.com')
  ok(!JSON.stringify(status).includes('secret-token'), 'Status darf keine Zugangsdaten tragen')
  ok(!JSON.stringify(status).includes('geheim'), 'Status darf keine Query-Geheimnisse tragen')
  const broken = fakeGit({ push: { status: 1, stdout: '', stderr: "fatal: unable to access 'https://user:ghp_ABCDEFGHIJKLMNOPQRSTUVWX1234@github.com/o/r.git/': 403" } })
  const pipeline = runBranchPipeline({ root: '/tmp/ws', branch: 'factory/x', message: 'Neu', run: broken.run })
  eq(pipeline.ok, false)
  const pushStep = pipeline.steps.find((entry) => entry.id === 'push')
  ok(!JSON.stringify(pushStep).includes('ghp_'), 'Pipeline-Fehler darf keinen Token tragen')
  ok(!JSON.stringify(pushStep).includes('user:'), 'Pipeline-Fehler darf keine Zugangsdaten tragen')
  includes(pushStep.detail, 'github.com/o/r.git')
})

function fakeGit(overrides = {}) {
  const calls = []
  const table = {
    'rev-parse --is-inside-work-tree': { status: 0, stdout: 'true\n' },
    'remote get-url origin': { status: 0, stdout: 'git@github.com:owner/repo.git\n' },
    '--version': { status: 0, stdout: 'gh version 2.60.0\n' },
    'auth status': { status: 0, stdout: 'Logged in to github.com account octocat (keyring)\n' },
    'rev-parse --verify': { status: 1, stdout: '' },
    switch: { status: 0, stdout: '' },
    'status --porcelain': { status: 0, stdout: ' M app.txt\n' },
    'add -A': { status: 0, stdout: '' },
    commit: { status: 0, stdout: '[feature/x 1a2b3c] Neu\n' },
    push: { status: 0, stdout: '' },
    ...overrides,
  }
  const run = (input) => {
    calls.push(input)
    const key = Object.keys(table).find((entry) => input.args.join(' ').startsWith(entry) || (entry === 'switch' && input.args[0] === 'switch'))
    return { status: 0, stdout: '', stderr: '', missing: false, ...(key ? table[key] : {}) }
  }
  return { run, calls }
}

// Ohne eigene Eingabe nimmt die Pipeline einen Wegwerf-Branch der Factory,
// damit main und der Arbeitsbranch unberuehrt bleiben; ein eigener Name bleibt frei.
test('api.github.pipeline_default_factory_branch', () => {
  const { run, calls } = fakeGit()
  const stamp = Date.UTC(2026, 11, 21, 6, 15)
  const result = runBranchPipeline({ root: '/tmp/ws', branch: '', message: 'Neu', workspaceId: 'AutoCheese', now: stamp, run })
  eq(result.ok, true)
  eq(result.branch, 'factory/autocheese-20261221-0615')
  const switchCall = calls.find((entry) => entry.args[0] === 'switch')
  eq(switchCall.args, ['switch', '-c', 'factory/autocheese-20261221-0615'])
  const pushCall = calls.find((entry) => entry.args[0] === 'push')
  eq(pushCall.args, ['push', '-u', 'origin', 'factory/autocheese-20261221-0615'])
  eq(factoryBranchName({ workspaceId: 'Mein Projekt!', now: stamp }), 'factory/mein-projekt-20261221-0615')
  eq(factoryBranchName({ now: Date.UTC(2026, 0, 2, 3, 4) }), 'factory/werkstatt-20260102-0304')
  const explicit = runBranchPipeline({ root: '/tmp/ws', branch: 'feature/x', message: 'Neu', run })
  eq(explicit.ok, true, 'frei gewaehlter Branch bleibt erlaubt')
  eq(explicit.branch, 'feature/x')
})

test('api.github.pipeline_steps_with_fake_runner', () => {
  const { run, calls } = fakeGit()
  const result = runBranchPipeline({ root: '/tmp/ws', branch: 'factory/x', message: 'Neu', run })
  eq(result.ok, true)
  eq(result.branch, 'factory/x')
  eq(result.steps.map((entry) => entry.id), ['repo', 'remote', 'auth', 'branch', 'commit', 'push'])
  ok(result.steps.every((entry) => entry.ok))
  eq(result.steps[1].detail, 'github.com/owner/repo')
  eq(result.steps[4].detail, 'Neu')
  const switchCall = calls.find((entry) => entry.args[0] === 'switch')
  eq(switchCall.args, ['switch', '-c', 'factory/x'], 'neuer Branch entsteht mit switch -c')
  const commitCall = calls.find((entry) => entry.args[0] === 'commit')
  eq(commitCall.args, ['commit', '-m', 'Neu'], 'Nachricht ist ein Argument, kein Shell-Text')
  const pushCall = calls.find((entry) => entry.args[0] === 'push')
  eq(pushCall.args, ['push', '-u', 'origin', 'factory/x'])
  for (const call of calls) ok(Array.isArray(call.args), 'jeder Aufruf nutzt eine feste Argumentliste')
  const clean = fakeGit({ 'status --porcelain': { status: 0, stdout: '' } })
  const second = runBranchPipeline({ root: '/tmp/ws', branch: 'factory/x', message: 'Neu', run: clean.run })
  eq(second.ok, true)
  eq(second.steps[4].detail, 'keine Aenderungen im Workspace')
  notOk(clean.calls.some((entry) => entry.args[0] === 'commit'), 'ohne Aenderung kein Commit')
})

test('api.github.pipeline_stops_at_failed_preflight', () => {
  const noRepo = fakeGit({ 'rev-parse --is-inside-work-tree': { status: 128, stdout: '', stderr: 'not a git repository' } })
  const first = runBranchPipeline({ root: '/tmp/ws', branch: 'x', message: 'y', run: noRepo.run })
  eq(first.ok, false)
  eq(first.steps.map((entry) => entry.id), ['repo'])
  includes(first.steps[0].detail, 'not a git repository')
  const noRemote = fakeGit({ 'remote get-url origin': { status: 2, stdout: '', stderr: 'No such remote' } })
  const second = runBranchPipeline({ root: '/tmp/ws', branch: 'x', message: 'y', run: noRemote.run })
  eq(second.steps.map((entry) => entry.id), ['repo', 'remote'])
  eq(second.steps[1].ok, false)
  const notLogged = fakeGit({ 'auth status': { status: 1, stdout: '', stderr: 'You are not logged into any GitHub hosts.' } })
  const third = runBranchPipeline({ root: '/tmp/ws', branch: 'x', message: 'y', run: notLogged.run })
  eq(third.steps.map((entry) => entry.id), ['repo', 'remote', 'auth'])
  eq(third.steps[2].ok, false)
  ok(notLogged.calls.every((entry) => entry.args[0] !== 'switch'), 'ohne Anmeldung wird kein Branch angelegt')
  const missingGit = (input) => ({ status: 127, stdout: '', stderr: '', missing: input.command === 'git', timedOut: false })
  const fourth = runBranchPipeline({ root: '/tmp/ws', branch: 'x', message: 'y', run: missingGit })
  eq(fourth.steps[0].ok, false)
  includes(fourth.steps[0].detail, 'git ist nicht installiert')
})

async function call(url, route, { method = 'GET', body } = {}) {
  const init = { method, headers: {} }
  if (body !== undefined) {
    init.body = JSON.stringify(body)
    init.headers['content-type'] = 'application/json'
  }
  const res = await fetch(`${url}${route}`, init)
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { json = null }
  return { status: res.status, json, text }
}

async function withApi(fn, { github } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-github-api-'))
  const layout = ensureFactoryHome({ root: base, env: {} })
  const registry = createWorkspaceRegistry({
    file: layout.registryFile, rootDir: base, dataDir: layout.dataDir,
    applyDir: layout.defaultTargetDir, workspaceRoot: layout.defaultWorkspaceDir,
    managedRoot: layout.workspacesDir, env: {},
  })
  const router = createStoreRouter({ dataDir: layout.dataDir, registry, now: () => 7000 })
  const runtime = createRuntime({
    router, skillEngine: createSkillEngine({ libraryDir: path.join(ROOT, 'factory', 'skill'), rolesDir: path.join(ROOT, 'factory', 'roles') }),
    applyDir: layout.defaultTargetDir, config: { maxSteps: 4, budgets: { requestTimeoutMs: 5000 } },
    llm: { async chat() { throw new Error('kein Modellaufruf erwartet') } },
    providers: [], env: {}, getValues: () => [], root: base, rolesDir: path.join(ROOT, 'factory', 'roles'), now: () => 7100,
  })
  const api = createApiServer({
    runtime, auth: createAuthWall({ host: '127.0.0.1', token: '' }), autoTick: false, now: () => 4242,
    ...(github ? { github } : {}),
  })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  try {
    await fn({ url: started.url, base, layout, router, registry })
  } finally {
    await api.close()
    router.close()
    registry.close?.()
    fs.rmSync(base, { recursive: true, force: true })
  }
}

test('api.github.routes_status_connect_pipeline', async () => {
  const seen = []
  const github = {
    status: (input) => {
      seen.push(['status', input.workspaceId])
      return { workspace: input.workspaceId, git: { available: true, repository: true, branch: 'sammel' }, gh: { installed: true, authenticated: false, user: null, scopes: [] }, github: null }
    },
    connect: (input) => {
      seen.push(['connect', Boolean(input.root), typeof input.spawnFn])
      return { ok: true, started: true, hint: 'Browser oeffnet GitHub.' }
    },
    pipeline: (input) => {
      seen.push(['pipeline', input.branch, input.message, typeof input.run])
      return { ok: true, branch: input.branch, steps: [{ id: 'repo', label: 'Repository pruefen', ok: true, detail: input.root }] }
    },
  }
  await withApi(async ({ url, base }) => {
    const status = await call(url, '/api/workspaces/default/github')
    eq(status.status, 200)
    eq(status.json.git.branch, 'sammel')
    eq(status.json.gh.authenticated, false)
    const connect = await call(url, '/api/workspaces/default/github', { method: 'POST' })
    eq(connect.status, 200)
    eq(connect.json.started, true)
    const pipeline = await call(url, '/api/workspaces/default/branch-pipeline', {
      method: 'POST', body: { branch: 'factory/x', message: 'Neu' },
    })
    eq(pipeline.status, 200)
    eq(pipeline.json.workspace, 'default')
    eq(pipeline.json.ok, true)
    eq(pipeline.json.branch, 'factory/x')
    eq(pipeline.json.steps.length, 1)
    const escapedBase = base.replace(/\\/g, '\\\\')
    ok(!pipeline.text.includes(base) && !pipeline.text.includes(escapedBase), 'keine absoluten Host-Pfade in der Antwort')
    eq(seen[0], ['status', 'default'])
    eq(seen[1], ['connect', true, 'function'])
    eq(seen[2], ['pipeline', 'factory/x', 'Neu', 'function'])
  }, { github })
  const refusing = { status: () => ({}), connect: () => ({ ok: false, code: 'gh_missing' }), pipeline: () => ({ ok: false, steps: [] }) }
  await withApi(async ({ url }) => {
    const res = await call(url, '/api/workspaces/default/github', { method: 'POST' })
    eq(res.status, 409)
    eq(res.json.code, 'gh_missing')
    eq((await call(url, '/api/workspaces/fehlt/github')).status, 404)
  }, { github: refusing })
})

test('api.github.pipeline_route_guards', async () => {
  const github = { status: () => ({}), connect: () => ({ ok: true }), pipeline: () => ({ ok: true, branch: 'x', steps: [] }) }
  await withApi(async ({ url }) => {
    const created = await call(url, '/api/workspaces', { method: 'POST', body: { name: 'ro-projekt', readOnly: true } })
    eq(created.status, 201)
    const readOnly = await call(url, '/api/workspaces/ro-projekt/branch-pipeline', {
      method: 'POST', body: { branch: 'x', message: 'y' },
    })
    eq(readOnly.status, 400 === readOnly.status ? 400 : 409)
    eq(readOnly.json.code, 'workspace_read_only')
    const extra = await call(url, '/api/workspaces/default/branch-pipeline', { method: 'POST', body: { branch: 'x', message: 'y', shell: 'rm' } })
    eq(extra.status, 400)
    includes(extra.json.error, 'unbekanntes Feld')
    const wrongTypes = await call(url, '/api/workspaces/default/branch-pipeline', { method: 'POST', body: { branch: 1, message: [] } })
    eq(wrongTypes.status, 400)
    const get = await call(url, '/api/workspaces/default/branch-pipeline')
    eq(get.status, 405)
    const unknown = await call(url, '/api/workspaces/fehlt/branch-pipeline', { method: 'POST', body: { branch: 'x', message: 'y' } })
    eq(unknown.status, 404)
  }, { github })
})
