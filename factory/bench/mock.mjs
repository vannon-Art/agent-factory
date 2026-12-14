// Mock-Modus: keine Keys, kein Netz, feste Antworten mit eingebauten Fehlern.
// Er misst Mechanismen, Overhead und Fehlerbehandlung, niemals Modellqualitaet.
import { cleanContract, EVIDENCE } from './tasks.mjs'

export const TRANSPORT_DEFECTS = new Set(['timeout', 'rate_limit', 'provider_error'])

export function contractText(contract) {
  return `CONTRACT:\n\`\`\`json\n${JSON.stringify(contract)}\n\`\`\``
}

function brokenText() {
  return 'CONTRACT:\n```json\n{"role":"thinker","status":"complete",'
}

export function defectText(task) {
  const contract = cleanContract(task)
  switch (task.defect) {
    case 'format': return brokenText()
    case 'missing_field': delete contract.summary; return contractText(contract)
    case 'empty_evidence': contract.evidence = []; return contractText(contract)
    case 'evidence_no_claim': contract.evidence = [EVIDENCE.unsupported]; return contractText(contract)
    case 'wrong_role': contract.role = 'orchestrator'; return contractText(contract)
    case 'wrong_judgment': contract.summary = task.defectSummary || contract.summary; return contractText(contract)
    case 'unrepairable': return 'Ich liefere keinen Contract und keine Belege.'
    default: return contractText(contract)
  }
}

// Ein reparierbarer Defekt weicht ab dem zweiten Versuch der sauberen Antwort;
// `unrepairable` bleibt kaputt. Ein bestaetigter Relation-Hinweis korrigiert
// nur die dafuer markierten Aufgaben.
export function mockCall({ task, attempt = 1, prompt = '', relationHint = null }) {
  const repaired = attempt > 1 && task.defect !== 'unrepairable'
  const relationFixed = Boolean(relationHint) && task.relationFix === true
  const defect = task.defect || null
  if (TRANSPORT_DEFECTS.has(defect) && !repaired) {
    return {
      text: '', promptTokens: Math.ceil(Buffer.byteLength(prompt, 'utf8') / 4), completionTokens: 0,
      transport: { class: defect, status: defect === 'rate_limit' ? 429 : defect === 'timeout' ? 0 : 500 },
    }
  }
  const text = repaired || relationFixed ? contractText(cleanContract(task)) : defectText(task)
  return {
    text, promptTokens: Math.ceil(Buffer.byteLength(prompt, 'utf8') / 4),
    completionTokens: Math.ceil(Buffer.byteLength(text, 'utf8') / 4), transport: null,
  }
}
