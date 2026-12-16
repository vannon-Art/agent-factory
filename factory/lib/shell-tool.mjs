// Workspace-Shell fuer den Editor: Tests, Syntaxpruefung und Build laufen im
// Arbeitsbaum, nicht in der Vorstellung des Modells. Die Shell ist keine
// Hintertuer: sie laeuft nur fuer die Schreibrolle, nie in einem read-only
// Workspace, blockiert Veroeffentlichungen, schreibende Git-Befehle und gesperrte Pfade
// (PROTECTED_PATHS/WRITE_PROTECTED_PATHS) und bekommt eine sanitisierte
// Umgebung ohne Secrets. Normale Dateiaenderungen im Workspace sind erlaubt.
import path from 'node:path'
import { realpath, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { ROOT } from './store.mjs'
import { hasWorkCapability } from './capabilities.mjs'
import { gitPublishVerb } from './hooks.mjs'
import { createIsolatedHome, safeEnv } from './factory-tool.mjs'
import { resolveShell, runShellCommand } from './shell-runtime.mjs'
import { shellCommandDenial } from './shell-guard.mjs'

const MAX_COMMAND = 4000
const TIMEOUT_MS = 180000
const COREPACK_HOME = path.join(tmpdir(), `factory-corepack-${process.pid}`)

function inside(root, full) {
  const rel = path.relative(root, full)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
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

export async function runShellTool(args = {}, context = {}) {
  const role = String(context.role || '').toLowerCase()
  if (!hasWorkCapability(role, context.agentId || null)) throw new Error(`shell braucht Work-Fähigkeit (Rolle editor oder Agent in FACTORY_CAPABLE_AGENTS), nicht für ${role || 'unbekannt'}`)
  if (context.workspaceReadOnly) throw new Error('Workspace ist read-only; Shell ist gesperrt')
  const command = String(args.command || '').trim()
  if (!command) throw new Error('command fehlt')
  if (command.length > MAX_COMMAND) throw new Error('Befehl zu lang')
  const verb = gitPublishVerb(command)
  if (verb) throw new Error(`Veroeffentlichung (${verb}) laeuft ausschliesslich ueber den Release-Service.`)
  const root = path.resolve(context.workspaceRoot || ROOT)
  const { rootReal, real } = await resolveCwd(root, String(args.cwd || '.'))
  const cwdRel = path.relative(rootReal, real).split(path.sep).join('/') || '.'
  const denied = shellCommandDenial({ command, cwd: cwdRel, root: rootReal })
  if (denied) throw new Error(denied)
  const home = createIsolatedHome()
  let result
  try {
    const env = safeEnv(process.env, { home })
    env.COREPACK_HOME = process.env.COREPACK_HOME || COREPACK_HOME
    result = await runShellCommand({ command, cwd: real, env, timeoutMs: TIMEOUT_MS })
  } finally {
    // Aufraeumen: ein Temp-HOME darf das Ergebnis nicht verdecken.
    try { await import('node:fs').then(({ rmSync }) => rmSync(home, { recursive: true, force: true })) } catch {}
  }
  return {
    command,
    cwd: cwdRel,
    shell: result.shell || resolveShell().name,
    shellFile: result.shellFile || '',
    shellVersion: result.shellVersion || '',
    ok: Boolean(result.ok),
    exit: result.exit ?? null,
    timedOut: Boolean(result.timedOut),
    durationMs: result.durationMs,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    error: result.error || null,
  }
}
