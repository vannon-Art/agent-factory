// Schleifen-Erkennung fuer Fortsetzungs-Ketten: Wer in zwei Generationen
// dieselbe Fehlerliste oder dieselbe Offen-Liste meldet, braucht keine dritte
// Runde. Reine Funktionen ohne Store- oder Netzabhaengigkeit.

function normalizeErrors(result) {
  const errors = Array.isArray(result?.errors) ? result.errors : []
  const lines = errors
    .map((entry) => [entry?.code, entry?.field, entry?.message]
      .map((value) => String(value ?? '').trim())
      .join('|'))
    .filter((line) => line.replaceAll('|', '').trim().length > 0)
    .sort()
  return lines.length > 0 ? lines.join('\n') : null
}

function normalizeOpenTasks(result) {
  const tasks = result?.contract?.board?.openTasks
  if (!Array.isArray(tasks)) return null
  const lines = tasks
    .map((entry) => String(entry ?? '').trim())
    .filter(Boolean)
    .sort()
  return lines.length > 0 ? lines.join('\n') : null
}

function normalizeError(result) {
  const message = String(result?.error ?? '').trim()
  if (!message) return null
  return `${String(result?.code ?? '').trim()}|${message}`
}

// Zwei Generationen, die beide am Schrittlimit scheitern, sind kein neuer
// Fehler, sondern eine Schleife, die zu viele Schritte braucht.
function normalizeStepLimit(result) {
  if (!result || result.code !== 'contract_invalid') return null
  const message = String(result.error ?? '').trim()
  return /^Kein Ergebnisvertrag nach \d+ Schritten/.test(message) ? message : null
}

export function failureSignature(job) {
  const result = job?.result
  if (!result || typeof result !== 'object') return null
  return normalizeErrors(result) ?? normalizeOpenTasks(result) ?? normalizeError(result)
}

// Kette rueckwaerts ueber replacesJobId; Zyklusschutz und Laengendeckel
// verhindern, dass eine kaputte Kette die Pruefung aufhaengt.
export function chainJobs(jobs = [], jobId, max = 12) {
  const list = Array.isArray(jobs) ? jobs : []
  const byId = new Map(list.filter((job) => job && job.id).map((job) => [job.id, job]))
  const limit = Number.isInteger(max) && max > 0 ? max : 12
  const rows = []
  const seen = new Set()
  let cursor = byId.get(jobId)
  while (cursor && !seen.has(cursor.id) && rows.length < limit) {
    seen.add(cursor.id)
    rows.push(cursor)
    cursor = cursor.replacesJobId ? byId.get(cursor.replacesJobId) : null
  }
  return rows
}

function collect(entries, signatureOf, job) {
  const signature = signatureOf(job)
  if (!signature) return
  if (!entries.has(signature)) entries.set(signature, [])
  entries.get(signature).push(job)
}

function repeatedEntry(entries, reason) {
  for (const [signature, jobs] of entries) {
    const ids = new Set(jobs.map((job) => job.id))
    const generations = new Set(jobs.map((job) => (Number.isInteger(job.generation) ? job.generation : 1)))
    if (ids.size >= 2 && generations.size >= 2) {
      return {
        repeated: true,
        reason,
        signature: signature.slice(0, 160),
        evidence: [...ids],
      }
    }
  }
  return null
}

export function detectRepeatedFailure(jobs = []) {
  const list = Array.isArray(jobs) ? jobs : []
  const byErrors = new Map()
  const byTasks = new Map()
  const byError = new Map()
  const byStepLimit = new Map()
  for (const job of list) {
    if (!job || !job.result || typeof job.result !== 'object') continue
    collect(byErrors, (entry) => normalizeErrors(entry.result), job)
    collect(byTasks, (entry) => normalizeOpenTasks(entry.result), job)
    collect(byError, (entry) => normalizeError(entry.result), job)
    collect(byStepLimit, (entry) => normalizeStepLimit(entry.result), job)
  }
  const found = repeatedEntry(byStepLimit, 'too_many_steps')
    ?? repeatedEntry(byErrors, 'errors_repeat')
    ?? repeatedEntry(byTasks, 'open_tasks_repeat')
    ?? repeatedEntry(byError, 'errors_repeat')
  return found ?? { repeated: false, reason: null, signature: null, evidence: [] }
}
