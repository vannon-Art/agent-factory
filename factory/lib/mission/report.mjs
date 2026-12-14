// Missionsberichte und -leser: Zwischenberichte, Kontextsuche, Stalls und die
// abgeleitete Sicht (missionFromRows). Kein Lock, kein Einordnen.
import { all, get, run, tx } from '../db.mjs'
import { config, nowIso, newId } from '../store.mjs'
import { trace } from '../trace.mjs'
import { MISSION_STAGES, stageRows } from './stages.mjs'

// Der Vorgabewert `stageRows(row.id)` wurde ausgewertet, BEVOR der Null-Check
// lief. Ein unbekannter Datensatz war damit kein 404, sondern
// "Cannot read properties of null (reading 'id')" als 500. Die Stufen werden
// jetzt erst nach dem Null-Check geladen.
export function missionFromRows(row, stages = null) {
  if (!row) return null
  const stageList = stages || stageRows(row.id)
  const reports = all(
    'SELECT * FROM mission_reports WHERE mission_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 20',
    row.id,
  )
  return {
    id: row.id,
    sessionId: row.session_id,
    goal: row.goal,
    // Scope und Abnahme sind jetzt versionierte Felder der Mission, nicht nur
    // ein Satz im Contract eines Jobs.
    scope: row.scope || '',
    acceptance: row.acceptance || '',
    workShape: row.work_shape || 'standard',
    // Der Rechte-Preflight ist Teil der Akte: er entscheidet, was der Lauf
    // darf, und bleibt damit auch fuer Bericht und Widerruf lesbar.
    rights: (() => {
      if (!row.rights) return null
      try {
        const parsed = JSON.parse(String(row.rights))
        return parsed && typeof parsed === 'object' ? parsed : null
      } catch {
        return null
      }
    })(),
    revision: Number(row.revision) || 1,
    replanPending: Number(row.replan_pending) === 1,
    state: row.state,
    stage: row.stage,
    // Anzeige, keine Adresse: der Index wird aus der persistierten Stufe
    // abgeleitet, damit eine alte stage_index-Zahl die Akte nicht beluegt.
    stageIndex: Math.max(0, MISSION_STAGES.findIndex((entry) => entry.id === row.stage)),
    stageStepId: row.stage_step_id || null,
    stages: stageList.map((s) => {
      const started = s.started_at ? new Date(s.started_at).getTime() : 0
      const ended = s.updated_at ? new Date(s.updated_at).getTime() : 0
      const terminal = ['complete', 'blocked', 'failed'].includes(s.state)
      const durationMs = started && ended && (terminal || ended > started) ? Math.max(0, ended - started) : 0
      return {
        stage: s.stage,
        state: s.state,
        jobId: s.job_id,
        stepId: s.step_id || null,
        error: s.error,
        report: s.report || '',
        startedAt: s.started_at,
        updatedAt: s.updated_at,
        durationMs,
      }
    }),
    reports: reports.map((r) => ({
      id: r.id,
      stage: r.stage,
      jobId: r.job_id,
      source: r.source,
      body: r.body,
      createdAt: r.created_at,
    })).reverse(),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

// Zwischenbericht: eigener Strom, nicht Contract-Beigabe. Ein Bericht ist
// jederzeit moeglich, auch mitten in der Delegation.
export async function reportStage(missionId, stage, body, source = 'runtime', jobId = null) {
  const text = String(body || '').trim()
  if (!text) return null
  const at = nowIso()
  const id = newId('report')
  const capped = text
  tx(() => {
    run(
      'INSERT INTO mission_reports(id, mission_id, stage, job_id, source, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id, missionId, stage, jobId, String(source).slice(0, 40), capped, at,
    )
    // Der Watchdog ergaenzt den Bericht, er ersetzt ihn nicht: sonst
    // ueberschreibt ein Stillstandshinweis die Nutzerkorrektur im Stufenpanel.
    if (String(source) !== 'watchdog') {
      run(
        'UPDATE mission_stages SET report = ?, updated_at = ? WHERE mission_id = ? AND stage = ?',
        capped, at, missionId, stage,
      )
    }
  })
  await trace('mission.report', { missionId, stage, source, jobId, zeichen: text.length })
  return id
}

// Welche Mission (und Stufe) haengt an diesem Job? Der Weg geht ueber die
// Elternkette zu mission_stages.job_id — dafuer braucht jobs keine neue Spalte,
// und ein Kind erbt den Missionsbezug ohne Zusatzplumbing.
export function missionContextForJob(jobId) {
  let current = jobId
  for (let depth = 0; depth < 8 && current; depth += 1) {
    const stage = get('SELECT mission_id, stage FROM mission_stages WHERE job_id = ? LIMIT 1', current)
    if (stage) {
      const mission = getMission(stage.mission_id)
      if (mission) {
        return {
          missionId: mission.id,
          stage: mission.stage,
          goal: mission.goal,
          scope: mission.scope,
          acceptance: mission.acceptance,
          revision: mission.revision,
        }
      }
    }
    current = get('SELECT parent_id FROM jobs WHERE id = ?', current)?.parent_id || null
  }
  return null
}

// Werkzeugkoerper fuer report_progress. Ohne Mission landet der Bericht im
// Forum, damit er nicht in einem Job-Resultat verschwindet.
export async function reportProgress(context = {}, args = {}) {
  const body = String(args.body || '').trim()
  if (!body) throw Object.assign(new Error('body fehlt'), { code: 'bad_request' })
  const kind = String(args.kind || 'status')
  const ctx = context.jobId ? missionContextForJob(context.jobId) : null
  if (ctx) {
    await reportStage(ctx.missionId, ctx.stage, body, kind, context.jobId)
    return { missionId: ctx.missionId, stage: ctx.stage, threadId: null, recorded: true }
  }
  const { boardPostIn } = await import('../board-repo.mjs')
  const role = String(context.role || 'agent')
  // mentions:[role] laesst boardPostIn den offenen Thread dieser Rolle
  // wiederverwenden. Mit [] entstand pro Bericht ein neuer Thread.
  const thread = await boardPostIn({
    author: role,
    role,
    title: `Zwischenbericht ${role}`,
    body,
    mentions: [role],
  }, async () => { null })
  return { missionId: null, stage: null, threadId: thread?.id || null, recorded: true }
}

export function missionsList(limit = 30) {
  return all('SELECT * FROM missions ORDER BY created_at DESC LIMIT ?', Math.max(1, Math.min(100, Number(limit) || 30)))
    .map((row) => missionFromRows(row))
}

export function getMission(id) {
  return missionFromRows(get('SELECT * FROM missions WHERE id = ?', id))
}

// Ein haengender Baum ohne Zwischenstand ist der Grund, warum ein 1h-Run
// stumm wirkt. Der Watchdog schreibt einen Bericht, er toetet nichts: die
// Entscheidung bleibt beim Nutzer.
export async function reportStall(mission, stage, job) {
  if (!stage?.started_at) return
  const stallMs = Math.max(60000, Number(config.missionStageStallMs || 20 * 60 * 1000))
  const started = new Date(stage.started_at).getTime()
  if (!Number.isFinite(started)) return
  const age = Date.now() - started
  if (age < stallMs) return
  const last = mission.stall_at ? new Date(mission.stall_at).getTime() : 0
  if (Number.isFinite(last) && last && Date.now() - last < stallMs) return
  const aktive = job
    ? Number(all(`SELECT COUNT(*) AS n FROM jobs_active WHERE parent_id = ? AND state IN ('queued','running','waiting')`, job.id)[0]?.n || 0)
    : 0
  const body = `Stufe ${stage.stage} laeuft seit ${Math.round(age / 60000)} Minuten. Job ${stage.job_id} im Zustand ${job?.state || 'unbekannt'}, ${aktive} aktive Kind-Jobs.`
  // Die Reihenfolge ist Absicht: `stall_at` und der Bericht entstehen VOR dem
  // Gate, weil der Stillstand ein Zustand ist und keine Abnahme. Wuerde erst
  // das Gate lesen, bliebe eine seit 40 Minuten haengende Stufe stumm, sobald
  // sie im selben Takt zufaellig durchfaellt — der Bericht ist die einzige
  // Spur, die der Nutzer dann hat. Der Zaehler `stall_at` ist zugleich die
  // Dedupe-Marke: ohne ihn schriebe jeder Heartbeat denselben Satz neu.
  run('UPDATE missions SET stall_at = ? WHERE id = ?', nowIso(), mission.id)
  await reportStage(mission.id, stage.stage, body, 'watchdog', stage.job_id)
  await trace('mission.stall', {
    missionId: mission.id,
    stage: stage.stage,
    minutes: Math.round(age / 60000),
    jobState: job?.state || null,
    aktive,
  })
}

export function missionSummary(sessionId = '') {
  // Eine Session ist ein Buero, kein globaler Eimer. Ohne sessionId bleibt
  // die alte globale Sicht fuer Status/CLI; die UI fragt ihre Session.
  const scope = String(sessionId || '').trim()
  const where = scope ? ' WHERE session_id = ?' : ''
  const args = scope ? [scope] : []
  const count = (state) => Number(get(
    `SELECT COUNT(*) AS n FROM missions${scope ? ' WHERE session_id = ? AND state = ?' : ' WHERE state = ?'}`,
    ...(scope ? [scope, state] : [state]),
  )?.n || 0)
  const current = get(`SELECT * FROM missions${where} ORDER BY updated_at DESC LIMIT 1`, ...args)
  return { running: count('running'), blocked: count('blocked'), complete: count('complete'), current: current ? missionFromRows(current) : null }
}
