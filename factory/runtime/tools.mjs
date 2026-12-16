// Die drei Kernwerkzeuge des Turns: Dateien lesen, schreiben, auflisten.
// Pfad- und Dateifehler gehen als Text an das Modell zurueck; ein unbekanntes
// Werkzeug oder kaputtes Argument-JSON ist dagegen ein benannter Laufzeitfehler.
import { RuntimeError } from './errors.mjs'

// Schreibrecht ist eine Eigenschaft der Rolle, nicht des Prompts: Nur der
// Editor bekommt write_file angeboten und ausgefuehrt. Alle anderen Rollen
// lesen und berichten, aendern aber keine Dateien.
export const WRITE_ROLES = Object.freeze(['editor'])

export function toolDefinitions({ canWrite = true } = {}) {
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
  return canWrite ? defs : defs.filter((entry) => entry.function.name !== 'write_file')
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

export function createToolRunner({ workspace, role = 'editor' } = {}) {
  if (!workspace) throw new RuntimeError('runtime_error', 'Werkzeug-Runner braucht einen Workspace')
  const canWrite = WRITE_ROLES.includes(String(role))
  const definitions = toolDefinitions({ canWrite })
  return {
    definitions,
    execute(name, rawArgs) {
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
