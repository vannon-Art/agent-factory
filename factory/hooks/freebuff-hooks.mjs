#!/usr/bin/env node
// Optionaler IDE-Adapter. Die Grenze ist factory/lib/hooks.mjs und laeuft im
// Daemon vor jedem Modellwerkzeug; dieser Adapter spiegelt sie fuer Werkzeuge,
// die nicht durch execTool laufen (Host-Editor, Host-Terminal).
// Fail-closed: unlesbarer Payload, Guard-Fehler oder Deny => Exit 2.
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gitPublishVerb, preToolUse } from '../lib/hooks.mjs'

const ROOT = process.env.FACTORY_PROJECT_DIR ||
  process.env.CLAUDE_PROJECT_DIR ||
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const LOG = process.env.FACTORY_HOOK_LOG || path.join(ROOT, 'factory', 'state', 'hooks.jsonl')

// Freebuff- und Claude-Namen auf die internen Werkzeugklassen abbilden.
const TOOL_NAMES = {
  bash: 'terminal',
  run_terminal_command: 'terminal',
  terminal: 'terminal',
  write: 'write_file',
  write_file: 'write_file',
  edit: 'write_file',
  multiedit: 'write_file',
  str_replace: 'write_file',
  notebookedit: 'write_file',
  read: 'read_file',
  read_files: 'read_file',
  list_dir: 'read_file',
  search_code: 'read_file',
  code_search: 'read_file',
}

function log(entry) {
  try {
    mkdirSync(path.dirname(LOG), { recursive: true })
    appendFileSync(LOG, `${JSON.stringify({ zeit: new Date().toISOString(), ...entry })}\n`, 'utf8')
  } catch {
    // Ein Protokollfehler darf die Entscheidung nicht veraendern.
  }
}

function deny(message) {
  process.stderr.write(`HOOK: ${message}\n`)
  log({ event: 'hook.deny', grund: message })
  process.exit(2)
}

function normalizeTool(name) {
  return TOOL_NAMES[String(name || '').toLowerCase()] || 'other'
}

function readPayload() {
  try {
    return JSON.parse(readFileSync(0, 'utf8') || '{}')
  } catch {
    return null
  }
}

try {
  const payload = readPayload()
  if (!payload) deny('Hook-Payload unlesbar')

  const event = payload.hook_event_name ||
    payload.hook_event ||
    (process.argv[2] === 'after' ? 'PostToolUse' : 'PreToolUse')
  if (event !== 'PreToolUse' && event !== 'PostToolUse') process.exit(0)

  const tool = normalizeTool(payload.tool_name)
  const input = payload.tool_input || {}

  if (tool === 'terminal') {
    if (event === 'PreToolUse') {
      const verb = gitPublishVerb(input.command)
      if (verb && process.env.FACTORY_RELEASE_APPROVED !== '1') {
        deny(`git/gh ${verb} ohne Release-Freigabe blockiert; Freigabe laeuft ueber den Release-Service`)
      }
    }
    log({ event, werkzeug: 'terminal', klasse: 'terminal' })
    process.exit(0)
  }

  // Lesen wird im Daemon geprueft; der Host-Adapter kann mehrere Pfade
  // (read_files) nicht sinnvoll auf einen einzelnen Pfad reduzieren.
  if (tool === 'read_file' || tool === 'other') {
    log({ event, werkzeug: payload.tool_name || 'other', klasse: tool === 'other' ? 'andere' : 'lesen' })
    process.exit(0)
  }

  if (event === 'PostToolUse') {
    log({ event, werkzeug: tool, klasse: 'datei' })
    process.exit(0)
  }

  const verdict = await preToolUse({
    tool,
    args: { path: input.file_path || input.path || input.notebook_path || '' },
    context: { role: 'host', workspaceRoot: ROOT, hostAdapter: true },
  })
  if (!verdict.allow) deny(`${verdict.guard}: ${verdict.reason}`)
  log({ event, werkzeug: tool, klasse: 'datei' })
  process.exit(0)
} catch (error) {
  // Kein stilles Durchrutschen bei einem Adapterfehler.
  deny(`Adapter-Fehler: ${error.message}`)
}
