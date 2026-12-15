// Workspace-Shell fuer den Editor: Tests, Syntaxpruefung, Build und git diff
// laufen im Arbeitsbaum, nicht in der Vorstellung des Modells. Die Shell ist
// keine Hintertuer: sie laeuft nur fuer die Schreibrolle, nie in einem
// read-only Workspace, blockiert Veroeffentlichungsbefehle und bekommt eine
// sanitisierte Umgebung ohne Secrets.
import path from 'node:path'
import { spawn } from 'node:child_process'
import { realpath, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { ROOT } from './store.mjs'
import { WRITE_ROLES } from './domain/hierarchy.mjs'
import { gitPublishVerb } from './hooks.mjs'
import { createIsolatedHome, safeEnv } from './factory-tool.mjs'
import { resolveShell } from './shell-runtime.mjs'

const MAX_COMMAND = 4000
const MAX_OUTPUT = 30000
const TIMEOUT_MS = 180000
const COREPACK_HOME = path.join(tmpdir(), `factory-corepack-${process.pid}`)

function inside(root, full) {
  const rel = path.relative(root, full)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

function clip(text) {
  return text.length > MAX_OUTPUT ? `${text.slice(0, MAX_OUTPUT)}\n[... gekuerzt, ${text.length} Zeichen]` : text
}

async function resolveCwd(root, requested) {
  const lexical = path.resolve(root, requested || '.')
  if (!inside(root, lexical)) throw new Error('cwd ausserhalb des Workspaces')
  let real
  try {
    real = await realpath(lexical)
  } catch {
    throw new Error(`cwd nicht gefunden: ${requested}`)
  }
  const rootReal = await realpath(root).catch(() => root)
  if (!inside(rootReal, real)) throw new Error('cwd ausserhalb des Workspaces (Symlink)')
  const info = await stat(real)
  if (!info.isDirectory()) throw new Error(`cwd ist kein Verzeichnis: ${requested}`)
  return { rootReal, real }
}

function runCommand(command, cwd, env) {
  const shell = resolveShell()
  return new Promise((resolve) => {
    const started = Date.now()
    let stdout = ''
    let stderr = ''
    let settled = false
    let child
    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ durationMs: Date.now() - started, shell: shell.name, ...result })
    }
    const timer = setTimeout(() => {
      // Aufraeumen: das Kind kann beim Timeout schon beendet sein.
      try { child?.kill('SIGKILL') } catch {}
      finish({ ok: false, exit: null, timedOut: true, stdout: clip(stdout), stderr: clip(`${stderr}\n[Timeout ${TIMEOUT_MS} ms]`.trim()) })
    }, TIMEOUT_MS)
    try {
      child = spawn(shell.file, shell.args(command), {
        cwd,
        env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      finish({ ok: false, exit: null, timedOut: false, error: error.message, stdout: '', stderr: '', shell: shell.name })
      return
    }
    child.stdout.on('data', (chunk) => { stdout = clip(stdout + chunk.toString('utf8')) })
    child.stderr.on('data', (chunk) => { stderr = clip(stderr + chunk.toString('utf8')) })
    child.on('error', (error) => finish({ ok: false, exit: null, timedOut: false, error: error.message, stdout: clip(stdout), stderr: clip(stderr) }))
    child.on('close', (code) => finish({ ok: code === 0, exit: code, timedOut: false, stdout: clip(stdout), stderr: clip(stderr) }))
  })
}

export async function runShellTool(args = {}, context = {}) {
  const role = String(context.role || '').toLowerCase()
  if (!WRITE_ROLES.has(role)) throw new Error(`shell nur fuer editor, nicht fuer ${role || 'unbekannt'}`)
  if (context.workspaceReadOnly) throw new Error('Workspace ist read-only; Shell ist gesperrt')
  const command = String(args.command || '').trim()
  if (!command) throw new Error('command fehlt')
  if (command.length > MAX_COMMAND) throw new Error('Befehl zu lang')
  const verb = gitPublishVerb(command)
  if (verb) throw new Error(`Veroeffentlichung (${verb}) laeuft ausschliesslich ueber den Release-Service.`)
  const root = path.resolve(context.workspaceRoot || ROOT)
  const { rootReal, real } = await resolveCwd(root, String(args.cwd || '.'))
  const home = createIsolatedHome()
  let result
  try {
    const env = safeEnv(process.env, { home })
    env.COREPACK_HOME = process.env.COREPACK_HOME || COREPACK_HOME
    result = await runCommand(command, real, env)
  } finally {
    // Aufraeumen: ein Temp-HOME darf das Ergebnis nicht verdecken.
    try { await import('node:fs').then(({ rmSync }) => rmSync(home, { recursive: true, force: true })) } catch {}
  }
  return {
    command,
    cwd: path.relative(rootReal, real).split(path.sep).join('/') || '.',
    shell: result.shell || resolveShell().name,
    ok: Boolean(result.ok),
    exit: result.exit ?? null,
    timedOut: Boolean(result.timedOut),
    durationMs: result.durationMs,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    error: result.error || null,
  }
}
