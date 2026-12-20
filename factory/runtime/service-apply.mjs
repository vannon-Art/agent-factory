// Apply-Teil der Runtime: Deliverable im getrennten Ziel anwenden und den
// Zielstatus melden. Aus service.mjs ausgelagert, damit der LOC-Cap haelt.
import { applyDeliverableToDirectory } from '../delivery/fs-apply.mjs'
import { applyTargetStatus } from './apply-target.mjs'
import { RuntimeError } from './errors.mjs'

export function createApplyHelpers({ multi, gateway, readContext, clock } = {}) {
  function findJobForDeliverable(ctx, id) {
    if (!ctx) return null
    return ctx.store.listJobs().find((entry) => entry.deliverable && entry.deliverable.id === id) || null
  }

  function applyDeliverable(id, { workspace: workspaceId } = {}) {
    let ctx
    let job
    if (multi && (workspaceId === undefined || workspaceId === null)) {
      const found = gateway.findDeliverable(id)
      ctx = found?.ctx || null
      job = found?.job || null
    } else {
      ctx = readContext(workspaceId)
      job = findJobForDeliverable(ctx, id)
    }
    if (!job) throw new RuntimeError('deliverable_missing', `Deliverable fehlt: ${id}`)
    // Entscheidung: nur fertige Lieferungen anwenden; halbe Laeufe bleiben im Werk.
    if (job.state !== 'complete' && job.state !== 'complete_with_warnings') {
      throw new RuntimeError('deliverable_not_ready', `Lieferung noch nicht fertig: ${job.state}`)
    }
    if (job.deliverable.applied) throw new RuntimeError('already_applied', `Deliverable bereits angewendet: ${id}`)
    if (!applyTargetStatus(ctx.targetDir).ready) throw new RuntimeError('apply_target_missing', 'Anwendungsziel fehlt')
    // Erst schreiben, dann persistieren: ein Kontextfehler laesst Ziel und
    // Store unberuehrt; eine erfolgreiche Anwendung bleibt ueber Neustarts da.
    const result = applyDeliverableToDirectory(job.deliverable, ctx.targetDir)
    const appliedAt = new Date(clock()).toISOString()
    ctx.store.markDeliverableApplied(job.id, { target: ctx.targetName, appliedAt, now: clock() })
    ctx.eventLog.append({
      type: 'delivery.applied', jobId: job.id,
      payload: { deliveryId: id, appliedAt, target: ctx.targetName },
    })
    return { applied: result.applied, removed: result.removed, target: ctx.targetName, appliedAt }
  }

  function applyStatus({ workspace: workspaceId } = {}) {
    const ctx = multi ? gateway.resolve(workspaceId) : readContext(workspaceId)
    return { ready: applyTargetStatus(ctx.targetDir).ready }
  }

  return { applyDeliverable, applyStatus }
}
