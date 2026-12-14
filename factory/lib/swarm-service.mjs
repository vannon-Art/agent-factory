// Schwarm-Domaene: validiert den Nutzerauftrag, waehlt den hierarchischen
// Wurzeljob oder den flachen Batch und schreibt die Jobs in dieselbe Session.
// HTTP bleibt in server.mjs; diese Schicht kennt weder Request noch Response.
import { config } from './store.mjs'
import { assertSessionObjectActive, getSession } from './session-repo.mjs'
import { trace } from './trace.mjs'
import { badRequest as bad } from './domain/errors.mjs'
import { armSessionRelease } from './release-service.mjs'
import { buildFlatSwarmTasks, wantsOrchestrator, swarmPolicy } from '../shared/domain.mjs'

export async function startSwarm(body = {}, session, queue = {}) {
  const { enqueue, enqueueBatch } = queue
  if (typeof enqueue !== 'function' || typeof enqueueBatch !== 'function') {
    throw new Error('Queue-Port fehlt: enqueue/enqueueBatch injizieren')
  }
  assertSessionObjectActive(session, {
    missingCode: 'not_found',
    missingMessage: 'Session unbekannt',
    inactiveCode: 'session_closed',
    closedMessage: 'Session ist geschlossen',
    archivedMessage: 'Session ist geschlossen',
  })
  // Session-Status vor dem Body lesen: ein geschlossener/unbekannter Aufruf
  // bleibt 409/404, auch wenn der Body kaputt ist. Der Reader ist injizierbar,
  // damit der Service ohne HTTP testbar bleibt.
  body = typeof body === 'function' ? await body() : await body
  const goal = String(body.goal || '').trim().slice(0, 4000)
  if (!goal) throw bad('goal ist Pflicht')
  armSessionRelease(session.id)
  const project = String(body.project || session.project || '—').trim().slice(0, 240)
  const policy = swarmPolicy(body, config.batch || {})
  if (wantsOrchestrator(body)) {
    const manager = await enqueue({
      role: 'orchestrator',
      task: `Nutzerauftrag: ${goal}\n\nDu bist Projektmanager. Zerlege den Auftrag in Abteilungen und delegiere per dispatch_job (einzeln) oder dispatch_jobs (1–12 Jobs atomar) an department-manager. Jeder Auftrag braucht Ziel, Scope, Abnahme und Abbruchkriterium. Du implementierst nichts selbst.`,
      context: `Projekt: ${project}\nSession: ${session.name}\nHierarchie: orchestrator -> department-manager -> team-lead -> code-researcher/editor/crosscheck/test-agent.`,
      sessionId: session.id,
    })
    await trace('swarm.hierarchy', {
      sessionId: session.id,
      projekt: project,
      jobId: manager.id,
      goal: goal.slice(0, 300),
      quelle: String(body.role || '').toLowerCase() === 'orchestrator' ? 'role' : body.orchestrator ? 'orchestrator' : 'hierarchical',
    })
    return { session: getSession(session.id), policy: { ...policy, hierarchical: true, orchestrator: true }, jobs: [manager] }
  }
  const jobs = await enqueueBatch(buildFlatSwarmTasks(goal, policy).map((task) => ({
    ...task,
    sessionId: session.id,
    context: `Projekt: ${project}\nSession: ${session.name}`,
  })))
  await trace('swarm.plan', { sessionId: session.id, projekt: project, jobs: jobs.length, policy, goal: goal.slice(0, 300) })
  return { session: getSession(session.id), policy, jobs }
}