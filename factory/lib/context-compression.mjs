// Kontextkompression mit drei Ebenen und einer Buchhaltung.
//
// Die Idee ist absichtlich langweilig: bevor ein Modellwechsel den bisherigen
// Prompt in ein kleineres Fenster presst, wird gefragt, ob die Session
// Kompression erlaubt (0 = nein, 1 = ja). Nur bei 1 wird verdichtet. Jede
// Verdichtung bekommt eine Zeile in `context_compressions`; das Ergebnis bleibt
// an der Session und ist nach einem Neustart nachlesbar.
//
// Drei Ebenen:
//   agent   - mid-turn, direkt vor einem Modellwechsel nach API-Fehler.
//   turn    - vor einer Orchestrationsrunde.
//   session - nach einem terminalen Lauf; der Bericht waechst pro Runde.
//
// Die Fassade haelt die oeffentliche Exportliste; der Koerper liegt getrennt:
//   `compression/levels.mjs`   — Schwellen und Spezifikation der Ebenen.
//   `compression/messages.mjs` — Nachrichtentext, Belege, Digest, Budget-Schnitt.
//   `compression/store.mjs`    — Session-Schalter, Budget, Zeile in der Tabelle.
//   `compression/report.mjs`   — Zwischenbericht und Session-Report.
import { trace } from './trace.mjs'
import { assessCompressionSubstance } from './report-substance.mjs'
import { COMPRESSION_LEVELS } from './compression/levels.mjs'
import { compactMessages, evidenceFrom, fitMessages, messageText, messagesBytes } from './compression/messages.mjs'
import {
  compressionBudget, compressionStatus, inputBytesForModel, latestCompression, recordCompression,
} from './compression/store.mjs'

export { COMPRESSION_LEVELS } from './compression/levels.mjs'
export { messagesBytes } from './compression/messages.mjs'
export {
  compressionBudget, compressionStats, compressionStatus, inputBytesForModel,
  latestCompression, setCompressionEnabled,
} from './compression/store.mjs'
export {
  appendSessionReport, compressionReport, sessionReportHtml, sessionReportRows,
} from './compression/report.mjs'

export async function compressMessages(messages, {
  sessionId = null, jobId = null, agentId = null, level = 'agent',
  reason = '', inputBytes = 0, sessionBudgetBytes = 0, force = false,
} = {}) {
  const status = compressionStatus(sessionId)
  if (status.status !== 1) {
    await trace('compression.skipped', {
      sessionId: sessionId || null, jobId, agentId, level,
      status: status.status, grund: status.reason || 'deaktiviert',
    })
    return { compressed: false, status: 0, level, reason: status.reason, beforeBytes: messagesBytes(messages) }
  }
  const beforeBytes = messagesBytes(messages)
  const originalMessages = Array.isArray(messages) ? messages.length : 0
  const budgetBytes = compressionBudget(level, {
    inputBytes,
    sessionBudgetBytes: sessionBudgetBytes || status.budgetBytes,
  })
  const spec = COMPRESSION_LEVELS[level] || COMPRESSION_LEVELS.agent
  if (!force && beforeBytes <= budgetBytes) {
    return { compressed: false, status: 1, level, beforeBytes, afterBytes: beforeBytes, budgetBytes, reason: 'unter Schwelle' }
  }
  const priorRow = latestCompression(sessionId, level, jobId)
  let priorCovered = 0
  try { priorCovered = Number(JSON.parse(priorRow?.detail || '{}').coveredMessages || 0) || 0 } catch { priorCovered = 0 }
  const compacted = compactMessages(messages, { level, priorCovered })
  if (!compacted.old.length) {
    return { compressed: false, status: 1, level, beforeBytes, afterBytes: beforeBytes, budgetBytes, reason: 'keine aelteren Nachrichten' }
  }
  const { messages: fitted, dropped: fitDropped } = fitMessages(compacted.messages, budgetBytes)
  const droppedAll = [...(compacted.old || []), ...(compacted.priorDigests || []), ...fitDropped]
  const afterBytes = messagesBytes(fitted)
  // Der Aufrufer arbeitet mit demselben Array weiter. Eine Kopie waere ein
  // zweiter Kontext; genau das soll diese Ebene verhindern.
  if (Array.isArray(messages)) {
    messages.splice(0, messages.length, ...fitted)
  }
  const resultText = fitted.map((message) => `[${message.role}] ${messageText(message)}`).join('\n')
  // Substanzprüfung im Code: Ohne Entscheidung, Befund, Hindernis, gekippte
  // Prüfung oder Abnahme im Verdichteten gibt es keinen Zwischenbericht.
  const substance = assessCompressionSubstance({
    evidence: evidenceFrom([...(compacted.old || []), ...fitDropped]),
    digest: compacted.digest || '',
    messages: compacted.old,
  })
  const row = recordCompression({
    sessionId, jobId, agentId, level,
    method: compacted.method || spec.method,
    reason,
    beforeBytes,
    afterBytes,
    detail: {
      budgetBytes,
      inputBytes,
      keptRecent: compacted.recent.length,
      droppedMessages: (compacted.old?.length || 0) + fitDropped.length,
      // Frische: wie viele Nachrichten diese Verdichtung (kumulativ, ueber
      // die Runden) abdeckt. Alles danach steht unverdichtet im Kontext —
      // ein Digest ohne diese Zahl waere eine stale Behauptung.
      coveredMessages: priorCovered + (compacted.old?.length || 0) + fitDropped.length,
      // Volltext jeder abgedeckten Nachricht: nichts geht durch Verdichtung
      // oder Budget-Fit verloren. Der Kontext sieht den Digest, die
      // Buchhaltung behaelt alles.
      droppedTexts: droppedAll.map((message) => JSON.stringify(message)),
      evidenceLines: evidenceFrom([...(compacted.old || []), ...fitDropped]).length,
      originalMessages,
      // Der Zwischenbericht ist der Verdichtungs-Digest plus die Belege, die
      // im Kontext bleiben. Er wird nicht aus dem Modell neu erzeugt: genau
      // diese Zeilen sind der Stand, den der naechste Schritt sieht.
      hasSubstance: substance.ok,
      substanceReasons: substance.reasons,
      substanceLines: substance.lines,
      digest: compacted.digest || '',
      evidence: evidenceFrom([...(compacted.old || []), ...fitDropped]),
      status: 1,
    },
    result: resultText,
  })
  await trace('compression.applied', {
    compressionId: row?.id || null,
    sessionId, jobId, agentId, level,
    method: compacted.method || spec.method,
    reason: String(reason || '').slice(0, 200),
    beforeBytes, afterBytes, savedBytes: Math.max(0, beforeBytes - afterBytes),
    budgetBytes, keptRecent: compacted.recent.length, droppedMessages: compacted.old.length,
    hasSubstance: substance.ok, substanceReasons: substance.reasons,
  })
  return {
    compressed: true, status: 1, level,
    method: compacted.method || spec.method,
    beforeBytes, afterBytes,
    savedBytes: Math.max(0, beforeBytes - afterBytes),
    budgetBytes,
    id: row?.id || null,
    resultText,
    hasSubstance: substance.ok,
    substanceReasons: substance.reasons,
  }
}

// Vor einem Modellwechsel nach API-Fehler. Status 0 heisst: nicht anfassen.
export async function maybeCompressOnModelSwitch({
  messages, sessionId = null, jobId = null, agentId = null, role = '',
  model = null, reason = 'model_switch', inputBytes = 0,
} = {}) {
  const status = compressionStatus(sessionId)
  if (status.status !== 1) {
    await trace('compression.skipped', {
      sessionId: sessionId || null, jobId, agentId, level: 'agent',
      status: status.status, grund: status.reason || 'deaktiviert', wechsel: reason,
    })
    return { compressed: false, status: 0, level: 'agent', reason: status.reason }
  }
  return compressMessages(messages, {
    sessionId, jobId, agentId, level: 'agent', reason,
    inputBytes: inputBytes || inputBytesForModel(model),
    sessionBudgetBytes: status.budgetBytes,
  })
}

// Vor einer Orchestrationsrunde. Die Schwelle ist niedriger als beim
// Modellwechsel, aber hoch genug, dass ein kurzer Prompt unangetastet bleibt.
export async function compressTurnMessages({
  messages, sessionId = null, jobId = null, agentId = null, role = '',
  model = null, reason = 'turn_round', inputBytes = 0,
} = {}) {
  return compressMessages(messages, {
    sessionId, jobId, agentId, level: 'turn', reason,
    inputBytes: inputBytes || inputBytesForModel(model),
  })
}
