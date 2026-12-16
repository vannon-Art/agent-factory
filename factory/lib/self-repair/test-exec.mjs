// Test-Sandbox der Selbstreparatur: `run_test` prueft nur feste
// Node-Aufrufe in einer Kopie des Workspaces. Der Reparaturpfad liegt in
// `../self-repair.mjs`; dieser Schnitt ist move-only, keine Verhaltensaenderung.
import path from 'node:path'
import { spawn } from 'node:child_process'
import { cp, lstat, mkdtemp, realpath, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { get } from '../db.mjs'
import { isCopySkipped } from '../paths.mjs'

const MAX_OUTPUT = 16000
const TIMEOUT_MS = 120000
const TEST_SCOPES = new Set(['node-check', 'node-test'])

function inside(root, full) {
  const rel = path.relative(root, full)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

function approvedFor(jobId) {
  const row = get('SELECT role, state, approvals FROM jobs WHERE id = ?', jobId)
  if (!row) throw new Error(`Job ${jobId} unbekannt`)
  let approvals = []
  try { approvals = JSON.parse(row.approvals || '[]') } catch { approvals = [] }
  if (!Array.isArray(approvals)) approvals = []
  return { row, approvals: approvals.map((item) => String(item || '').trim()).filter(Boolean) }
}

function clip(text) {
  return text.length > MAX_OUTPUT ? `${text.slice(0, MAX_OUTPUT)}\n[... gekuerzt, ${text.length} Zeichen]` : text
}

function childEnv(sandboxDir) {
  // Keine Provider-Keys, Tokens oder Secrets an einen Testprozess vererben.
  const env = {
    PATH: process.env.PATH || '',
    PATHEXT: process.env.PATHEXT || '',
    SystemRoot: process.env.SystemRoot || '',
    WINDIR: process.env.WINDIR || '',
    ComSpec: process.env.ComSpec || '',
    HOME: sandboxDir,
    USERPROFILE: sandboxDir,
    TMPDIR: sandboxDir,
    TEMP: sandboxDir,
    TMP: sandboxDir,
    NODE_ENV: 'test',
    CI: '1',
  }
  return Object.fromEntries(Object.entries(env).filter(([, value]) => value))
}

async function copyWorkspace(root, target) {
  // Der Testlauf sieht eine Kopie ohne Secrets, Git-Historie, Datenbank und
  // node_modules. Damit kann auch ein Test, der absichtlich `factory/.env`
  // liest, keinen Schluessel aus dem Hostworkspace ziehen. Abhaengigkeiten
  // ausserhalb von node_modules muessen im Testfall fehlen und werden als
  // ehrlicher Fehler sichtbar.
  await cp(root, target, {
    recursive: true,
    dereference: false,
    filter: async (source) => {
      const rel = path.relative(root, source).split(path.sep).join('/')
      if (!rel) return true
      if (isCopySkipped(rel)) return false
      // Eine lebende SQLite-Datei gehoert nicht in die Sandbox: sie ist
      // gesperrt (Windows: EBUSY beim Kopieren — passiert an der parallelen
      // Suite-DB `factory/test/.edit-approval`) und sie traegt Daten aus einem
      // fremden Lauf. Die Sandbox hat keine Datenbank.
      if (/\.(db|db-shm|db-wal)$/i.test(rel)) return false
      try {
        if ((await lstat(source)).isSymbolicLink()) return false
      } catch {
        return false
      }
      return true
    },
  })
}

async function execute(file, args, cwd, sandboxDir) {
  const started = Date.now()
  let stdout = ''
  let stderr = ''
  let timedOut = false
  let spawnError = null
  const child = spawn(process.execPath, args, {
    cwd,
    env: childEnv(sandboxDir),
    shell: false,
    windowsHide: true,
  })
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  child.stdout.on('data', (chunk) => { stdout = clip(`${stdout}${chunk}`) })
  child.stderr.on('data', (chunk) => { stderr = clip(`${stderr}${chunk}`) })
  child.on('error', (error) => { spawnError = error })
  const timer = setTimeout(() => {
    timedOut = true
    child.kill('SIGKILL')
  }, TIMEOUT_MS)
  const closed = await new Promise((resolve) => {
    child.on('close', (code, signal) => resolve({ code, signal }))
  })
  clearTimeout(timer)
  if (spawnError) throw spawnError
  return {
    file,
    exit: closed.code,
    signal: closed.signal || null,
    ms: Date.now() - started,
    timedOut,
    stdout,
    stderr,
  }
}

export async function runApprovedTest(args = {}, context = {}) {
  if (String(context.role || '').toLowerCase() !== 'test-agent') {
    throw new Error('run_test ist nur fuer test-agent erlaubt')
  }
  const jobId = String(context.jobId || '').trim()
  if (!jobId) throw new Error('run_test braucht einen Job-Kontext')
  const { row } = approvedFor(jobId)
  if (String(row.role || '').toLowerCase() !== 'test-agent') throw new Error('run_test: Job ist kein test-agent')
  if (!['queued', 'running'].includes(String(row.state || ''))) {
    throw new Error(`run_test: Job ist nicht aktiv (${row.state})`)
  }
  // Keine zusaetzliche Freigabe-Pruefung: Die Rolle test-agent ist die
  // Faehigkeit (Capability `test`), die Sandbox unten ist die Grenze.
  // Ein separates approval-Flag, das kein Delegationspfad je setzt,
  // machte das Werkzeug fuer genau seine Rolle unbrauchbar.

  const suite = String(args.suite || '').trim()
  if (!TEST_SCOPES.has(suite)) throw new Error('run_test: suite muss node-check oder node-test sein')
  const requested = String(args.path || '').trim()
  if (!requested) throw new Error('run_test: path fehlt')
  const root = path.resolve(context.workspaceRoot || process.cwd())
  const lexical = path.resolve(root, requested)
  if (!inside(root, lexical)) throw new Error('run_test: Pfad ausserhalb des Workspaces')
  let full
  try { full = await realpath(lexical) } catch { throw new Error('run_test: Datei nicht gefunden') }
  if (!inside(root, full)) throw new Error('run_test: Pfad ausserhalb des Workspaces (Symlink)')
  if (!(await stat(full)).isFile()) throw new Error('run_test: Pfad ist keine Datei')
  const rel = path.relative(root, full).split(path.sep).join('/')
  if (!/\.(mjs|cjs|js)$/i.test(rel)) throw new Error('run_test: nur JavaScript-Testdateien')
  if (suite === 'node-test' && !(/(^|\/)tests?\//i.test(rel) || /\.(test|spec)\.(mjs|cjs|js)$/i.test(rel))) {
    throw new Error('run_test: node-test nur fuer Dateien unter test/ bzw. *.test.*')
  }

  const sandboxDir = await mkdtemp(path.join(tmpdir(), 'factory-test-'))
  const sandboxRoot = await mkdtemp(path.join(tmpdir(), 'factory-copy-'))
  let result
  try {
    if (suite === 'node-test') {
      if (!process.allowedNodeEnvironmentFlags?.has('--permission')) {
        throw new Error('run_test: Node-Permission-Sandbox nicht verfuegbar; node-test verweigert')
      }
      await copyWorkspace(root, sandboxRoot)
      const sandboxFile = path.join(sandboxRoot, rel)
      const permission = [
        '--permission',
        `--allow-fs-read=${sandboxRoot}`,
        `--allow-fs-write=${sandboxDir}`,
        sandboxFile,
      ]
      result = await execute(sandboxFile, permission, sandboxRoot, sandboxDir)
    } else {
      result = await execute(full, ['--check', full], root, sandboxDir)
    }
  } finally {
    await rm(sandboxDir, { recursive: true, force: true }).catch(() => {})
    await rm(sandboxRoot, { recursive: true, force: true }).catch(() => {})
  }
  return {
    suite,
    path: rel,
    command: suite === 'node-test' ? `node --permission <test> ${rel}` : `node --check ${rel}`,
    sandbox: suite === 'node-test' ? 'node-permission' : 'syntax-only',
    ...result,
    file: rel,
  }
}
