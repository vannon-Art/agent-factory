// Orchestrator-Haertung: Shinon ordnet ein, entscheidet aus der von der Runtime
// gelieferten Lage (Hierarchie, Projektstruktur, fruehere Blocker, Contract-
// Snapshots) und beruehrt selbst keine Dateiinhalte. Diese Datei baut die Lage,
// plant die Delegation und haertet sie deterministisch (Kontextsammler fuer den
// Editor, Bereichswache fuer Teamleads, Contract-Snapshot vor jeder Pruefung).
import { listContractSnapshots } from './contract-snapshots.mjs'

export const DELEGATION_LIMIT = 8
export const CONTEXT_ROLES = Object.freeze([
  'kontext', 'harvest', 'code-researcher', 'code-searcher', 'file-picker', 'function-mapper', 'export-mapper',
])
export const WATCH_ROLES = Object.freeze(['crosscheck', 'evil-twin', 'red-team', 'gate', 'test-agent'])
export const REVIEW_REF_ROLES = Object.freeze(['crosscheck', 'evil-twin', 'red-team', 'gate', 'test-agent'])

// Testbelege kann nur die Gate-Rolle erzeugen; solche Auftraege bekommen
// deterministisch eine gate-Delegation, auch wenn das Modell editor waehlt.
const EVIDENCE_REQUEST = /\bnpm\s+test\b|testprotokoll|testprotokolle|testlauf|run_check|exit-?code|stdout|stderr|tests\/(?:cli-test|mcp-smoke|mcp-http-test)\.mjs/i

const ROLE_GROUPS = Object.freeze([
  { key: 'leitung', label: 'Leitung', roles: ['orchestrator', 'department-manager', 'team-lead'] },
  { key: 'kontext', label: 'Kontextsammlung', roles: ['kontext', 'harvest', 'code-researcher', 'code-searcher', 'file-picker', 'function-mapper', 'export-mapper', 'thinker', 'reason', 'distill', 'compress'] },
  { key: 'umsetzung', label: 'Umsetzung', roles: ['editor', 'runner', 'art-director', 'git-integrator', 'git-rebaser', 'git-conflict-thinker', 'git-scout', 'post-commit'] },
  { key: 'pruefung', label: 'Pruefung und Wache', roles: ['crosscheck', 'evil-twin', 'red-team', 'test-agent', 'gate', 'static-analyst', 'preflight', 'publish'] },
])

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')
const clip = (value, max) => (value.length > max ? `${value.slice(0, max - 1)}…` : value)
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function hierarchyText(roles) {
  const known = Array.isArray(roles) ? roles.filter((role) => typeof role === 'string' && role.trim()) : []
  const remaining = new Set(known)
  const lines = []
  for (const group of ROLE_GROUPS) {
    const members = group.roles.filter((role) => !known.length || known.includes(role))
    for (const role of members) remaining.delete(role)
    if (members.length) lines.push(`- ${group.label}: ${members.join(', ')}`)
  }
  if (remaining.size) lines.push(`- Weitere: ${[...remaining].sort().join(', ')}`)
  return lines.join('\n') || '- keine Rollen gemeldet'
}

function structureText(files) {
  const list = Array.isArray(files) ? files.filter((file) => typeof file === 'string' && file.trim()) : []
  if (!list.length) {
    return 'Leerer Workspace ohne Dateien. Ein Editor kann direkt spawnen, damit es etwas zu analysieren gibt.'
  }
  const counts = new Map()
  for (const file of list) {
    const parts = file.split('/')
    const area = parts.length > 1 ? `${parts[0]}/` : '(Wurzel)'
    counts.set(area, (counts.get(area) || 0) + 1)
  }
  const areas = [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 8)
  const shown = list.slice(0, 8).map((file) => clip(file, 60)).join(', ')
  return `Dateien: ${list.length}; Bereiche: ${areas.map(([area, count]) => `${area} ${count}`).join(', ')}. Beispiele: ${shown}`
}

function blockerOf(job) {
  const result = isRecord(job?.result) ? job.result : {}
  const contract = isRecord(result.contract) ? result.contract : {}
  const findings = Array.isArray(contract.findings) ? contract.findings : []
  const findingText = findings
    .filter(isRecord)
    .map((entry) => [entry.problem, entry.required_correction && `Korrektur: ${entry.required_correction}`].filter(Boolean).join(' - '))
    .filter(Boolean)
    .join('; ')
  const known = Array.isArray(contract.board?.knownIssues) ? contract.board.knownIssues.filter((entry) => cleanText(entry)) : []
  return cleanText(contract.blockedReason) || cleanText(contract.missingInput) || cleanText(contract.reason)
    || cleanText(result.error) || findingText || known.join('; ')
}

function historyText(store, currentJob) {
  const jobs = store && typeof store.listJobs === 'function' ? store.listJobs() : []
  const entries = jobs
    .filter((job) => isRecord(job) && job.id !== currentJob?.id)
    .slice()
    .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
    .slice(0, 20)
  const blockers = entries
    .map((job) => ({ job, blocker: blockerOf(job) }))
    .filter((entry) => entry.blocker)
    .slice(0, 6)
  if (!blockers.length) return 'Keine frueheren Blocker in diesem Workspace belegt.'
  return blockers.map(({ job, blocker }) => {
    const goal = clip(cleanText(job.goal).replace(/\s+/g, ' '), 90)
    const state = cleanText(job.state) || 'unbekannt'
    return `- [${state}] ${job.role || 'Rolle'} ${job.id}: ${goal || 'ohne Ziel'} -> Blocker: ${clip(blocker.replace(/\s+/g, ' '), 180)}`
  }).join('\n')
}

function snapshotText(snapshots) {
  const list = Array.isArray(snapshots) ? snapshots : []
  if (!list.length) return 'Noch keine Contract-Snapshots vorhanden.'
  return list.slice(0, 6).map((snap) => {
    const contract = isRecord(snap.contract) ? snap.contract : {}
    const scope = clip(cleanText(contract.scope).replace(/\s+/g, ' '), 130) || 'ohne Scope'
    const base = snap.derivedFrom ? `, basiert auf ${snap.derivedFrom}` : ''
    return `- ${snap.id} (r${snap.revision}${base}): ${snap.title} | Scope: ${scope} | Abnahme: ${clip(cleanText(contract.acceptance).replace(/\s+/g, ' '), 100) || 'fehlt'}`
  }).join('\n')
}

// Die Lage ist die einzige Datenquelle der Orchestratorin: keine Dateiinhalte,
// nur Hierarchie, Struktur, belegte fruehere Blocker und vorhandene Snapshots.
export function buildOrchestratorBrief({
  store, job, workspaceFiles = [], roles = [], workspaceRoot = '', snapshots = null,
} = {}) {
  let list = Array.isArray(snapshots) ? snapshots : []
  if (!Array.isArray(snapshots)) {
    try {
      list = workspaceRoot ? listContractSnapshots({ workspaceRoot }) : []
    } catch {
      list = []
    }
  }
  return [
    '## Lage (echte Runtime-Daten; keine Dateiinhalte)',
    '### Rollenhierarchie',
    hierarchyText(roles),
    '### Projektstruktur',
    structureText(workspaceFiles),
    '### Fruehere Blocker und Ergebnisse (historisch)',
    historyText(store, job),
    '### Contract-Snapshots (wiederverwendbar und anpassbar)',
    snapshotText(list),
    '### Ausfuehrungsrecht',
    '- Nur die Rolle gate darf freigegebene Testdateien (tests/cli-test.mjs, tests/mcp-smoke.mjs, tests/mcp-http-test.mjs) und das npm-Testskript (run_check mit script "test", entspricht npm test) ausfuehren und liefert Exit-Code, stdout und stderr.',
    '- editor, kontext und andere Rollen haben kein Ausfuehrungsrecht; verlange von ihnen keine Testlaeufe oder Kommandos.',
  ].join('\n')
}

// Delegation nur aus einem erfolgreichen Orchestrator-Vertrag: ein blockierter
// oder gescheiterter Plan darf keine Kinder starten (kein stiller Weiterlauf).
const DELEGATION_STATUSES = new Set(['complete', 'complete_with_warnings'])
export function delegationAllowed(contract) {
  return Boolean(contract && typeof contract === 'object' && DELEGATION_STATUSES.has(contract.status))
}

// Delegation aus dem Orchestrator-Contract: strukturell bereinigen und
// deterministisch haerten. Der Orchestrator entscheidet die Rollen; die Runtime
// stellt sicher, dass niemand unueberwacht bleibt und dem Editor Kontext dient.
export function planDelegation({ contract, workspaceEmpty = false, knownRoles = [], snapshotPath = '', parentGoal = '' } = {}) {
  const raw = Array.isArray(contract?.delegation) ? contract.delegation : []
  const known = Array.isArray(knownRoles) ? knownRoles : []
  const planned = []
  for (const entry of raw.slice(0, DELEGATION_LIMIT)) {
    if (!isRecord(entry)) continue
    const role = cleanText(entry.role)
    const goal = cleanText(entry.goal)
    if (!role || !goal || role === 'orchestrator') continue
    if (known.length && !known.includes(role)) continue
    planned.push({ role, goal, origin: 'orchestrator', contractRef: null })
  }
  const hasEditor = planned.some((entry) => entry.role === 'editor')
  const hasContext = planned.some((entry) => CONTEXT_ROLES.includes(entry.role))
  const contextRole = CONTEXT_ROLES.find((role) => !known.length || known.includes(role)) || null
  // Leerer Workspace ohne Editor: niemand koennte dort arbeiten. Die Runtime
  // ergaenzt deterministisch einen Editor, der das Skelett anlegt.
  if (workspaceEmpty && planned.length > 0 && !hasEditor && (known.length === 0 || known.includes('editor'))) {
    planned.unshift({
      role: 'editor',
      goal: `Lege im leeren Workspace ein minimales, lauffaehiges Projektskelett an (Einstieg, Module, package.json, Tests) und nenne die angelegten Pfade. Bezug: ${clip(cleanText(parentGoal), 300) || 'Auftrag aus dem Orchestrator-Vertrag'}`,
      origin: 'auto-skeleton',
      contractRef: null,
    })
  }
  if (hasEditor && !hasContext && !workspaceEmpty && contextRole) {
    const editorGoals = planned.filter((entry) => entry.role === 'editor').map((entry) => entry.goal).join(' | ')
    planned.unshift({
      role: contextRole,
      goal: `Sammle vor dem Editor-Auftrag den relevanten Kontext im Workspace: ${clip(editorGoals, 500)}`,
      origin: 'auto-context',
      contractRef: null,
    })
  }
  const gateKnown = known.length === 0 || known.includes('gate')
  const hasGate = planned.some((entry) => entry.role === 'gate')
  const evidenceText = [parentGoal, ...raw.slice(0, DELEGATION_LIMIT).map((entry) => (isRecord(entry) ? cleanText(entry.goal) : '')), ...planned.map((entry) => entry.goal)]
    .filter((entry) => typeof entry === 'string' && entry.trim())
    .join(' | ')
  if (!hasGate && gateKnown && EVIDENCE_REQUEST.test(evidenceText)) {
    planned.push({
      role: 'gate',
      goal: `Fuehre die freigegebenen Tests mit run_check aus (Testdatei als path oder npm-Testskript script "test") und belege Exit-Code, stdout und stderr woertlich; behaupte nichts ohne Protokoll. Auftragskontext: ${clip(cleanText(evidenceText), 400)}`,
      origin: 'auto-evidence',
      contractRef: null,
    })
  }
  const leads = planned.filter((entry) => entry.role === 'team-lead')
  const hasWatch = planned.some((entry) => WATCH_ROLES.includes(entry.role))
  if (leads.length && !hasWatch) {
    const areas = leads.map((entry) => entry.goal).join(' | ')
    planned.push({
      role: 'crosscheck',
      goal: `Ueberwache den Bereich des Teamleads und pruefe seine Ergebnisse: ${clip(areas, 500)}`,
      origin: 'auto-watch',
      contractRef: null,
    })
  }
  return planned.slice(0, DELEGATION_LIMIT + 2).map((entry) => ({
    ...entry,
    contractRef: snapshotPath && REVIEW_REF_ROLES.includes(entry.role) ? snapshotPath : null,
  }))
}

// Auftragstext fuer ein delegiertes Kind: Contract-Snapshot zuerst, dann der
// eigentliche Auftrag, optional Erkenntnisse aus frueheren Delegationen.
export function decorateDelegationGoal({ child, parentJob, snapshotPath = '', prior = '' } = {}) {
  const parts = []
  if (snapshotPath) {
    parts.push(`Kontrakt-Snapshot: ${snapshotPath}`)
    if (REVIEW_REF_ROLES.includes(child?.role)) {
      parts.push('Lies diesen Contract-Snapshot ZUERST statisch vollstaendig mit read_file und pruefe ihn auf Wasserdichtigkeit (Scope, Abnahme, Belege, Blocker). Lies danach die Codebasis und pruefe die Umsetzung gegen den Contract.')
    } else {
      parts.push('Lies den Contract-Snapshot vor der Arbeit; Scope und Abnahme sind verbindlich.')
    }
  }
  parts.push(`Auftrag von ${parentJob?.role || 'orchestrator'} (${parentJob?.id || 'Job'}):\n${cleanText(child?.goal)}`)
  if (cleanText(prior)) parts.push(`Erkenntnisse aus frueheren Delegationen:\n${cleanText(prior)}`)
  return parts.join('\n\n')
}

// Kompakte Zusammenfassung eines erledigten Kind-Jobs fuer nachfolgende
// Delegationen (echte Zusammenfassung, Findings, Handoff; keine Erfindung).
export function jobDigest(job) {
  const contract = isRecord(job?.result?.contract) ? job.result.contract : {}
  const parts = [`${job?.role || 'Rolle'} (${cleanText(job?.state) || 'unbekannt'}): ${cleanText(contract.summary) || cleanText(job?.result?.error) || 'ohne Zusammenfassung'}`]
  const findings = Array.isArray(contract.findings) ? contract.findings.filter(isRecord) : []
  if (findings.length) parts.push(`Findings: ${clip(findings.map((entry) => cleanText(entry.problem)).filter(Boolean).join('; '), 260)}`)
  const handoff = cleanText(contract.board?.handoff)
  if (handoff) parts.push(`Handoff: ${clip(handoff, 200)}`)
  const tasks = Array.isArray(contract.board?.openTasks) ? contract.board.openTasks.filter((entry) => cleanText(entry)) : []
  if (tasks.length) parts.push(`Offene Aufgaben: ${clip(tasks.join('; '), 200)}`)
  return `- ${clip(parts.join(' | '), 600)}`
}
