// Skill-Outjob: ein eigener, kurzer Turn ohne Rollen-Contract und ohne
// Werkzeuge. Er lief frueher als Ast in `runJob`; die Reihenfolge der Traces
// und die Route-Freigabe sind unveraendert.
import { config, nowIso, autonomyPolicy, ROOT } from '../../store.mjs'
import { get, run } from '../../db.mjs'
import { trace } from '../../trace.mjs'
import { chat } from '../../llm.mjs'
import { modelConfig } from '../../router.mjs'
import { applyOutjobSkillResult, buildSkillOutjobMessages, collectAgentSkillOutjobContext, parseSkillOutjobResponse } from '../../skills.mjs'
import { persistSkillSteps } from '../../skills/steps.mjs'
import { transition } from '../../domain/transitions.mjs'
import { fitPromptText, clearWait } from '../prompt.mjs'
import { releaseTurnRoute } from './route.mjs'

export async function runSkillOutjobTurn(turn) {
  const { job, agent, model, providerId } = turn
  const outjobMessages = buildOutjobMessages(turn)
  await trace('skill.outjob.start', {
    outjobId: job.id, sourceJobId: job.sourceJobId || null, agentId: agent.id,
    role: job.role, provider: providerId, model: model.id,
  })
  const response = await callOutjobModel(turn, outjobMessages)
  return completeOutjob(turn, response, outjobMessages)
}

function buildOutjobMessages(turn) {
  const { job, hardLimit } = turn
  const outjobContext = job.sourceJobId ? collectAgentSkillOutjobContext(job.sourceJobId) : null
  const outjobMessages = outjobContext
    ? buildSkillOutjobMessages(outjobContext)
    : [
        { role: 'system', content: 'Du bist die Skill-Schmiede. Erstelle oder verbessere genau eine wiederverwendbare Agenten-Faehigkeit mit Triggern, knapper Direktive und animationSpec. Antworte ausschliesslich als JSON in einem json-Codeblock.' },
        { role: 'user', content: [job.task, job.context].filter(Boolean).join('\n\n') },
      ]
  const systemBytes = Buffer.byteLength(outjobMessages[0].content, 'utf8')
  const userFitted = fitPromptText(outjobMessages[1].content, Math.max(512, hardLimit - systemBytes))
  outjobMessages[1].content = userFitted.text
  return outjobMessages
}

async function callOutjobModel(turn, outjobMessages) {
  const { job, agent, model, providerId } = turn
  try {
    const response = await chat({
      config: config,
      messages: outjobMessages, model: job.model, providerId, allowGlobalBase: turn.allowGlobalBase,
      routes: turn.activeRoutes, fallbackReason: 'no_key', maxSteps: 1,
      limitRpm: Number(config.rpmLimit || 0), role: job.role, jobId: job.id, agentId: agent.id,
      sessionId: job.sessionId || null, workspaceRoot: job.workspaceRoot || ROOT,
      workspaceName: job.workspace || null, workspaceReadOnly: true,
      factoryWorktree: job.factoryWorktree || null,
    })
    releaseTurnRoute(turn)
    return response
  } catch (error) {
    releaseTurnRoute(turn)
    await trace('skill.outjob.error', {
      outjobId: job.id, sourceJobId: job.sourceJobId || null,
      agentId: agent.id, role: job.role, fehler: error.message,
    })
    throw error
  }
}

async function completeOutjob(turn, response, outjobMessages) {
  const { job, agent, model, providerId } = turn
  const finishedAt = nowIso()
  const usage = response?.usage || null
  const tokens = (usage?.prompt_tokens || 0) + (usage?.completion_tokens || 0)
  const sourceRow = job.sourceJobId ? get('SELECT * FROM jobs WHERE id = ?', job.sourceJobId) : null
  const outjobResult = sourceRow ? applyOutjobSkillResult({
    outjob: { ...job, finishedAt }, sourceJob: sourceRow, agentId: agent.id,
    rawContent: response?.content || '', allowFusion: autonomyPolicy.fusion,
  }) : null
  // Schritt-Spezifikation aus dem Modell persistieren (validiert):
  // Ein Skill mit Schritten wird bei der naechsten Aktivierung als
  // abhaengige Folge-Jobs ausgefuehrt statt nur als Direktive.
  try {
    const skillId = outjobResult?.skill?.id
    const parsedSteps = parseSkillOutjobResponse(response?.content || '')?.skill?.steps
    if (skillId && Array.isArray(parsedSteps)) persistSkillSteps(skillId, agent.id, parsedSteps)
  // Schritt-Persistenz darf den Outjob-Abschluss nie kippen.
  } catch {}
  const contract = { role: job.role, status: 'complete', summary: outjobResult?.summary || 'Skill-Outjob abgeschlossen', evidence: [] }
  transition(job.id, 'finish', {
    state: 'complete', status: 'complete', exit: 0, finished_at: finishedAt,
    contract: JSON.stringify(contract), contract_error: null,
    result: response?.content || '', result_preview: (response?.content || '').slice(0, 4000),
    model: response?.model || model.id, provider: response?.provider || providerId,
    usage: usage ? JSON.stringify(usage) : null, key_id: response?.key || null,
    context_bytes: Buffer.byteLength(outjobMessages[1].content, 'utf8'),
    context_window: modelConfig(response?.model || job.model, response?.provider || providerId).contextWindow,
  })
  clearWait(job.id)
  run('UPDATE agents SET tokens = tokens + ? WHERE id = ?', tokens, agent.id)
  await completeOutjobTraces(job, outjobResult)
  return {
    ...job, provider: response?.provider || providerId, state: 'complete',
    status: 'complete', exit: 0, contract, contractError: null, usage,
    key: response?.key || null, finishedAt,
  }
}

// Die Traces des Outjobs laufen nach dem terminalen Write; sie duerfen den
// Job nicht kippen und werden deshalb als eigener Schritt gefuehrt.
async function completeOutjobTraces(job, outjobResult) {
  await trace('job.end', {
    jobId: job.id, role: job.role, status: 'complete', exit: 0, contractOk: true,
    jobKind: 'skill_outjob', sourceJobId: job.sourceJobId || null,
  })
  if (!outjobResult) return
  await trace('skill.outjob.done', {
    outjobId: job.id, sourceJobId: job.sourceJobId || null,
    agentId: outjobResult.agentId, role: outjobResult.role, action: outjobResult.action,
    craftedBy: outjobResult.craftedBy, skillKey: outjobResult.skillKey,
    skillName: outjobResult.skillName, animationSpec: outjobResult.animationSpec,
    summary: outjobResult.summary,
  })
  const eventType = outjobResult.action === 'fused' ? 'skill.fused'
    : outjobResult.action === 'learned' ? 'skill.learned'
      : outjobResult.action === 'upgraded' ? 'skill.upgraded' : 'skill.xp'
  await trace(eventType, {
    agentId: outjobResult.agentId, role: outjobResult.role,
    jobId: job.sourceJobId || job.id, outjobId: job.id, domain: outjobResult.domain,
    skillKey: outjobResult.skillKey, skillName: outjobResult.skillName,
    prevLevel: outjobResult.prevLevel, newLevel: outjobResult.newLevel, xpGain: outjobResult.xpGain,
    craftedBy: outjobResult.craftedBy, animationSpec: outjobResult.animationSpec,
    fusedNames: outjobResult.fusedNames || undefined,
    source: outjobResult.action === 'fused' ? 'outjob' : undefined,
    summary: outjobResult.summary,
  })
}
