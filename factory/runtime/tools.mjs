// Die Werkzeuge des Turns: Dateien lesen, schreiben, auflisten und (nur fuer
// die Gate-Rolle) freigegebene Testdateien ausfuehren. Pfad- und Dateifehler
// gehen als Text an das Modell zurueck; ein unbekanntes Werkzeug oder kaputtes
// Argument-JSON ist dagegen ein benannter Laufzeitfehler.
import { RuntimeError } from './errors.mjs'
import {
  CHECK_ROLES, DEFAULT_CHECK_WHITELIST, DEFAULT_SCRIPT_ALLOWLIST, normalizeCheckWhitelist, normalizeScriptAllowlist, runWhitelistedCheck,
} from './evidence.mjs'

// Schreibrecht ist eine Eigenschaft der Rolle, nicht des Prompts: Nur der
// Editor bekommt write_file angeboten und ausgefuehrt. Alle anderen Rollen
// lesen und berichten, aendern aber keine Dateien.
export const WRITE_ROLES = Object.freeze(['editor'])

export function toolDefinitions({ canWrite = true, canRun = false } = {}) {
  const defs = [
    {
      type: 'function',
      function: {
        name: 'list_files',
        description: 'Listet alle Textdateien im Workspace (relative Pfade).',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
      },
    },
    {
      type: 'function',
      function: {
        name: 'read_file',
        description: 'Liest eine Textdatei im Workspace.',
        parameters: {
          type: 'object',
          properties: { path: { type: 'string', description: 'Relativer Pfad im Workspace' } },
          required: ['path'],
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'write_file',
        description: 'Schreibt eine Textdatei im Workspace neu oder legt sie an.',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Relativer Pfad im Workspace' },
            content: { type: 'string', description: 'Vollstaendiger neuer Dateiinhalt' },
          },
          required: ['path', 'content'],
          additionalProperties: false,
        },
      },
    },
  ]
  const filtered = canWrite ? defs : defs.filter((entry) => entry.function.name !== 'write_file')
  if (!canRun) return filtered
  return [
    ...filtered,
    {
      type: 'function',
      function: {
        name: 'run_check',
        description: 'Fuehrt eine freigegebene Testdatei (path) oder ein freigegebenes package.json-Skript (script, z.B. test; laeuft ueber npm, entspricht npm test) aus und liefert Exit-Code, stdout und stderr als Protokoll.',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Relativer Pfad einer freigegebenen Testdatei, z.B. tests/cli-test.mjs' },
            script: { type: 'string', description: 'package.json-Testskript, z.B. test (entspricht npm test)' },
          },
          additionalProperties: false,
        },
      },
    },
  ]
}

function parseArgs(rawArgs) {
  if (typeof rawArgs === 'string') {
    if (!rawArgs.trim()) return {}
    let parsed
    try {
      parsed = JSON.parse(rawArgs)
    } catch (error) {
      throw new RuntimeError('tool_failed', 'Werkzeug-Argumente sind kein gueltiges JSON')
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new RuntimeError('tool_failed', 'Werkzeug-Argumente muessen ein Objekt sein')
    }
    return parsed
  }
  if (rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)) return rawArgs
  if (rawArgs === undefined || rawArgs === null) return {}
  throw new RuntimeError('tool_failed', 'Werkzeug-Argumente muessen ein Objekt sein')
}

function runTool(workspace, name, rawArgs, { canWrite = true } = {}) {
  const args = parseArgs(rawArgs)
  if (name === 'list_files') return { files: workspace.list() }
  if (name === 'read_file') return { path: args.path, content: workspace.read(args.path) }
  if (name === 'write_file') {
    if (!canWrite) throw new RuntimeError('tool_forbidden', 'Rolle ohne Schreibrecht darf write_file nicht nutzen')
    if (typeof args.content !== 'string') throw new RuntimeError('tool_failed', 'write_file braucht content als Text')
    const written = workspace.write(args.path, args.content)
    return { path: written, written: true }
  }
  throw new RuntimeError('tool_unknown', `Werkzeug unbekannt: ${name}`)
}

export function createToolRunner({
  workspace, role = 'editor', jobId = null, checkWhitelist, scriptAllowlist, protocolDir = null, runTimeoutMs = undefined, env = process.env,
} = {}) {
  if (!workspace) throw new RuntimeError('runtime_error', 'Werkzeug-Runner braucht einen Workspace')
  const canWrite = WRITE_ROLES.includes(String(role))
  const canRun = CHECK_ROLES.includes(String(role))
  const whitelist = normalizeCheckWhitelist(checkWhitelist ?? DEFAULT_CHECK_WHITELIST)
  const scripts = normalizeScriptAllowlist(scriptAllowlist ?? DEFAULT_SCRIPT_ALLOWLIST)
  const definitions = toolDefinitions({ canWrite, canRun })
  const protocols = []
  const escalations = []
  const runCheck = (rawArgs) => {
    if (!canRun) throw new RuntimeError('tool_forbidden', 'Rolle ohne Ausfuehrungsrecht darf run_check nicht nutzen')
    const args = parseArgs(rawArgs)
    const hasPath = args.path !== undefined && args.path !== null
    const hasScript = args.script !== undefined && args.script !== null
    if (hasPath === hasScript) throw new RuntimeError('tool_failed', 'run_check braucht genau einen von path oder script')
    if (hasPath && (typeof args.path !== 'string' || !args.path.trim())) throw new RuntimeError('tool_failed', 'run_check braucht path als Text')
    if (hasScript && (typeof args.script !== 'string' || !args.script.trim())) throw new RuntimeError('tool_failed', 'run_check braucht script als Text')
    const result = runWhitelistedCheck({
      workspaceRoot: workspace.root, path: hasPath ? args.path : null, script: hasScript ? args.script : null,
      whitelist, scriptAllowlist: scripts, jobId, role: String(role), protocolDir,
      timeoutMs: runTimeoutMs, env,
    })
    if (result.denied) {
      escalations.push(result.escalation)
      return result.output
    }
    protocols.push(result.protocol)
    return result.protocol
  }
  return {
    definitions,
    protocols,
    escalations,
    execute(name, rawArgs) {
      if (name === 'run_check') return JSON.stringify(runCheck(rawArgs))
      try {
        return JSON.stringify(runTool(workspace, name, rawArgs, { canWrite }))
      } catch (error) {
        if (error instanceof RuntimeError) throw error
        // Pfadschutz und Dateifehler sind Modell-Feedback, kein Prozessabbruch.
        // Nur Pfadfehler behalten ihren Code; OS-Codes wie ENOENT werden tool_failed.
        const rawCode = String(error?.code || '')
        const code = rawCode.startsWith('path_') ? rawCode : 'tool_failed'
        return JSON.stringify({ error: error?.message || String(error), code })
      }
    },
  }
}
