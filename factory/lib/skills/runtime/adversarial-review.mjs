// Skill `adversarial-review` als Skript: `block` braucht ein blockierendes
// Finding; `blocking: true` nur bei critical/high. Ein Review ohne Scope ist
// keine Freigabe.
import {
  asText, isEvidenceRef, nonEmptyString, parseJsonOutput, result, violation,
} from './_shared.mjs'

export const meta = {
  id: 'adversarial-review',
  file: 'factory/skill/adversarial-review.md',
  purpose: 'Widerlegender Review mit belegten Findings, Scope und Urteil.',
  roles: ['evil-twin', 'red-team', 'crosscheck', 'static-analyst'],
}

const STATUS = ['complete', 'partial', 'blocked']
const VERDICT = ['pass', 'pass_with_notes', 'block']
const SEVERITY = ['critical', 'high', 'medium', 'low']
const CONFIDENCE = ['high', 'medium', 'low']

export function run(input = {}) {
  const out = []
  const { value, error } = parseJsonOutput(asText(input))
  if (error) {
    return result('adversarial-review', { status: 'invalid_output', verdict: null, review_scope: '', findings: [] },
      [violation('adversarial-review', 'json', error)])
  }
  if (!STATUS.includes(value.status)) out.push(violation('adversarial-review', 'status', `status ${value.status || '(leer)'}`))
  if (!VERDICT.includes(value.verdict)) out.push(violation('adversarial-review', 'verdict', `verdict ${value.verdict || '(leer)'}`))
  if (!nonEmptyString(value.review_scope)) out.push(violation('adversarial-review', 'scope', 'review_scope fehlt'))
  const findings = Array.isArray(value.findings) ? value.findings : null
  if (!findings) {
    out.push(violation('adversarial-review', 'findings', 'findings fehlt'))
    return result('adversarial-review', { status: value.status || null, verdict: value.verdict || null, review_scope: value.review_scope || '', findings: [] }, out)
  }
  const blocking = []
  for (const [index, finding] of findings.entries()) {
    const where = finding?.id || `findings[${index}]`
    if (!/^F-\d+$/.test(String(finding?.id || ''))) out.push(violation('adversarial-review', 'id', where))
    if (!SEVERITY.includes(finding?.severity)) out.push(violation('adversarial-review', 'severity', `${where}: ${finding?.severity}`))
    if (!CONFIDENCE.includes(finding?.confidence)) out.push(violation('adversarial-review', 'confidence', `${where}: ${finding?.confidence}`))
    if (!nonEmptyString(finding?.problem)) out.push(violation('adversarial-review', 'problem', where))
    if (!nonEmptyString(finding?.required_correction)) out.push(violation('adversarial-review', 'correction', where))
    if (!nonEmptyString(finding?.impact)) out.push(violation('adversarial-review', 'impact', where))
    const evidence = Array.isArray(finding?.evidence) ? finding.evidence : []
    if (!evidence.length) out.push(violation('adversarial-review', 'evidence', where))
    else if (!evidence.every((entry) => isEvidenceRef(entry))) {
      out.push(violation('adversarial-review', 'evidence_form', where))
    }
    if (finding?.blocking === true) {
      if (!['critical', 'high'].includes(finding?.severity)) {
        out.push(violation('adversarial-review', 'blocking_severity', `${where}: blocking bei ${finding?.severity}`))
      }
      blocking.push(where)
    }
  }
  if (value.verdict === 'block' && !blocking.length) {
    out.push(violation('adversarial-review', 'block_without_finding', 'verdict block ohne blockierendes Finding'))
  }
  if (value.verdict === 'pass' && findings.some((finding) => ['critical', 'high'].includes(finding?.severity))) {
    out.push(violation('adversarial-review', 'pass_with_critical', 'verdict pass trotz critical/high'))
  }
  for (const field of ['unreviewed', 'limitations']) {
    if (value[field] !== undefined && !Array.isArray(value[field])) {
      out.push(violation('adversarial-review', field, `${field} ist kein Array`))
    }
  }
  return result('adversarial-review', {
    status: value.status || null,
    verdict: value.verdict || null,
    review_scope: value.review_scope || '',
    findings,
    blocking: blocking.length,
  }, out)
}
