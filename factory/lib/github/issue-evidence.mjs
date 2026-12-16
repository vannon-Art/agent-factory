// Belegpfad fuer echte Fremd-Issues: Issue pruefen, Workspace auf einen
// Basiscommit stellen, Diff samt Untracked als Patch sichern, Patch auf einem
// frischen Klon anwenden und den Testbefehl ausfuehren. Alles ist echtes Git
// und echte Kommandos; kein Modell, kein Mock.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { git } from './git.mjs'
import { getIssue } from './api.mjs'
import { parseIssueUrl as parseIssueUrlBase } from '../debug/benchmark-format.mjs'
import { runShellCommand } from '../shell-runtime.mjs'
import { safeEnv } from '../factory-tool.mjs'

const ISSUE_URL = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/issues\/(\d+)\/?(?:[?#].*)?$/

// Ein Parser fuer beide Flaechen: der Benchmark-Parser (`null` bei Fehler)
// ist die Basis; hier kommt nur der werfende Vertrag fuer CLI-Aufrufer dazu.
// Vorher standen zwei `parseIssueUrl` mit gegensaetzlicher Semantik im Baum.
export function parseIssueUrl(input) {
  const parsed = parseIssueUrlBase(input)
  if (!parsed) throw Object.assign(new Error(`Keine GitHub-Issue-URL: ${input}`), { code: 'bad_issue_url' })
  return {
    ...parsed,
    repoFull: `${parsed.owner}/${parsed.repo}`,
    slug: `${parsed.repo}-${parsed.number}`.toLowerCase(),
  }
}

// Der eine git-Aufruf des Konnektors (`github/git.mjs`) — keine zweite
// Fehlerbehandlung. `trim: false` (Patch-Diff) und Zusatz-Env (temporarer
// Index) bleiben Aufrufer-Sache und werden hier durchgereicht.
export async function runGit(args, cwd, { allowFailure = false, timeoutMs = 120000, env = {}, trim = true } = {}) {
  const result = await git(args, cwd, { allowFailure: true, timeoutMs, env, trim })
  if (!result.ok && !allowFailure) {
    throw Object.assign(new Error(`git ${args.join(' ')} fehlgeschlagen: ${String(result.stderr || '').slice(0, 400)}`), {
      code: 'git_failed',
      exit: 1,
      gitArgs: args,
    })
  }
  return {
    ok: result.ok,
    stdout: trim ? String(result.stdout || '').trim() : String(result.stdout || ''),
    stderr: String(result.stderr || '').trim(),
    exit: result.ok ? 0 : 1,
  }
}

export async function inspectIssue(issue, { token = '' } = {}) {
  // `getIssue` aus `api.mjs` ist die eine Issue-Lesung: sie lehnt Pull
  // Requests ab und kuerzt den Body. Die fruehere Kopie hier tat beides nicht.
  const data = await getIssue(`${issue.owner}/${issue.repo}`, issue.number, { token: token || undefined })
  return {
    ...issue,
    title: String(data.title || ''),
    state: String(data.state || ''),
    body: String(data.body || ''),
    comments: Number(data.comments || 0),
    createdAt: data.createdAt || null,
    updatedAt: data.updatedAt || null,
    htmlUrl: String(data.htmlUrl || issue.url),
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

// Testbefehl ueber den zentralen Shell-Runner mit `safeEnv`-Whitelist —
// kein zweiter Ausfuehrungspfad mit vollem Prozess-Env mehr. Die Rueckgabe
// bleibt `{ exit, timedOut, output }` fuer die Aufrufer hier.
export async function runShell(command, cwd, { timeoutMs = 900000, env = {} } = {}) {
  const result = await runShellCommand({
    command,
    cwd,
    env: { ...safeEnv(process.env), ...env },
    timeoutMs,
    maxOutput: 4 * 1024 * 1024,
  })
  const output = [result.stdout || '', result.stderr || ''].filter(Boolean).join('\n')
  return {
    exit: result.exit ?? (result.timedOut ? 1 : 0),
    timedOut: Boolean(result.timedOut),
    output: result.error ? `${output}\n${result.error}` : output,
  }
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
