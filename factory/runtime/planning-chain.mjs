// Planungskette vor dem Ergebnisvertrag: Bei neuen Projekten, kreativen
// Auftraegen oder Fokus-Bias holt die Runtime vor dem Orchestrator-Vertrag
// Perspektiven aus verschiedenen Rollen ein. Der Vertrag ist der letzte Schritt.
export const PLAN_CHAIN_MARKER = '[planungskette]'
export const CHAIN_PERSPECTIVES = Object.freeze([
  {
    role: 'thinker',
    perspective: 'Idee und Struktur',
    question: 'Entwirf aus deiner Perspektive die tragende Idee: Kern, Aufbau, Reihenfolge der Schritte und was den groessten Unterschied macht. Liefere Scope, Abnahme und die billigste Pruefung, die den Plan umwerfen wuerde.',
  },
  {
    role: 'art-director',
    perspective: 'Gestaltung und Wirkung',
    question: 'Entwirf aus deiner Perspektive die Gestaltung: Wirkung auf den Nutzer, Stimmung, Bildsprache, Fuehrung und woran man das Ergebnis erkennt. Keine Deutung ohne konkreten Vorschlag.',
  },
  {
    role: 'reason',
    perspective: 'Gegenprobe und Alternativen',
    question: 'Pruefe die naheliegende Loesung als Gegenprobe: Welche Annahmen sind Fokus-Bias, welche Alternativen wurden uebersehen, und was wuerde den Plan zuerst umwerfen?',
  },
])

// Kreativauftraege: bewusst enge Stichworte, damit ein Reparatur- oder
// Routineauftrag nicht blind eine Perspektivenkette ausloest.
export const CREATIVE_TASK_PATTERN = /\b(kreativ\w*|konzept\w*|design\w*|story\w*|weltbau\w*|charakter\w*|progression\w*|roguelike\w*|roughlite\w*|prototyp\w*|prototype\w*|brainstorm\w*|ideation|kampagne\w*|erlebnis\w*|art[- ]?direction|vision\w*|neues spiel|neues projekt|von grund auf)\b/i
const PROVIDER_EXITS = new Set([90, 91])
const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const clip = (value, max) => (value.length > max ? `${value.slice(0, max - 1)}…` : value)

// Fokus-Bias: eine Rolle haengt wiederholt fest (blockiert oder inhaltlich
// gescheitert, nicht an Provider-Fehlern) oder der Loop-Guard hat gestoppt.
export function focusBias(jobs = []) {
  const recent = (Array.isArray(jobs) ? jobs : []).slice(-12)
  if (recent.some((job) => job?.result?.loopGuard?.stopped === true)) return true
  const stuck = new Map()
  for (const job of recent) {
    const state = clean(job?.state)
    if (!job || !['failed', 'blocked'].includes(state)) continue
    if (state === 'failed' && PROVIDER_EXITS.has(Number(job.exit))) continue
    const role = clean(job.role)
    if (!role) continue
    stuck.set(role, (stuck.get(role) || 0) + 1)
  }
  return [...stuck.values()].some((count) => count >= 2)
}

export function planningChainNeed({ goal = '', workspaceEmpty = false, jobs = [] } = {}) {
  const reasons = []
  // Neues Projekt heisst: leerer Workspace und noch keine Job-Historie.
  const hasHistory = Array.isArray(jobs) && jobs.length > 0
  if (workspaceEmpty && !hasHistory) reasons.push('new_project')
  if (CREATIVE_TASK_PATTERN.test(String(goal ?? ''))) reasons.push('creative_task')
  if (focusBias(jobs)) reasons.push('focus_bias')
  return { needed: reasons.length > 0, reasons }
}

export function perspectiveGoalText({ goal = '', perspective = {} } = {}) {
  const role = clean(perspective.role) || 'Rolle'
  const name = clean(perspective.perspective) || role
  return [
    `Planungskette (${PLAN_CHAIN_MARKER} Perspektive ${name}, Rolle ${role}):`,
    clean(perspective.question) || 'Bringe deine Perspektive ein.',
    'Deine Perspektive fliesst in den Ergebnisvertrag der Orchestratorin ein; du aenderst keine Dateien und startest keine Delegation.',
    '',
    `Ursprungsauftrag:\n${clean(goal)}`,
  ].join('\n')
}

export function chainDigest(job) {
  const contract = job?.result?.contract
  if (contract && ['complete', 'complete_with_warnings'].includes(clean(job?.state))) {
    const parts = [clean(contract.summary)]
    const scope = clean(contract.scope)
    if (scope) parts.push(`Scope: ${scope}`)
    const findings = Array.isArray(contract.findings)
      ? contract.findings.map((entry) => clean(entry?.problem)).filter(Boolean)
      : []
    if (findings.length) parts.push(`Befunde: ${findings.join('; ')}`)
    return clip(parts.filter(Boolean).join(' | ') || 'ohne Zusammenfassung', 600)
  }
  const reason = clean(contract?.blockedReason) || clean(contract?.missingInput) || clean(job?.result?.error) || clean(job?.result?.code) || 'ohne Ergebnis'
  return clip(`nicht abgeschlossen (${clean(job?.state) || 'unbekannt'}): ${reason}`, 600)
}

export function chainBriefText(results = [], reasons = []) {
  const lines = [
    `${PLAN_CHAIN_MARKER} Die kreative Planungskette ist abgeschlossen (${reasons.join(', ')}). Der Ergebnisvertrag ist ihr letzter Schritt.`,
    'Uebernimm die Perspektiven in plan.chain: mindestens zwei verschiedene Rollen, je {role, perspective, contribution}; erfinde keine Beitraege.',
  ]
  for (const entry of results) lines.push(`- ${entry.role} (${entry.perspective}): ${chainDigest(entry.job)}`)
  return lines.join('\n')
}

// Fuehrt die Perspektiven als echte Jobs aus und haengt den Abschluss-Brief
// an das Ziel des Orchestrator-Jobs; der Orchestrator baut erst dann den Vertrag.
export async function preparePlanningChain({ ctx, job, runTurn, nextJobId, clock = Date.now } = {}) {
  if (!job || job.role !== 'orchestrator' || job.missionId || String(job.goal || '').includes(PLAN_CHAIN_MARKER)) return job
  const workspace = ctx?.workspace
  const files = workspace && typeof workspace.readTree === 'function' ? Object.keys(workspace.readTree()) : []
  const jobs = typeof ctx?.store?.listJobs === 'function' ? ctx.store.listJobs().filter((entry) => entry.id !== job.id) : []
  const need = planningChainNeed({ goal: job.goal, workspaceEmpty: files.length === 0, jobs })
  if (!need.needed) return job
  const results = []
  for (const perspective of CHAIN_PERSPECTIVES) {
    const created = ctx.store.createJob({
      id: nextJobId(), role: perspective.role,
      goal: perspectiveGoalText({ goal: job.goal, perspective }),
      now: clock(),
    })
    ctx.eventLog.append({
      type: 'job.assigned', jobId: created.id,
      payload: { state: 'queued', planningChain: job.id, perspective: perspective.perspective },
    })
    const claimed = ctx.store.claimJob(created.id)
    if (claimed) {
      try {
        await runTurn(claimed, { history: [] })
      } catch (error) {
        const stored = ctx.store.getJob(created.id)
        if (stored && stored.state === 'running') {
          ctx.store.finishJob(created.id, {
            state: 'failed', exit: 99, result: { error: error?.message || String(error), code: 'runtime_error' }, now: clock(),
          })
          ctx.eventLog.append({ type: 'job.failed', jobId: created.id, payload: { state: 'failed' } })
        }
      }
    }
    results.push({ ...perspective, job: ctx.store.getJob(created.id) })
  }
  const goal = `${String(job.goal).trim()}\n\n${chainBriefText(results, need.reasons)}`
  ctx.store.updateJobGoal(job.id, goal)
  return { ...job, goal }
}
