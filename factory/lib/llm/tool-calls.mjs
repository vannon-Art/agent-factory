// Ausfuehrung der Tool-Calls eines Modellschritts. Reine Verschiebung aus
// `llm.mjs`: gleiche Reihenfolge, gleiche Traces.
//
// Zwei dokumentierte Defekte sind hier behoben (Suite:
// `factory/test/tool-calls.mjs`, alter Code dort 6 Fehler):
//   1. `catch { args = {} }` liess unparsebare Argumente still zu einem leeren
//      Objekt werden — das Werkzeug lief und antwortete mit "EISDIR" oder
//      "Pfad ausserhalb". Das Modell korrigierte dann den Pfad statt sein JSON.
//      Jetzt: kein Werkzeugaufruf, Nachricht
//      `{error:'tool_arguments_not_json', raw:<max 200 Zeichen>, ...}` + Trace.
//      Das ist eine sichtbare Verhaltensaenderung, kein stiller Wechsel.
//   2. `JSON.stringify(result).slice(0, 30000)` schickte bei Ueberschreitung
//      abgeschnittenes, ungueltiges JSON als Tool-Nachricht. Jetzt:
//      `{truncated:true, bytes:<n>, preview:<string>}` — weiter JSON, weiter
//      parsebar, und die Kappung ist sichtbar statt heimlich.
// Kleine Ergebnisse bleiben byte-identisch (`JSON.stringify(result)`).
//
// Rueckmeldung aus dem Evil-Twin-Review: die Grenze wurde zunaechst in
// UTF-16-Zeichen geprueft (`serialized.length`). Bei Nicht-ASCII gehen damit
// bis zu dreimal so viele Bytes an das Modell, wie das Limit erlaubt
// (16000 x 'ä' = 32002 Bytes, aber nur 16002 Zeichen). Deshalb entscheidet
// jetzt `Buffer.byteLength(..., 'utf8')`, und der Preview wird ebenfalls in
// Bytes geschnitten (ohne Surrogatpaare zu zerteilen), bis die gesamte
// Tool-Nachricht wieder unter dem Byte-Limit liegt.
import { execTool } from '../tools.mjs'
import { get } from '../db.mjs'
import { trace } from '../trace.mjs'
import { emitStage } from '../events/emit.mjs'

// Grenze in **Bytes** (UTF-8), nicht in UTF-16-Zeichen. `TOOL_RESULT_LIMIT`
// ist die Obergrenze der gesamten Tool-Nachricht, `TOOL_RESULT_PREVIEW_LIMIT`
// die Obergrenze des Preview-Strings (Zeichen *und* Bytes werden geprueft).
export const TOOL_RESULT_LIMIT = 30000
export const TOOL_RESULT_PREVIEW_LIMIT = 20000
export const TOOL_ARGS_RAW_LIMIT = 200

// Schneidet auf hoechstens `maxBytes` UTF-8-Bytes, ohne eine Sequenz (und
// damit ein Surrogatpaar) zu zerteilen. Ruckt dazu vom Schnittpunkt zurueck,
// solange das naechste Byte ein Continuation-Byte ist.
export function utf8Slice(text, maxBytes) {
  const buffer = Buffer.from(String(text ?? ''), 'utf8')
  if (buffer.length <= maxBytes) return buffer.toString('utf8')
  let end = Math.max(0, Math.floor(maxBytes))
  while (end > 0 && (buffer[end] & 0xc0) === 0x80) end -= 1
  return buffer.subarray(0, end).toString('utf8')
}

export function toolResultContent(result) {
  let serialized
  try {
    serialized = JSON.stringify(result) ?? 'null'
  } catch (error) {
    return JSON.stringify({ fehler: 'result_not_serializable', grund: error.message })
  }
  const bytes = Buffer.byteLength(serialized, 'utf8')
  if (bytes <= TOOL_RESULT_LIMIT) return serialized
  // JSON-Escaping kann den Preview wieder aufblaehen (Anfuehrungszeichen,
  // Backslashes, Steuerzeichen). Deshalb wird der Preview in Bytes geschnitten
  // und anschliessend verkleinert, bis die ganze Nachricht unter dem Limit
  // liegt — die Grenze gilt fuer das, was das Modell tatsaechlich liest.
  let previewBytes = Math.min(TOOL_RESULT_PREVIEW_LIMIT, TOOL_RESULT_LIMIT)
  let payload = buildTruncated(serialized, bytes, previewBytes)
  while (TOOL_RESULT_LIMIT < Buffer.byteLength(payload, 'utf8') && previewBytes > 0) {
    previewBytes = Math.floor(previewBytes * 0.9)
    payload = buildTruncated(serialized, bytes, previewBytes)
  }
  return payload
}

function buildTruncated(serialized, bytes, previewBytes) {
  return JSON.stringify({
    truncated: true,
    bytes,
    preview: utf8Slice(serialized, previewBytes),
  })
}

function toolArgsErrorContent(raw) {
  const text = String(raw ?? '')
  const payload = { error: 'tool_arguments_not_json', raw: text.slice(0, TOOL_ARGS_RAW_LIMIT) }
  if (text.length > TOOL_ARGS_RAW_LIMIT) {
    payload.rawTruncated = true
    payload.rawBytes = Buffer.byteLength(text, 'utf8')
  }
  return JSON.stringify(payload)
}

// Reine Leseoperationen duerfen innerhalb eines Modellschritts ueberlappen.
// Writes, Tests, Dispatch und die interne Fassade bleiben seriell und sind
// zugleich die Barriere zwischen zwei Read-Buendeln.
export const PARALLEL_READ_TOOLS = Object.freeze(new Set([
  'read_file',
  'list_dir',
  'search_code',
  'read_session_note',
  'read_job_result',
]))

export async function runToolCalls(calls, {
  messages,
  role,
  jobId,
  agentId = null,
  sessionId,
  workspaceRoot,
  workspaceName,
  workspaceReadOnly,
  factoryWorktree,
  executeTool = execTool,
} = {}) {
  const prepared = (Array.isArray(calls) ? calls : []).map((call) => {
    const name = call.function?.name
    const rawArgs = call.function?.arguments
    let args = {}
    let argsInvalid = false
    try {
      const parsed = JSON.parse(rawArgs || '{}')
      // Ein Top-Level-Wert, der kein Objekt ist, kann keine benannten Argumente
      // tragen (`null`, Zahl, String, Array). Das ist derselbe Fehlerfall.
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) argsInvalid = true
      else args = parsed
    } catch {
      argsInvalid = true
    }
    return { call, name, rawArgs, args, argsInvalid }
  })

  const executeOne = async (item) => {
    // Die Schreibfreigabe kommt aus dem Job-Datensatz, nicht aus dem Modell:
    // ein Aufruf kann sich seine Freigabe nicht selbst mitbringen.
    let approvals = []
    if (jobId) {
      try {
        const row = get('SELECT approvals FROM jobs WHERE id = ?', jobId)
        approvals = JSON.parse(row?.approvals || '[]')
      } catch { approvals = [] }
    }
    const toolStarted = performance.now()
    try {
      const result = await executeTool(item.name, item.args, {
        role, jobId, agentId, sessionId, workspaceRoot, workspaceName, workspaceReadOnly, factoryWorktree, approvals,
      })
      emitStage('tool', performance.now() - toolStarted, { jobId, sessionId, role, extra: { tool: item.name, ok: true } })
      await trace('tool.call', {
        jobId,
        role,
        werkzeug: item.name,
        ziel: item.args.path || item.args.pattern || '',
        ok: true,
      })
      return result
    } catch (error) {
      emitStage('tool', performance.now() - toolStarted, { jobId, sessionId, role, extra: { tool: item.name, ok: false } })
      await trace('tool.call', {
        jobId,
        role,
        werkzeug: item.name,
        ziel: item.args.path || item.args.pattern || '',
        ok: false,
        fehler: error.message,
      })
      return { fehler: error.message }
    }
  }

  const invalidMessage = async (item) => {
    await trace('tool.call', {
      jobId,
      role,
      werkzeug: item.name,
      ziel: '',
      ok: false,
      fehler: 'tool_arguments_not_json',
    })
    return {
      role: 'tool',
      tool_call_id: item.call.id,
      content: toolArgsErrorContent(item.rawArgs),
    }
  }

  let index = 0
  while (index < prepared.length) {
    const item = prepared[index]
    if (item.argsInvalid) {
      messages.push(await invalidMessage(item))
      index += 1
      continue
    }
    // Nicht-Reads laufen einzeln und in Reihenfolge: sie sind die Barriere.
    if (!PARALLEL_READ_TOOLS.has(item.name)) {
      const result = await executeOne(item)
      messages.push({
        role: 'tool',
        tool_call_id: item.call.id,
        content: toolResultContent(result),
      })
      index += 1
      continue
    }

    // Ein zusammenhaengendes Read-Buendel wird parallel ausgefuehrt; die
    // Nachrichten werden danach in der urspruenglichen Call-Reihenfolge
    // angehaengt. Ein Fehler eines Reads bleibt auf seine Nachricht begrenzt,
    // weil executeOne ihn selbst in `{fehler}` uebersetzt.
    const batch = []
    while (index < prepared.length && !prepared[index].argsInvalid && PARALLEL_READ_TOOLS.has(prepared[index].name)) {
      batch.push(prepared[index])
      index += 1
    }
    const results = await Promise.all(batch.map((entry) => executeOne(entry)))
    for (let i = 0; i < batch.length; i += 1) {
      messages.push({
        role: 'tool',
        tool_call_id: batch[i].call.id,
        content: toolResultContent(results[i]),
      })
    }
  }
}
