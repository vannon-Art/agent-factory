// Belegpfad fuer echte Fremd-Issues: Issue pruefen, Workspace auf einen
// Basiscommit stellen, Diff samt Untracked als Patch sichern, Patch auf einem
// frischen Klon anwenden und den Testbefehl ausfuehren. Alles ist echtes Git
// und echte Kommandos; kein Modell, kein Mock.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const API = 'https://api.github.com'
const ISSUE_URL = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/issues\/(\d+)\/?(?:[?#].*)?$/

export function parseIssueUrl(input) {
  const match = String(input || '').trim().match(ISSUE_URL)
  if (!match) throw Object.assign(new Error(`Keine GitHub-Issue-URL: ${input}`), { code: 'bad_issue_url' })
  const [, owner, repo, number] = match
  return {
    owner,
    repo,
    number: Number(number),
    repoFull: `${owner}/${repo}`,
    slug: `${repo}-${number}`.toLowerCase(),
    url: `https://github.com/${owner}/${repo}/issues/${number}`,
  }
}

export async function runGit(args, cwd, { allowFailure = false, timeoutMs = 120000, env = {}, trim = true } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', ...env },
    })
    return { ok: true, stdout: trim ? String(stdout).trim() : String(stdout), stderr: String(stderr).trim(), exit: 0 }
  } catch (error) {
    const result = {
      ok: false,
      stdout: trim ? String(error.stdout || '').trim() : String(error.stdout || ''),
      stderr: String(error.stderr || error.message || '').trim(),
      exit: error.code || 1,
    }
    if (allowFailure) return result
    throw Object.assign(new Error(`git ${args.join(' ')} fehlgeschlagen: ${result.stderr.slice(0, 400)}`), {
      code: 'git_failed',
      exit: result.exit,
      gitArgs: args,
    })
  }
}

async function githubJson(url, { token = '', timeoutMs = 30000 } = {}) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'agent-factory-issue-run' }
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) })
  const text = await response.text()
  let body = text
  try {
    body = JSON.parse(text)
  } catch {
    // Kein JSON: der Text bleibt fuer die Fehlermeldung erhalten.
  }
  if (!response.ok) {
    const detail = typeof body === 'string' ? body.slice(0, 200) : String(body?.message || '').slice(0, 200)
    throw Object.assign(new Error(`GitHub API ${response.status}: ${detail}`), { code: 'github_api', status: response.status })
  }
  return body
}

export async function inspectIssue(issue, { token = '' } = {}) {
  const data = await githubJson(`${API}/repos/${issue.owner}/${issue.repo}/issues/${issue.number}`, { token })
  return {
    ...issue,
    title: String(data.title || ''),
    state: String(data.state || ''),
    body: String(data.body || ''),
    comments: Number(data.comments || 0),
    createdAt: data.created_at || null,
    updatedAt: data.updated_at || null,
    htmlUrl: String(data.html_url || issue.url),
    usable: String(data.state || '') === 'open',
  }
}

export async function prepareCase({ issue, workspaceDir, baseCommit = '', token = '', fetchImpl = inspectIssue }) {
  const info = await fetchImpl(issue, { token })
  const parent = path.dirname(workspaceDir)
  mkdirSync(parent, { recursive: true })
  const repoUrl = `https://github.com/${info.owner}/${info.repo}.git`
  if (!existsSync(path.join(workspaceDir, '.git'))) {
    await runGit(['clone', '--quiet', repoUrl, workspaceDir], parent, { timeoutMs: 300000 })
  } else {
    await runGit(['fetch', '--quiet', '--prune', 'origin'], workspaceDir, { timeoutMs: 300000 })
  }
  let defaultBranch = ''
  const headRef = await runGit(
    ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'],
    workspaceDir,
    { allowFailure: true },
  )
  if (headRef.ok && headRef.stdout) defaultBranch = headRef.stdout.replace(/^origin\//, '')
  if (!defaultBranch) {
    const probe = await runGit(['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main'], workspaceDir, { allowFailure: true })
    if (probe.ok) defaultBranch = 'main'
  }
  const baseRef = baseCommit || (defaultBranch ? `origin/${defaultBranch}` : 'HEAD')
  const resolved = await runGit(['rev-parse', '--verify', `${baseRef}^{commit}`], workspaceDir, { allowFailure: true })
  if (!resolved.ok) {
    throw Object.assign(new Error(`Basiscommit ${baseRef} nicht gefunden in ${workspaceDir}`), { code: 'base_not_found' })
  }
  const base = resolved.stdout.trim().split(/\r?\n/)[0]
  await runGit(['checkout', '--quiet', '--detach', '--force', base], workspaceDir)
  return {
    slug: issue.slug,
    repo: info.repoFull,
    issueUrl: info.url,
    issueTitle: info.title,
    issueState: info.state,
    usable: info.usable,
    comments: info.comments,
    issueUpdatedAt: info.updatedAt,
    defaultBranch,
    baseCommit: base,
    workspaceDir,
    preparedAt: new Date().toISOString(),
    issueBody: info.body,
  }
}

export async function cloneAtBase({ issue, workspaceDir, baseCommit, sourceDir = '' }) {
  mkdirSync(path.dirname(workspaceDir), { recursive: true })
  rmSync(workspaceDir, { recursive: true, force: true })
  const local = sourceDir && existsSync(path.join(sourceDir, '.git'))
  const source = local ? sourceDir : `https://github.com/${issue.owner}/${issue.repo}.git`
  await runGit(['clone', '--quiet', source, workspaceDir], path.dirname(workspaceDir), { timeoutMs: 300000 })
  await runGit(['checkout', '--quiet', '--detach', baseCommit], workspaceDir)
  return { workspaceDir, source }
}

// Der Patch entsteht ueber einen temporaeren Index: `add -A` fasst nur den
// Index an, nie den Arbeitsbaum oder den echten Repo-Index. Dadurch sind neue
// Dateien, Aenderungen und Loeschungen im selben `git diff` enthalten, und
// ignorierte Dateien (node_modules, .venv, __pycache__) bleiben draussen.
export async function extractPatch({ workspaceDir, baseCommit = '' }) {
  const base = baseCommit || (await runGit(['rev-parse', 'HEAD'], workspaceDir)).stdout.trim()
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'factory-issue-index-'))
  const indexFile = path.join(tmpDir, 'index')
  try {
    const env = { GIT_INDEX_FILE: indexFile }
    await runGit(['read-tree', base], workspaceDir, { env })
    await runGit(['add', '-A', '.'], workspaceDir, { env })
    const diff = await runGit(['diff', '--cached', '--binary', '--no-ext-diff', base], workspaceDir, { env, trim: false })
    const names = await runGit(['diff', '--cached', '--name-only', base], workspaceDir, { env })
    const status = await runGit(['status', '--porcelain', '--ignored'], workspaceDir, { allowFailure: true })
    const ignoredUntracked = status.stdout
      .split(/\r?\n/)
      .filter((line) => line.startsWith('!! '))
      .map((line) => line.slice(3))
    const patch = diff.stdout
    return {
      baseCommit: base,
      changedFiles: names.stdout.split(/\r?\n/).filter(Boolean),
      ignoredUntracked,
      patch,
      patchBytes: Buffer.byteLength(patch, 'utf8'),
      patchSha256: createHash('sha256').update(patch).digest('hex'),
    }
  } finally {
    // Aufraeumen: der temporaere Index ist nur fuer diese Messung da.
    rmSync(tmpDir, { recursive: true, force: true })
  }
}

export function runShell(command, cwd, { timeoutMs = 900000, env = {} } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, { cwd, shell: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env } })
    let output = ''
    let timedOut = false
    const append = (chunk) => {
      output += String(chunk)
      if (output.length > 4 * 1024 * 1024) output = output.slice(-2 * 1024 * 1024)
    }
    child.stdout.on('data', append)
    child.stderr.on('data', append)
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGTERM')
      setTimeout(() => child.kill('SIGKILL'), 3000)
    }, timeoutMs)
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ exit: 1, timedOut, output: `${output}\n${error.message}` })
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      resolve({ exit: code ?? (signal ? 1 : 0), timedOut, output })
    })
  })
}

export function summarizeTestOutput(output) {
  const clean = String(output || '').replace(/\u001b\[[0-9;]*m/g, '')
  const lines = clean.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const interesting = lines.filter((line) =>
    /^(Ran \d+ tests?|OK\b|FAILED\b|ERROR\b|[=\d ,]+(?:passed|failed|error|skipped|warnings?)\b)/.test(line)
    || /\b\d+ (?:passed|failed|errors?|skipped)\b/.test(line))
  const picked = interesting.length ? interesting.slice(-4) : lines.slice(-3)
  return picked.join(' | ').slice(0, 400)
}

export async function verifyPatchOnFreshClone({
  issue, baseCommit, patchText, testCommand = '', verifyDir, sourceDir = '', timeoutMs = 900000, venvDir = '',
}) {
  await cloneAtBase({ issue, workspaceDir: verifyDir, baseCommit, sourceDir })
  if (venvDir && existsSync(venvDir)) {
    symlinkSync(path.resolve(venvDir), path.join(verifyDir, '.venv'), process.platform === 'win32' ? 'junction' : 'dir')
  }
  const patchFile = path.join(path.dirname(verifyDir), `${path.basename(verifyDir)}.patch`)
  writeFileSync(patchFile, patchText, 'utf8')
  const applied = await runGit(['apply', '--whitespace=nowarn', patchFile], verifyDir, { allowFailure: true, timeoutMs: 120000 })
  if (!applied.ok) {
    return {
      verifyClone: verifyDir,
      applyOk: false,
      applyError: applied.stderr.slice(0, 400),
      testCommand,
      testExit: null,
      testSummary: 'Patch nicht anwendbar',
      testOutputTail: applied.stderr.slice(-2000),
      verifiedAt: new Date().toISOString(),
    }
  }
  const ran = testCommand
    ? await runShell(testCommand, verifyDir, { timeoutMs })
    : { exit: null, timedOut: false, output: 'Kein Testbefehl angegeben.' }
  return {
    verifyClone: verifyDir,
    applyOk: true,
    applyError: null,
    testCommand: testCommand || null,
    testExit: ran.exit,
    testTimedOut: ran.timedOut,
    testSummary: summarizeTestOutput(ran.output),
    testOutputTail: ran.output.slice(-4000),
    verifiedAt: new Date().toISOString(),
  }
}

export function writeEvidencePair({ rootDir, outDir, name, patch, evidence }) {
  const absOut = path.resolve(rootDir, outDir)
  mkdirSync(absOut, { recursive: true })
  const jsonPath = path.join(absOut, `${name}.json`)
  const patchPath = path.join(absOut, `${name}.patch`)
  const hasPatch = Boolean(patch && patch.trim())
  if (hasPatch) writeFileSync(patchPath, patch, 'utf8')
  const patchRef = hasPatch ? path.relative(rootDir, patchPath).split(path.sep).join('/') : null
  const jsonRef = path.relative(rootDir, jsonPath).split(path.sep).join('/')
  const doc = {
    ...evidence,
    patchFile: patchRef,
    patchBytes: hasPatch ? Buffer.byteLength(patch, 'utf8') : 0,
    patchSha256: hasPatch ? createHash('sha256').update(patch).digest('hex') : null,
  }
  writeFileSync(jsonPath, `${JSON.stringify(doc, null, 2)}\n`, 'utf8')
  return { jsonPath, jsonRef, patchPath: hasPatch ? patchPath : null, patchRef, doc }
}

export function readJsonFile(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}
