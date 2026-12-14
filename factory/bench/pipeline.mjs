// Ein Task-Durchlauf fuer einen Arm: Prompt bauen, Call(s) ausfuehren, drei
// Urteile bilden, Retry nur bei erkannter reparierbarer Klasse, Cache nur bei
// aktivem Dedupe. Jeder Modell-Call ist ein eigener Datensatz.
import { createHash } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { judge } from './judge.mjs'
import { isRepairable } from './errors.mjs'
import { armUses } from './mechanisms.mjs'

const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16)

export function buildPrompt(task, arm, relationHint = null) {
  const parts = [task.prompt]
  if (task.context) parts.push(armUses(arm, 'context') ? task.contextKeep || '' : `${task.context}\n${task.contextKeep || ''}`)
  else if (task.contextKeep) parts.push(task.contextKeep)
  if (relationHint) parts.push(`Bekannter Fehler aus frueheren Laeufen: ${relationHint}`)
  return parts.filter(Boolean).join('\n')
}

function detectedFailure(judged, arm) {
  if (judged.errorClass && ['timeout', 'rate_limit', 'provider_error', 'unknown'].includes(judged.errorClass)) return true
  if (armUses(arm, 'contract') && !judged.judgments.contract) return true
  if (armUses(arm, 'evidence') && !judged.judgments.evidence) return true
  if (armUses(arm, 'evidence') && !judged.contract) return true
  return false
}

function sum(list, key) {
  return list.reduce((total, entry) => total + (Number(entry[key]) || 0), 0)
}

export async function runTask({ task, arm, repetition, caller, cache, relationHint = null, model = 'mock', provider = 'mock', retryRateLimit = true }) {
  const prompt = buildPrompt(task, arm, armUses(arm, 'relation') ? relationHint : null)
  const promptHash = hash(prompt)
  if (armUses(arm, 'dedupe') && cache.has(promptHash)) {
    const hit = cache.get(promptHash)
    const call = {
      id: `${task.id}#${repetition}#${arm.id}#0`, taskId: task.id, arm: arm.id, repetition, attempt: 0,
      model, provider, promptHash, promptBytes: Buffer.byteLength(prompt, 'utf8'),
      promptTokens: 0, completionTokens: 0, totalTokens: 0, costUsd: 0, priceSource: null,
      latencyMs: 0, transport: null, errorClass: null, initialClass: null, cacheHit: true,
      judgments: hit.judgments, truePass: hit.truePass, falsePass: hit.falsePass, reportedComplete: hit.reportedComplete,
    }
    return {
      calls: [call],
      outcome: {
        taskId: task.id, arm: arm.id, repetition, truePass: hit.truePass, falsePass: hit.falsePass,
        reportedComplete: hit.reportedComplete, errorClass: hit.errorClass, calls: 0,
        tokens: 0, costUsd: 0, ms: 0, retries: 0, cacheHit: true,
      },
    }
  }

  const maxAttempts = armUses(arm, 'retry') ? 2 : 1
  const records = []
  let final = null
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const started = performance.now()
    let response = null
    let thrown = null
    try {
      response = await caller({ task, arm, attempt, prompt, relationHint })
    } catch (error) {
      thrown = error
    }
    const latencyMs = performance.now() - started
    const transport = response?.transport || (thrown ? { class: thrown.errorClass || 'unknown', status: thrown.status || 0, message: thrown.message } : null)
    const judged = judge({ task, raw: response?.text || '', transport })
    const record = {
      id: `${task.id}#${repetition}#${arm.id}#${attempt}`,
      taskId: task.id, arm: arm.id, repetition, attempt, model, provider,
      promptHash, promptBytes: Buffer.byteLength(prompt, 'utf8'),
      promptTokens: Number(response?.promptTokens) || 0,
      completionTokens: Number(response?.completionTokens) || 0,
      totalTokens: (Number(response?.promptTokens) || 0) + (Number(response?.completionTokens) || 0),
      costUsd: Number.isFinite(response?.costUsd) ? response.costUsd : null,
      priceSource: response?.priceSource || null,
      latencyMs: Math.round(latencyMs * 100) / 100,
      transport: transport ? { class: transport.class, status: transport.status || 0 } : null,
      errorClass: judged.errorClass, initialClass: judged.initialClass, cacheHit: false,
      judgments: judged.judgments, reasons: judged.reasons,
      truePass: Object.values(judged.judgments).every(Boolean),
      reportedComplete: !detectedFailure(judged, arm),
    }
    record.falsePass = record.reportedComplete && !record.truePass
    records.push(record)
    final = record
    if (!detectedFailure(judged, arm)) break
    if (attempt >= maxAttempts || !isRepairable(judged.errorClass)) break
    if (!retryRateLimit && judged.errorClass === 'rate_limit') break
  }

  const calls = records.length
  if (calls > 1 && final.errorClass && isRepairable(final.initialClass) && !final.truePass) {
    final.errorClass = 'unrepairable'
    final.reasons = { ...final.reasons, retry: `nach ${calls} Versuchen weiter ${final.initialClass}` }
  }
  const outcome = {
    taskId: task.id, arm: arm.id, repetition,
    truePass: final.truePass, falsePass: final.falsePass, reportedComplete: final.reportedComplete,
    errorClass: final.errorClass, initialClass: records[0]?.initialClass || null,
    calls, tokens: sum(records, 'totalTokens'),
    costUsd: records.every((entry) => Number.isFinite(entry.costUsd)) ? sum(records, 'costUsd') : null,
    ms: Math.round(sum(records, 'latencyMs') * 100) / 100,
    retries: Math.max(0, calls - 1), cacheHit: false,
  }
  // Nur echte Pässe werden wiederverwendet. Ein gecachter Falsch-Pass würde
  // den Fehler kostenlos vervielfachen und die Pass-Rate schönen.
  if (armUses(arm, 'dedupe') && final.truePass) cache.set(promptHash, outcome)
  return { calls: records, outcome }
}
