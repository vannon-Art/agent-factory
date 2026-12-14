// Drei getrennte Urteile: Vertrag, Belege, inhaltliches Urteil. Ein echter
// Pass braucht alle drei. Ein Falsch-Pass ist die Pipeline-Meldung "fertig"
// bei mindestens einem negativen Urteil; er wird nie in die Pass-Rate
// eingerechnet.
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { extractContractResult, validateContract, evidenceProblem } from '../lib/domain/contract.mjs'
import { transportClass } from './errors.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SCHEMA = JSON.parse(readFileSync(path.join(ROOT, 'factory', 'contracts', 'output.json'), 'utf8'))

function contractClass(problem) {
  if (!problem) return null
  if (/^role im Contract/.test(problem)) return 'wrong_role'
  if (/evidence|Evidenz/i.test(problem)) return 'empty_evidence'
  return 'missing_field'
}

function parseEvidence(entry) {
  const raw = entry && typeof entry === 'object' ? entry.path : entry
  if (typeof raw !== 'string') return null
  const match = raw.trim().match(/^(.*):(\d+)(?:-(\d+))?$/)
  if (!match) return null
  return { file: match[1], line: Number(match[2]), lineTo: Number(match[3] || match[2]) }
}

// Belege ohne Aussage: Datei und Zeile existieren, aber die Zeile traegt den
// behaupteten Punkt nicht. Nur ein Pfad ist noch kein Beleg.
function supportOk(contract, task) {
  const expected = task.evidenceExpect === undefined ? 'Wahrheit' : task.evidenceExpect
  if (!expected) return { ok: true, reason: null }
  const entries = Array.isArray(contract?.evidence) ? contract.evidence : []
  if (!entries.length) return { ok: false, reason: 'keine Belege' }
  for (const entry of entries) {
    const parsed = parseEvidence(entry)
    if (!parsed) continue
    const file = path.resolve(ROOT, parsed.file)
    if (!existsSync(file)) continue
    const lines = readFileSync(file, 'utf8').split(/\r?\n/)
    const text = lines.slice(parsed.line - 1, parsed.lineTo).join('\n')
    if (new RegExp(expected, 'i').test(text)) return { ok: true, reason: null }
  }
  return { ok: false, reason: `kein Beleg enthaelt /${expected}/i` }
}

function contentOk(contract, task) {
  if (!contract) return false
  const text = [contract.summary, contract.scope, contract.acceptance, contract.board?.summary].filter(Boolean).join('\n')
  for (const pattern of task.expectAll || []) if (!new RegExp(pattern, 's').test(text)) return false
  for (const pattern of task.expectNone || []) if (new RegExp(pattern, 's').test(text)) return false
  return true
}

export function judge({ task, raw = '', transport = null, root = ROOT }) {
  const reasons = { contract: null, evidence: null, judgment: null }
  if (transport) {
    const errorClass = transport.class || transportClass(transport)
    return {
      contract: null,
      judgments: { contract: false, evidence: false, judgment: false },
      reasons: { contract: 'kein Contract: Transportfehler', evidence: 'keine Belege: Transportfehler', judgment: 'kein Urteil: Transportfehler' },
      errorClass: errorClass || 'unknown', initialClass: errorClass || 'unknown',
    }
  }
  const parsed = extractContractResult(raw)
  const contract = parsed.contract
  if (!contract) {
    return {
      contract: null,
      judgments: { contract: false, evidence: false, judgment: false },
      reasons: { contract: parsed.problem || 'Contract fehlt', evidence: 'keine Belege', judgment: 'kein Urteil' },
      errorClass: 'format', initialClass: 'format',
    }
  }
  const problem = (() => {
    try { return validateContract(SCHEMA, task.role || 'thinker', structuredClone(contract)) } catch (error) { return `Pruefung abgebrochen: ${error.message}` }
  })()
  const evidenceIssue = evidenceProblem(contract, root)
  const support = evidenceIssue ? { ok: false, reason: evidenceIssue } : supportOk(contract, task)
  const judgment = contentOk(contract, task)
  const judgments = { contract: !problem, evidence: !evidenceIssue && support.ok, judgment }
  reasons.contract = problem || null
  reasons.evidence = evidenceIssue || support.reason || null
  reasons.judgment = judgment ? null : `erwartet ${JSON.stringify(task.expectAll || [])}, verboten ${JSON.stringify(task.expectNone || [])}`
  let errorClass = null
  if (!judgments.contract) errorClass = contractClass(problem)
  else if (!judgments.evidence) errorClass = evidenceIssue ? 'empty_evidence' : 'evidence_no_claim'
  else if (!judgment) errorClass = 'wrong_judgment'
  return { contract, judgments, reasons, errorClass, initialClass: errorClass }
}
