// MCP-Vertrag: initialize spiegelt die Client-Version, die Server-Version kommt
// aus package.json, jeder inputSchema-Vertrag ist geschlossen und die Pflicht-
// felder sind vollstaendig. Kein Daemon, kein Netz: die JSON-RPC-Zeilen gehen
// ueber stdio an den echten Serverprozess.
//
// Der Test lässt sich gegen einen alten Stand fahren (MCP_SCRIPT=/tmp/.../mcp.mjs),
// damit der Rot-Beweis reproduzierbar ist und nicht behauptet werden muss.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SCRIPT = process.env.MCP_SCRIPT || path.join(ROOT, 'factory', 'mcp.mjs')
const PKG = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'))

let failed = 0
let checks = 0
const ok = (name, cond, detail = '') => {
  checks += 1
  if (cond) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

// Eine kindliche Session pro Nachrichtenfolge. Kein Daemon-Zugriff: initialize,
// tools/list und die Fehlerpfade beantwortet der Prozess selbst.
async function rpc(messages, { waitFor = messages.length, timeoutMs = 5000 } = {}) {
  const child = spawn(process.execPath, [SCRIPT], {
    cwd: ROOT,
    env: {
      ...process.env,
      FACTORY_PORT: '1', // nichts lauscht dort; kein Werkzeugaufruf im Test
      FACTORY_TOKEN: '',
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  const out = []
  let buffer = ''
  let stderr = ''
  child.stdout.on('data', (chunk) => {
    buffer += String(chunk)
    let idx = buffer.indexOf('\n')
    while (idx !== -1) {
      const line = buffer.slice(0, idx).trim()
      buffer = buffer.slice(idx + 1)
      if (line) out.push(line)
      idx = buffer.indexOf('\n')
    }
  })
  child.stderr.on('data', (chunk) => { stderr += String(chunk) })
  for (const m of messages) child.stdin.write(`${typeof m === 'string' ? m : JSON.stringify(m)}\n`)
  const deadline = Date.now() + timeoutMs
  while (out.length < waitFor && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 25))
  }
  child.kill('SIGTERM')
  await new Promise((r) => child.once('exit', r))
  return out.map((line) => { try { return JSON.parse(line) } catch { return { raw: line } } }).concat(
    out.length < waitFor ? [{ missing: true, stderr }] : [],
  )
}

// --- 1. initialize: Version, Name, Anleitung --------------------------------
const initModern = await rpc([
  { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {} } },
])
const modern = initModern.find((m) => m.id === 1)?.result || {}
ok('mcp.initialize_echoes_client_protocol',
  modern.protocolVersion === '2025-06-18',
  `client=2025-06-18 server=${modern.protocolVersion}`)
ok('mcp.server_version_matches_package',
  modern.serverInfo?.version === PKG.version,
  `server=${modern.serverInfo?.version} package=${PKG.version}`)
ok('mcp.initialize_instructs_client',
  typeof modern.instructions === 'string' &&
  modern.instructions.length > 100 &&
  modern.instructions.includes('factory_session'),
  `${String(modern.instructions || '').length} Zeichen`)

const initLegacy = await rpc([
  { jsonrpc: '2.0', id: 2, method: 'initialize', params: {} },
])
const legacy = initLegacy.find((m) => m.id === 2)?.result || {}
ok('mcp.initialize_fallback_protocol',
  legacy.protocolVersion === '2024-11-05',
  `ohne params -> ${legacy.protocolVersion}`)

// --- 2. tools/list: Namen stabil, Vertrag geschlossen -------------------------
const listRes = await rpc([{ jsonrpc: '2.0', id: 3, method: 'tools/list' }])
const tools = listRes.find((m) => m.id === 3)?.result?.tools || []
const names = tools.map((t) => t.name)
const EXPECTED_NAMES = [
  'factory_status', 'factory_enqueue', 'factory_job', 'factory_mission', 'factory_session',
  'factory_missions', 'factory_board_read', 'factory_board_ack', 'factory_agents',
  'factory_agent_spawn', 'factory_agent_retire', 'factory_role_swap', 'factory_board_post',
  'factory_board_comment', 'factory_trace', 'factory_route', 'factory_runs', 'factory_patches',
  // 0.0.17: Der letzte Lauf ist ein eigenes Werkzeug, kein Sonderfall von job.
  'factory_last_run',
]
ok('mcp.tool_count_stable', tools.length === EXPECTED_NAMES.length, `${tools.length} Werkzeuge`)
ok('mcp.tool_names_unchanged',
  EXPECTED_NAMES.every((n) => names.includes(n)),
  `fehlend: ${EXPECTED_NAMES.filter((n) => !names.includes(n)).join(',') || 'keine'}`)

const openSchemas = tools.filter((t) => t.inputSchema?.additionalProperties !== false)
ok('mcp.schemas_close_unknown_fields',
  tools.length > 0 && openSchemas.length === 0,
  openSchemas.length ? openSchemas.map((t) => t.name).join(',') : `${tools.length}/${tools.length} geschlossen`)

const withoutRequired = tools.filter((t) => !Array.isArray(t.inputSchema?.required))
ok('mcp.schemas_declare_required_array',
  withoutRequired.length === 0,
  withoutRequired.map((t) => t.name).join(',') || 'alle mit required-Array')

const mission = tools.find((t) => t.name === 'factory_mission') || {}
const missionRequired = mission.inputSchema?.required || []
ok('mcp.mission_required_complete',
  missionRequired.includes('goal') && missionRequired.includes('sessionId'),
  `required=${missionRequired.join(',')}`)
ok('mcp.mission_documents_session_source',
  String(mission.description || '').includes('factory_session'),
  mission.description ? 'description nennt factory_session' : 'keine description')

// Die Pflichtfelder duerfen nicht still erweitert werden: board_post verlangt
// weiterhin nur body (Autor bleibt optional, der Daemon setzt einen Default).
const post = tools.find((t) => t.name === 'factory_board_post') || {}
ok('mcp.board_post_required_unchanged',
  (post.inputSchema?.required || []).join(',') === 'body',
  `required=${(post.inputSchema?.required || []).join(',') || 'leer'}`)

const patches = tools.find((t) => t.name === 'factory_patches') || {}
const patchEnum = patches.inputSchema?.properties?.action?.enum || []
ok('mcp.patches_enum_intact',
  patchEnum.join(',') === 'list,plan,apply' && String(patches.description || '').includes('FACTORY_PATCH_MCP_APPLY'),
  `enum=${patchEnum.join(',')}`)

// --- 3. Fehlerpfade: Werkzeug unbekannt, Methode unbekannt, kaputtes JSON ------
const bad = await rpc([
  { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'factory_nope', arguments: {} } },
  { jsonrpc: '2.0', id: 5, method: 'nope/method' },
  '{nicht json',
], { waitFor: 3 })
const callErr = bad.find((m) => m.id === 4)
ok('mcp.unknown_tool_reports_error',
  Boolean(callErr?.result?.isError) && String(callErr?.result?.content?.[0]?.text || '').includes('Unbekanntes Tool'),
  String(callErr?.result?.content?.[0]?.text || callErr?.error?.message || 'keine Antwort'))
const methodErr = bad.find((m) => m.id === 5)
ok('mcp.unknown_method_is_rpc_error',
  methodErr?.error?.code === -32601,
  `code=${methodErr?.error?.code}`)
const parseErr = bad.find((m) => m.score === undefined && m.jsonrpc === '2.0' && m.error?.code === -32700)
ok('mcp.parse_error_is_rpc_error', Boolean(parseErr), `code=${parseErr?.error?.code || 'keine'}`)

console.log(`PASS  mcpSchemas (${checks} Pruefungen, ${failed} Fehler)`)
process.exit(failed === 0 ? 0 : 1)
