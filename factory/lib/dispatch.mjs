// Gemeinsamer Delegationspfad fuer Managerrollen. Die HTTP-/Swarm-Schicht
// erzeugt Nutzerjobs direkt; dieser Dienst ist die einzige Stelle, an der ein
// Manager Kindjobs per Tool anlegt. Ein Batch wird vor dem ersten Insert
// vollstaendig validiert und danach atomar ueber enqueueBatch geschrieben.
import { createHash } from 'node:crypto'
import { get } from './db.mjs'
import { assertSessionActive } from './session-repo.mjs'
import { HIERARCHY, MANAGER_ROLES, isFailedJob, isOpenJob } from './domain/hierarchy.mjs'
import { blockingFindings } from './domain/contract.mjs'
import { STAGE_ROLES, STAGE_MANAGER_ROLES } from './mission/stage-roles.mjs'

// Eine Quelle fuer HIERARCHY/MANAGER_ROLES: dispatch.mjs, der Orchestrator und
// die internen Hooks importieren dieselbe reine Tabelle.
export { HIERARCHY, MANAGER_ROLES } from './domain/hierarchy.mjs'

const MAX_CHILDREN = 12
const MAX_TASK = 8000
const MAX_CONTEXT = 20000
const MAX_ACCEPTANCE = 4000

// Ein gekuerzter Auftrag ist kein vollstaendiger Auftrag: das Kind muss sehen,
// dass Information fehlt. Vorher wurde bei 8000/20000 still abgeschnitten, und
// niemand konnte wissen, ob der Auftrag zu Ende gedacht war.
function cut(value, max, label) {
  const text = String(value ?? '')
  if (text.length <= max) return text
  const removed = text.length - max
  return `${text.slice(0, max)}\n\n[gekuerzt: ${removed} Zeichen entfernt (${label})]`
}

function entriesFrom(args = {}) {
  const raw = Array.isArray(args.jobs)
    ? args.jobs
    : [{ role: args.role, task: args.task, acceptance: args.acceptance, context: args.context, replaces_job_id: args.replaces_job_id }]
  if (!raw.length) throw new Error('dispatch_jobs braucht mindestens einen Job')
  if (raw.length > MAX_CHILDREN) throw new Error(`dispatch: maximal ${MAX_CHILDREN} Kinder pro Job`)
  return raw.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`dispatch_jobs: Eintrag ${index + 1} ist kein Objekt`)
    }
    const role = String(entry.role || '').trim()
    const task = String(entry.task || '').trim()
    if (!task) throw new Error(`dispatch_jobs: task fehlt bei Eintrag ${index + 1}`)
    return {
      role,
      task: cut(task, MAX_TASK, 'task'),
      // Die Abnahme ist der Teil des Auftrags, an dem das Kind gemessen wird.
      // Ohne sie prueft jede spaetere Ebene gegen nichts — das war der Befund:
      // 0 von 448 Kindjobs hatten eine Abnahme.
      acceptance: cut(String(entry.acceptance ?? '').trim(), MAX_ACCEPTANCE, 'acceptance'),
      context: cut(String(entry.context ?? args.context ?? ''), MAX_CONTEXT, 'context'),
      replacesJobId: String(entry.replaces_job_id ?? '').trim() || null,
    }
  })
}

// Die Stufe einer Mission schneidet die Rollen. Ohne diese Pruefung zog der
// Planungsmanager Implementierungsschritte und Pruefer nach; beide blockierten
// ueber einen Workspace, der erst in Stufe 3 existiert (lauf4). Manager bleiben
// als Zwischenebene erlaubt, Arbeitsrollen nur aus ihrer Stufe.
// Manager bleiben als Zwischenebene erlaubt; sie fuehren keine Arbeit aus,
// sondern verteilen sie. Arbeitsrollen gelten nur in ihrer Stufe — ein Editor
// in der Planung schreibt gegen einen Workspace, den es noch nicht gibt.
export function stageRoleProblem(stage, role) {
  const id = String(stage || '')
  const allowed = STAGE_ROLES[id]
  if (!Array.isArray(allowed) || !allowed.length) return null
  const wanted = String(role || '').toLowerCase()
  // Arbeitsrollen zuerst: evil-twin ist zugleich Pruefrolle und Manager.
  // Die Manager-Liste darf eine ausdruecklich erlaubte Arbeitsrolle nicht
  // aussperren, sonst findet plan-review ihren eigenen Falsifikator nicht.
  if (allowed.includes(wanted)) return null
  if (MANAGER_ROLES.has(wanted)) {
    const managers = STAGE_MANAGER_ROLES[id]
    if (!managers || managers.includes(wanted)) return null
    return `Rolle ${wanted} arbeitet nicht in Stufe ${id}; erlaubt: ${allowed.join(', ')} (Manager: ${managers.join(', ')})`
  }
  return `Rolle ${wanted} arbeitet nicht in Stufe ${id}; erlaubt: ${allowed.join(', ')} (Manager als Zwischenebene)`
}

// In Planung und Plan-Review ist der Baum flach: der Orchestrator vergibt genau
// einen Auftrag an den department-manager; der department-manager bekommt in
// plan hoechstens ein Kind (Thinker) und in plan-review hoechstens drei
// Pruefauftraege. Weitere Delegation flutet die read-only-Stufen mit parallelen
// Baeumen und treibt sie in den Watchdog. Reparaturen mit replaces_job_id
// bleiben erlaubt. Die Grenze zaehlt den bestehenden Baum und den Batch.
function planChildLimitProblem(managerRole, context, entries, stage) {
  const id = String(stage || '')
  if (id !== 'plan' && id !== 'plan-review') return null
  const fresh = entries.filter((entry) => !entry.replacesJobId)
  if (!fresh.length) return null
  if (managerRole === 'orchestrator') {
    const managers = fresh.filter((entry) => entry.role === 'department-manager')
    if (!managers.length) return null
    if (managers.length > 1) {
      return `Stufe ${id}: genau ein Auftrag an department-manager ist erlaubt; ${managers.length} Eintraege im Batch abgelehnt.`
    }
    const existing = get("SELECT id, task FROM jobs WHERE parent_id = ? AND role = 'department-manager' LIMIT 1", context.jobId)
    if (!existing) return null
    // Derselbe Auftrag ist derselbe Handoff und wird spaeter dedupliziert, kein neuer Plan-Auftrag.
    if (fresh.length === 1 && String(fresh[0]?.task || '').trim() === String(existing.task || '').trim()) return null
    return id === 'plan'
      ? 'Stufe plan: der Plan-Auftrag ist bereits an department-manager vergeben; liefere den Plan-Contract mit plan.steps statt weiterer Delegation.'
      : 'Stufe plan-review: der Falsifikationsauftrag ist bereits an department-manager vergeben; warte auf das Ergebnis statt weiterer Delegation.'
  }
  if (managerRole !== 'department-manager') return null
  const max = id === 'plan' ? 1 : 3
  const existing = Number(get('SELECT COUNT(*) AS n FROM jobs WHERE parent_id = ?', context.jobId)?.n || 0)
  if (fresh.length > max || existing + fresh.length > max) {
    return `Stufe ${id}: hoechstens ${max} Kind-Auftraege je department-manager; bestehend ${existing}, neu ${fresh.length} abgelehnt.`
  }
  return null
}

function validateEntries(managerRole, entries, missionStage = '') {
  entries.forEach((entry, index) => {
    if (!entry.role) throw new Error('dispatch_jobs: role fehlt')
    if (!HIERARCHY[managerRole].includes(entry.role)) {
      throw new Error(`Rolle ${managerRole} darf nicht an ${entry.role} delegieren`)
    }
    const stageProblem = stageRoleProblem(missionStage, entry.role)
    if (stageProblem) throw new Error(stageProblem)
    // Ein Kind ohne Abnahme ist kein Auftrag, sondern eine Hoffnung. Der Fehler
    // kommt vor dem ersten Insert, damit kein halber Batch entsteht.
    // Ausnahme ist die Reparatur: sie haengt ueber `replaces_job_id` an einem
    // bestehenden Auftrag und erbt dessen Abnahme (siehe inheritAcceptance).
    if (!entry.acceptance && !entry.replacesJobId) {
      throw new Error(`dispatch_jobs: acceptance fehlt bei Eintrag ${index + 1} — jedes Kind braucht ein pruefbares Abnahmekriterium (woran ist der Auftrag erfuellt?)`)
    }
  })
}

function validateReplacements(context, entries) {
  for (const entry of entries) {
    if (!entry.replacesJobId) continue
    const old = get('SELECT id, role, parent_id, state, exit, contract FROM jobs WHERE id = ?', entry.replacesJobId)
    if (!old || old.parent_id !== context.jobId) {
      throw new Error(`dispatch: replaces_job_id ${entry.replacesJobId} ist kein direktes Kind dieses Jobs`)
    }
    if (old.role !== entry.role) {
      throw new Error(`dispatch: replaces_job_id ${old.id} hat Rolle ${old.role}, der Reparaturjob ${entry.role}`)
    }
    let oldContract = null
    try { oldContract = JSON.parse(old.contract || 'null') } catch { oldContract = null }
    // Ein blockierender Review ist `complete`, nicht `failed`. Er ist trotzdem
    // ein Reparaturgrund; sonst haette genau dieser Fall einen zweiten
    // Kind-Pfad an dispatch vorbei gebraucht.
    // Ein offenes Kind (Exit 96) ist nicht gescheitert, aber reparierbar: es
    // wartet auf Arbeit. Ohne `isOpenJob` waere genau dieser Fall gesperrt.
    if (!isFailedJob(old) && !isOpenJob(old) && !blockingFindings(oldContract).length) {
      throw new Error(`dispatch: replaces_job_id ${old.id} ist weder fehlgeschlagen noch blockiert (${old.state}/${old.exit ?? '-'})`)
    }
  }
}

function checkParent(context) {
  if (!context.jobId) throw new Error('dispatch braucht einen Parent-Job')
  if (!context.sessionId) throw new Error('dispatch braucht eine Session')
  const parent = get('SELECT id, role, session_id, state, cancel_requested, mission_id, revision FROM jobs WHERE id = ?', context.jobId)
  if (!parent) throw new Error(`dispatch: Parent-Job ${context.jobId} unbekannt`)
  if (String(parent.role || '').toLowerCase() !== String(context.role || '').toLowerCase()) {
    throw new Error('dispatch: Parent-Rolle passt nicht zur aufrufenden Rolle')
  }
  if (String(parent.session_id || '') !== String(context.sessionId)) {
    throw new Error('dispatch: Parent-Job gehoert nicht zu dieser Session')
  }
  // Ein wartender Manager darf genau eine Sache: die Reparatur eines
  // blockierten Kindes. `allowWaiting` setzt nur der interne Reparaturpfad,
  // nie ein Modell-Tool.
  const active = ['queued', 'running'].includes(parent.state) ||
    (context.allowWaiting === true && parent.state === 'waiting')
  if (!active) {
    throw new Error(`dispatch: Parent-Job ist nicht aktiv (${parent.state})`)
  }
  // Ein abgebrochener Manager darf in seinem letzten Schritt keine neuen
  // Kinder mehr erzeugen. Sonst ueberlebt alte Arbeit den Scope-Wechsel und
  // laeuft unter der verworfenen Revision weiter.
  if (Number(parent.cancel_requested) === 1) {
    throw new Error('dispatch: Parent-Job ist abgebrochen; keine neuen Kinder')
  }
  assertSessionActive(context.sessionId, {
    missingCode: 'bad_request',
    missingMessage: 'dispatch: Session unbekannt',
    inactiveCode: 'bad_request',
    closedMessage: 'dispatch: Session ist geschlossen',
    archivedMessage: 'dispatch: Session ist geschlossen',
  })
  return parent
}

function resultFor(existing, sessionId) {
  return {
    id: existing.id,
    role: existing.role,
    state: existing.state,
    sessionId,
    parentId: existing.parent_id,
  }
}

// Der Dedupe-Schluessel ist die Identitaet eines Handoffs: derselbe Parent,
// dieselbe Rolle, dieselbe Aufgabe (der Schritt), dieselbe Abnahme und
// dieselbe Reparatur-ID. Step/Deps haben im Dispatch-Eingang heute kein
// eigenes Feld; sie zu erfinden waere eine zweite Wahrheit. `task` ist die
// vorhandene Schritt-Identitaet.
function dedupeKeyFor(parentId, entry) {
  // `context` und `acceptance` gehoeren in die Identitaet: zwei Kinder mit
  // demselben Task-Text, aber unterschiedlichem Auftragskontext oder anderer
  // Abnahme sind nicht derselbe Handoff. Ohne sie verschluckt ein Replay echte
  // Arbeit oder liefert ein Kind gegen das falsche Kriterium.
  const digest = createHash('sha1')
    .update(`${entry.task}\u0000${entry.acceptance || ''}\u0000${entry.context || ''}\u0000${entry.replacesJobId || ''}`)
    .digest('hex')
    .slice(0, 20)
  return `dispatch:${parentId}:${entry.role}:${digest}`
}

function planEntries(context, entries, parent = {}) {
  const resolved = []
  const pending = []
  const byKey = new Map()
  for (const entry of entries) {
    // Dieselbe Identitaet wie der persistente Schluessel — inklusive Kontext.
    // Vorher fehlte der Kontext nur hier: zwei Eintraege desselben Batches mit
    // gleichem Task-Text, aber verschiedenem Auftragskontext (zwei Dateien)
    // fielen zusammen, waehrend ein Replay sie korrekt getrennt haette.
    const key = dedupeKeyFor(context.jobId, entry)
    if (byKey.has(key)) {
      const duplicate = byKey.get(key)
      resolved.push({ slot: duplicate.slot, deduped: true })
      continue
    }
    const dedupeKey = dedupeKeyFor(context.jobId, entry)
    const existing = get('SELECT id, role, state, parent_id FROM jobs_active WHERE dedupe_key = ? LIMIT 1', dedupeKey)
      // Altbestand ohne Schluessel: gleiche Aufgabe unter demselben Parent.
      // Nur fuer Zeilen ohne `dedupe_key` — sonst wuerde dieser Fallback den
      // Kontext ignorieren und echte parallele Kinder verschlucken.
      || get(
        `SELECT id, role, state, parent_id FROM jobs_active
          WHERE parent_id = ? AND role = ? AND task = ? AND COALESCE(replaces_job_id, '') = ?
            AND dedupe_key IS NULL
          LIMIT 1`,
        context.jobId,
        entry.role,
        entry.task,
        entry.replacesJobId || '',
      )
    if (existing) {
      const planned = { slot: resultFor(existing, context.sessionId), deduped: true }
      byKey.set(key, planned)
      resolved.push(planned)
      continue
    }
    const slot = { id: null, role: entry.role, state: 'queued', sessionId: context.sessionId, parentId: context.jobId }
    const planned = { slot, deduped: false }
    byKey.set(key, planned)
    resolved.push(planned)
    pending.push({
      input: {
        ...entry,
        sessionId: context.sessionId,
        parentId: context.jobId,
        // Das Kind erbt die Missionsbindung des Parents. Sonst kennt es die
        // Revision nicht, unter der es arbeitet, und die Null-Kind-Regel im
        // Gate kann Missionsbaeume nicht von Test-Fixtures unterscheiden.
        missionId: parent.mission_id || null,
        revision: parent.mission_id ? Number(parent.revision) || 1 : null,
        dedupeKey,
      },
      slot,
    })
  }
  return { resolved, pending }
}

// Eine Reparatur ist derselbe Auftrag mit engerem Scope. Ohne eigenes
// Kriterium gilt die Abnahme des Jobs, den sie ersetzt — nicht "keine".
// Ein neues Kriterium setzt der Aufrufer selbst; das gewinnt.
function inheritAcceptance(entries) {
  for (const entry of entries) {
    if (entry.acceptance || !entry.replacesJobId) continue
    const old = get('SELECT acceptance FROM jobs WHERE id = ?', entry.replacesJobId)
    if (old?.acceptance) entry.acceptance = String(old.acceptance)
  }
}

export async function dispatchJobs(context = {}, args = {}) {
  const managerRole = String(context.role || '').toLowerCase()
  if (!MANAGER_ROLES.has(managerRole)) {
    throw new Error('dispatch ist nur fuer Managerrollen erlaubt')
  }
  const entries = entriesFrom(args)
  inheritAcceptance(entries)
  const stage = get('SELECT m.stage FROM jobs j JOIN missions m ON m.id = j.mission_id WHERE j.id = ?', context.jobId)?.stage || ''
  if (stage === 'plan-review' && !['department-manager', 'orchestrator'].includes(managerRole)) {
    throw new Error(`Stufe plan-review: ${managerRole} ist Pruefrolle und delegiert nicht weiter; liefere das Pruefergebnis als Contract.`)
  }
  const limitProblem = planChildLimitProblem(managerRole, context, entries, stage)
  if (limitProblem) throw new Error(limitProblem)
  validateEntries(managerRole, entries, stage)

  const { enqueueBatch } = await import('./orchestrator.mjs')
  let planned = null
  const created = await enqueueBatch([], {
    workspace: context.workspaceName || '',
    sessionId: context.sessionId || null,
    // Nur dieser Pfad darf Kind-Jobs anlegen. Der Guard in enqueueBatch
    // weist jeden direkten `parentId`-Insert ab, auch aus einem Tool.
    allowChildren: true,
    guard: () => {
      // Parent, Dedupe, Max-12 und Inserts laufen in derselben Transaktion.
      const parent = checkParent(context)
      validateReplacements(context, entries)
      planned = planEntries(context, entries, parent)
      const childCount = Number(get('SELECT COUNT(*) AS n FROM jobs_active WHERE parent_id = ?', context.jobId)?.n || 0)
      if (childCount + planned.pending.length > MAX_CHILDREN) {
        throw new Error(`dispatch: maximal ${MAX_CHILDREN} Kinder pro Job`)
      }
      return planned.pending.map(({ input }) => input)
    },
  })
  for (const [index, job] of created.entries()) {
    const slot = planned.pending[index].slot
    slot.id = job.id
    slot.role = job.role
    slot.state = job.state
    slot.sessionId = job.sessionId
    slot.parentId = job.parentId
  }

  const jobs = planned.resolved.map(({ slot, deduped }) => ({ ...slot, deduped }))
  if (!Array.isArray(args.jobs)) return jobs[0]
  return { jobs, count: jobs.length, created: planned.pending.length }
}
