// Lage in einem Satz: Was passiert gerade live, ist etwas kaputt, was muss der
// Bauer jetzt tun? Jede Aussage stammt aus echten Jobs, Missionen, Threads und
// dem Verbindungszustand; nichts wird geraten, Fehlermeldungen kommen ohne
// Code-Zitat (humanStatusText).
import { roleName } from '../cast.mjs'
import { storyStageLabel } from './game-story.mjs'
import { humanStatusText } from './status-text.mjs'

const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const list = (value) => (Array.isArray(value) ? value.filter(isRecord) : [])
const clip = (value, max = 64) => (value.length > max ? `${value.slice(0, max - 1)}…` : value)

function reasonOf(job) {
  const result = isRecord(job?.result) ? job.result : {}
  const contract = isRecord(result.contract) ? result.contract : {}
  const raw = [
    clean(result.code), clean(result.error), clean(contract.blockedReason),
    clean(contract.missingInput), clean(contract.reason),
  ].filter(Boolean).join(' · ')
  if (raw) return humanStatusText(raw)
  const errors = Array.isArray(result.errors) ? result.errors : []
  const joined = errors.map((entry) => (typeof entry === 'string' ? entry : clean(entry?.message))).filter(Boolean).join(' · ')
  return humanStatusText(joined, 'ohne naeheren Grund')
}

// Alte Fehlschlaege sind Geschichte, keine Gegenwart: ein Lauf, den eine
// neuere Wiederholung abloest (replacesJobId) oder fuer dessen Rolle/Mission
// danach ein Lauf bestanden hat, zaehlt nicht mehr als aktuelle Stoerung.
export function currentBlockers(jobs = []) {
  const jobList = list(jobs)
  const replaced = new Set(jobList.map((job) => clean(job.replacesJobId)).filter(Boolean))
  const succeededAfter = (job) => {
    const at = Number.isFinite(job.updatedAt) ? job.updatedAt : 0
    return jobList.some((other) => other !== job
      && clean(other.role) === clean(job.role) && clean(other.missionId) === clean(job.missionId)
      && (clean(other.state) === 'complete' || clean(other.state) === 'complete_with_warnings')
      && Number(other.updatedAt) > at)
  }
  return jobList.filter((job) => {
    const state = clean(job.state)
    if (state !== 'failed' && state !== 'blocked' && state !== 'partial') return false
    return !replaced.has(clean(job.id)) && !succeededAfter(job)
  })
}

// Ein konkreter naechster Schritt je Befund; der Bauer soll nicht raten muessen.
export function buildTodos({ jobs = [], missions = [], threads = [], connected = null, applyReady = null } = {}) {
  const jobList = list(jobs)
  const todos = []
  const active = currentBlockers(jobList)
  const latest = (predicate) => active.slice().reverse().find(predicate) || null
  if (connected === false) {
    todos.push({ id: 'connection', text: 'Der Strom ist getrennt: Verbindung pruefen und den Snapshot neu laden.', tab: 'chat' })
  }
  const blocked = latest((job) => clean(job.state) === 'blocked' || clean(job.state) === 'partial')
  if (blocked) {
    todos.push({
      id: 'blocked', role: clean(blocked.role) || null,
      text: `${roleName(blocked.role)} steckt fest: ${reasonOf(blocked)}. Akte oeffnen und den Blocker loesen.`,
    })
  }
  const failed = latest((job) => clean(job.state) === 'failed')
  if (failed) {
    const result = isRecord(failed.result) ? failed.result : {}
    const keyProblem = clean(result.code) === 'no_key'
    todos.push({
      id: 'failed', role: clean(failed.role) || null,
      text: keyProblem
        ? `${roleName(failed.role)} kam nicht durch: kein gueltiger Schluessel. .env im Projektordner fuellen und neu starten.`
        : `${roleName(failed.role)} ist gescheitert: ${reasonOf(failed)}. Mit klarerem Auftrag neu starten.`,
      tab: keyProblem ? 'workspaces' : undefined,
    })
  }
  if (applyReady === false) {
    todos.push({ id: 'apply', text: 'Anwendungsziel fehlt: im Tab Projekte ein Ziel bereitlegen, sonst bleibt jede Beute liegen.', tab: 'workspaces' })
  }
  const openThreads = list(threads).filter((thread) => !(Number.isInteger(thread.archivedAt) && thread.archivedAt > 0))
  if (jobList.length === 0 && list(missions).length === 0 && openThreads.length === 0) {
    todos.push({ id: 'start', text: 'Noch kein Auftrag: starte eine Quest oder eine Mission.', tab: 'quests' })
  }
  return todos
}

export function buildLage({
  jobs = [], missions = [], threads = [], workspaceId = 'default', workspaceLabel = '',
  connected = null, applyReady = null, lastEventAt = null,
} = {}) {
  const jobList = list(jobs)
  const missionList = list(missions)
  const counts = { running: 0, queued: 0, blocked: 0, failed: 0, missionsActive: 0 }
  for (const job of jobList) {
    const state = clean(job.state)
    if (state === 'running') counts.running += 1
    else if (state === 'queued') counts.queued += 1
  }
  for (const job of currentBlockers(jobList)) {
    const state = clean(job.state)
    if (state === 'failed') counts.failed += 1
    else counts.blocked += 1
  }
  for (const mission of missionList) {
    if (clean(mission.state) === 'active') counts.missionsActive += 1
  }
  const running = jobList.filter((job) => clean(job.state) === 'running')
  const todos = buildTodos({ jobs: jobList, missions: missionList, threads, connected, applyReady })
  const project = clean(workspaceLabel) || clean(workspaceId) || 'default'
  let headline
  let detail = ''
  if (running.length > 0) {
    const job = running[running.length - 1]
    const goal = clip(clean(job.goal))
    const mission = missionList.find((entry) => clean(entry.id) === clean(job.missionId)) || null
    headline = `${roleName(job.role)} arbeitet${goal ? ` an «${goal}»` : ''}`
    if (mission) detail = storyStageLabel(mission.stage, mission.stageIndex)
    else if (clean(job.stage)) detail = storyStageLabel(clean(job.stage))
  } else if (counts.queued > 0) {
    headline = counts.queued === 1 ? 'Ein Auftrag wartet in der Warteschlange.' : `${counts.queued} Auftraege warten in der Warteschlange.`
  } else if (counts.blocked + counts.failed > 0) {
    headline = 'Gerade laeuft nichts, aber etwas braucht dich.'
  } else {
    headline = 'Gerade laeuft nichts. Starte eine Quest oder Mission.'
  }
  // Der Start-Hinweis ist kein Problem: er faerbt die Lage nicht als Warnung.
  const issues = todos.filter((todo) => todo.id !== 'start')
  let tone = 'quiet'
  if (counts.failed > 0 || connected === false) tone = 'broken'
  else if (counts.blocked > 0 || issues.length > 0) tone = 'attention'
  else if (counts.running + counts.queued > 0) tone = 'work'
  return {
    tone, headline, detail, counts, todos,
    project,
    lastEventAt: Number.isInteger(lastEventAt) ? lastEventAt : null,
    note: tone === 'work' ? 'Du musst nichts tun, die Chronik zeigt den Fortschritt.' : '',
  }
}
