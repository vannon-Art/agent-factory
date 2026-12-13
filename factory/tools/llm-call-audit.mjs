// Read-only audit of every LLM-backed job. No network, no writes to the DB.
// Output: artifacts/llm-call-audit.json and .md.
import { mkdirSync, writeFileSync } from 'node:fs'
import { all } from '../lib/db.mjs'

const OUT_DIR = 'artifacts'
mkdirSync(OUT_DIR, { recursive: true })

const safeJson = (value) => {
  try { return value ? JSON.parse(value) : null } catch { return null }
}

const jobs = all('SELECT * FROM jobs ORDER BY created_at ASC')
const events = all("SELECT seq, at, type, data FROM events WHERE type IN ('routing.pick','routing.done','routing.fallback','routing.model','llm.fehler','llm.transport_fehler','context.prompt','session.digest','compression.applied','compression.skipped') ORDER BY seq ASC")
const byJob = new Map()
for (const event of events) {
  const data = safeJson(event.data) || {}
  const jobId = data.jobId || data.job_id
  if (!jobId) continue
  if (!byJob.has(jobId)) byJob.set(jobId, [])
  byJob.get(jobId).push({ ...event, data })
}

const usageOf = (row) => {
  const usage = safeJson(row.usage)
  const prompt = Number(usage?.prompt_tokens || 0)
  const completion = Number(usage?.completion_tokens || 0)
  return { prompt, completion, total: prompt + completion, raw: usage || null }
}

const providerCounts = {}
const modelCounts = {}
const rows = []
for (const job of jobs) {
  const jobEvents = byJob.get(job.id) || []
  const picks = jobEvents.filter((event) => event.type === 'routing.pick')
  const dones = jobEvents.filter((event) => event.type === 'routing.done')
  const fallbacks = jobEvents.filter((event) => event.type === 'routing.fallback')
  const failures = jobEvents.filter((event) => event.type === 'llm.fehler' || event.type === 'llm.transport_fehler')
  const promptEvents = jobEvents.filter((event) => event.type === 'context.prompt')
  const digestEvents = jobEvents.filter((event) => event.type === 'session.digest')
  const compressionEvents = jobEvents.filter((event) => event.type === 'compression.applied')
  const usage = usageOf(job)
  const provider = job.provider || picks.at(-1)?.data?.provider || null
  const model = job.model || picks.at(-1)?.data?.modell || null
  const hasLlm = Boolean(provider || model || picks.length || dones.length)
  const resultLength = String(job.result_preview || job.result || '').length
  const contract = safeJson(job.contract)
  const hasContract = Boolean(contract && typeof contract === 'object' && !Array.isArray(contract))
  const contextLimit = Number(job.context_window || 0)
  const contextBytes = Number(job.context_bytes || 0)
  const promptEvent = promptEvents.at(-1)?.data || null
  const digestEvent = digestEvents.at(-1)?.data || null
  const durationMs = job.started_at && job.finished_at
    ? Math.max(0, Date.parse(job.finished_at) - Date.parse(job.started_at))
    : null
  const problems = []
  const add = (code, label, evidence, kind = 'named_fix') => problems.push({ code, label, evidence, kind })
  if (hasLlm && !provider) add('missing_provider', 'LLM job has no provider', { state: job.state })
  if (hasLlm && !model) add('missing_model', 'LLM job has no model', { state: job.state })
  if (hasLlm && !usage.raw) add('missing_usage', 'No usage record for the call', { state: job.state }, 'needs_runtime_data')
  if (['complete', 'complete_with_errors'].includes(job.state) && !resultLength && !hasContract) {
    add('empty_output', 'Terminal job has neither result text nor contract', { state: job.state })
  }
  if (job.state === 'blocked' && !job.error && !hasContract) {
    add('blocked_without_reason', 'Blocked job has no error text and no contract', { exit: job.exit })
  }
  if (contextLimit > 0 && contextBytes > contextLimit) {
    add('context_over_window', 'Stored context bytes exceed the model window', { contextBytes, contextLimit })
  }
  if (digestEvent && Number(digestEvent.dropped) > 0) {
    add('session_digest_dropped', 'Session digest dropped notes', { dropped: digestEvent.dropped, droppedHigh: digestEvent.droppedHigh })
  }
  if (fallbacks.length >= 2) add('route_churn', 'Two or more route fallbacks', { fallbacks: fallbacks.length })
  if (failures.length >= 2) add('retry_loop', 'Two or more failed transport/LLM calls', { failures: failures.length }, 'needs_runtime_data')
  if (!job.prompt_version_id && !job.prompt_hash) {
    add('no_prompt_version', 'No prompt version or prompt hash is stored on the job', { role: job.role })
  }
  if (hasLlm && compressionEvents.length === 0 && job.state !== 'blocked') {
    add('compression_not_observed', 'No compression accounting for this LLM call', { sessionId: job.session_id || null }, 'needs_runtime_data')
  }
  if (hasLlm) {
    providerCounts[provider || 'unknown'] = (providerCounts[provider || 'unknown'] || 0) + 1
    modelCounts[model || 'unknown'] = (modelCounts[model || 'unknown'] || 0) + 1
  }
  rows.push({
    id: job.id,
    role: job.role,
    state: job.state,
    exit: job.exit,
    provider,
    model,
    hasLlm,
    sessionId: job.session_id || null,
    taskBytes: Buffer.byteLength(String(job.task || ''), 'utf8'),
    contextBytes,
    contextWindow: contextLimit,
    promptEvent: promptEvent ? { totalBytes: promptEvent.totalBytes, limit: promptEvent.limit, trimmed: promptEvent.trimmed } : null,
    digest: digestEvent ? { dropped: digestEvent.dropped, bytes: digestEvent.bytes, budget: digestEvent.budget } : null,
    usage: { prompt: usage.prompt, completion: usage.completion, total: usage.total },
    contractValid: Boolean(contract && !job.contract_error),
    contractError: job.contract_error || null,
    resultLength,
    error: job.error || null,
    durationMs,
    routing: {
      picks: picks.length,
      dones: dones.length,
      fallbacks: fallbacks.length,
      failures: failures.length,
      models: [...new Set(picks.map((event) => event.data.modell).filter(Boolean))],
    },
    compressions: compressionEvents.length,
    problems,
  })
}

const llmRows = rows.filter((row) => row.hasLlm)
const noLlmRows = rows.filter((row) => !row.hasLlm)
const problemCounts = {}
for (const row of rows) for (const problem of row.problems) problemCounts[problem.code] = (problemCounts[problem.code] || 0) + 1
const totalProvider = Object.values(providerCounts).reduce((sum, value) => sum + value, 0) || 1
const totalModel = Object.values(modelCounts).reduce((sum, value) => sum + value, 0) || 1
const providerShare = Object.fromEntries(Object.entries(providerCounts).map(([key, value]) => [key, Number((value / totalProvider).toFixed(4))]))
const modelShare = Object.fromEntries(Object.entries(modelCounts).map(([key, value]) => [key, Number((value / totalModel).toFixed(4))]))
const skew = Object.entries(providerShare).sort((a, b) => b[1] - a[1])
const topProblems = Object.entries(problemCounts).sort((a, b) => b[1] - a[1]).slice(0, 12)

const report = {
  generatedAt: new Date().toISOString(),
  database: 'live factory DB',
  totals: {
    jobs: rows.length,
    llmJobs: llmRows.length,
    noLlmJobs: noLlmRows.length,
    withUsage: llmRows.filter((row) => row.usage.total > 0).length,
    withContract: llmRows.filter((row) => row.contractValid).length,
    withError: rows.filter((row) => row.error).length,
    llmCalls: llmRows.reduce((sum, row) => sum + row.routing.picks, 0),
    completedCalls: llmRows.reduce((sum, row) => sum + row.routing.dones, 0),
    failedCalls: llmRows.reduce((sum, row) => sum + row.routing.failures, 0),
    fallbacks: llmRows.reduce((sum, row) => sum + row.routing.fallbacks, 0),
    byState: Object.fromEntries([...new Set(rows.map((row) => row.state))].map((state) => [state, rows.filter((row) => row.state === state).length])),
  },
  routing: {
    providerCounts,
    providerShare,
    modelCounts,
    modelShare,
    skew,
    warmStartRecommendation: 'A model with attempts=0 should inherit the provider/scope prior from models with at least two measured turns. Exploration remains small, but the first call no longer starts at vector 0.5. The live code now applies this in routing-policy.rankCandidates.',
  },
  problemCounts,
  namedFixes: topProblems.filter(([, count]) => count > 0).map(([code, count]) => ({ code, count })),
  rows: [...llmRows.sort((a, b) => b.problems.length - a.problems.length || String(b.id).localeCompare(String(a.id))).slice(0, 300)],
  noLlmSample: noLlmRows.slice(0, 50).map((row) => ({ id: row.id, role: row.role, state: row.state, error: row.error })),
}

writeFileSync(`${OUT_DIR}/llm-call-audit.json`, `${JSON.stringify(report, null, 2)}\n`)

const md = [
  '# LLM-Call-Audit',
  '',
  `Generated: ${report.generatedAt}`,
  '',
  '## Counts',
  '',
  `- Jobs total: **${report.totals.jobs}**`,
  `- Jobs with LLM evidence: **${report.totals.llmJobs}**`,
  `- Jobs without LLM evidence: **${report.totals.noLlmJobs}**`,
  `- Jobs with token usage: **${report.totals.withUsage}**`,
  `- Jobs with valid contract: **${report.totals.withContract}**`,
  `- Jobs with an error text: **${report.totals.withError}**`,
  `- Routing picks (actual calls): **${report.totals.llmCalls}**`,
  `- Routing done (successful calls): **${report.totals.completedCalls}**`,
  `- Failed calls: **${report.totals.failedCalls}**`,
  `- Route fallbacks: **${report.totals.fallbacks}**`,
  '',
  '## Top named problems',
  '',
  ...(topProblems.length ? topProblems.map(([code, count]) => `- \`${code}\`: **${count}**`) : ['- none']),
  '',
  '## Routing distribution',
  '',
  '| Provider | Jobs | Share |',
  '|---|---:|---:|',
  ...skew.map(([provider, share]) => `| ${provider} | ${providerCounts[provider]} | ${(share * 100).toFixed(1)}% |`),
  '',
  '### Warm start',
  '',
  report.routing.warmStartRecommendation,
  '',
  '## What must be named, not guessed',
  '',
  '- `no_prompt_version`: the job schema has no prompt version or hash. This is a real gap, not a missing model answer.',
  '- `compression_not_observed`: old jobs predate the compression table. Do not call them compressed.',
  '- `blocked_without_reason`: a blocked row without error text is an observability defect; the model cannot fix it.',
  '- `missing_usage`: a provider response without usage is a data gap, not proof of zero tokens.',
  '',
  '## Files',
  '',
  '- `artifacts/llm-call-audit.json`',
  '- `artifacts/llm-call-audit.md`',
  '',
].join('\n')
writeFileSync(`${OUT_DIR}/llm-call-audit.md`, md)

console.log(JSON.stringify({
  jobs: report.totals.jobs,
  llmJobs: report.totals.llmJobs,
  noLlmJobs: report.totals.noLlmJobs,
  topProblems,
  providers: providerCounts,
  json: `${OUT_DIR}/llm-call-audit.json`,
  md: `${OUT_DIR}/llm-call-audit.md`,
}, null, 2))
