// Snapshot-Normalisierung und reine UI-Delta-Projektion.
// Wichtig: Snapshot-Differenzen liefern ausschliesslich UI-Hinweise
// (kind: 'projection-hint') und erzeugen niemals zweite Runtime- oder Trace-Wahrheit.

export function normalizeSnapshot(status = null, routing = null, board = null) {
  const st = status && typeof status === 'object' ? status : {}
  const rt = routing && typeof routing === 'object' ? routing : {}
  const bd = board && typeof board === 'object' ? board : {}

  const jobs = Array.isArray(st.jobs) ? st.jobs.map((j) => ({
    id: String(j.id || ''),
    role: String(j.role || ''),
    parentId: j.parentId ? String(j.parentId) : null,
    state: String(j.state || 'queued'),
    status: j.status ? String(j.status) : null,
    exit: j.exit ?? null,
    finishedAt: j.finishedAt || null,
    tokens: Number(j.tokens || 0),
    completion: Number(j.completion || 0),
    task: String(j.task || j.goal || j.description || ''),
    goal: String(j.goal || ''),
    promptChars: Number(j.promptChars || 0),
    startedAt: j.startedAt || null,
  })) : []

  const threads = Array.isArray(bd.threads) ? bd.threads.map((t) => ({
    id: String(t.id || ''),
    author: String(t.author || ''),
    role: String(t.role || ''),
    title: String(t.title || ''),
    status: String(t.status || 'open'),
    commentsCount: Array.isArray(t.comments) ? t.comments.length : 0,
    comments: Array.isArray(t.comments) ? t.comments.map((c) => ({
      author: String(c.author || c.role || ''),
      body: String(c.body || c.text || ''),
      at: c.at || c.createdAt || null,
    })) : [],
    pings: Array.isArray(t.pings) ? t.pings.map((p) => ({
      role: String(p.role || ''),
      state: String(p.state || 'open'),
    })) : [],
  })) : []

  const missionCurrent = st.missions?.current
    ? {
        id: String(st.missions.current.id || ''),
        state: String(st.missions.current.state || ''),
        stageIndex: Number(st.missions.current.stageIndex || 0),
        revision: Number(st.missions.current.revision || 1),
      }
    : null

  const keys = Array.isArray(rt.keys) ? rt.keys.map((k) => ({
    key: String(k.key || ''),
    rpm: Number(k.rpm || 0),
    learnedLimit: Number(k.learnedLimit || 0),
    cooldownMs: Number(k.cooldownMs || 0),
    inflight: Number(k.inflight || 0),
  })) : []

  return {
    ok: Boolean(st.ok),
    running: st.running ? String(st.running) : null,
    queue: Number(st.queue || 0),
    jobs,
    threads,
    agents: Array.isArray(st.agents) ? st.agents : [],
    runningJobs: Array.isArray(st.runningJobs) ? st.runningJobs : [],
    waitingJobs: Array.isArray(st.waitingJobs) ? st.waitingJobs : [],
    agentTotal: Number(st.agentTotal || 0),
    board: st.board && typeof st.board === 'object' ? st.board : {},
    baseUrlHost: st.baseUrlHost || '',
    provider: st.provider && typeof st.provider === 'object' ? st.provider : null,
    mission: missionCurrent,
    providerId: st.provider?.id ? String(st.provider.id) : '',
    model: st.modell ? String(st.modell) : '',
    keys,
  }
}

function hint(category, refId, detail) {
  return {
    kind: 'projection-hint',
    source: 'snapshot-diff',
    synthetic: false,
    category,
    refId,
    detail,
  }
}

// Nur ein vollständig normalisierter Snapshot darf unverändert durchgereicht
// werden; ein roher /api/status-Teil ohne threads/keys kippt sonst beim Diff.
function isNormalized(snapshot) {
  return Boolean(snapshot) && Array.isArray(snapshot.jobs)
    && Array.isArray(snapshot.threads) && Array.isArray(snapshot.keys)
}

export function diffSnapshots(prevRaw, nextRaw) {
  const prev = isNormalized(prevRaw) ? prevRaw : normalizeSnapshot(prevRaw)
  const next = isNormalized(nextRaw) ? nextRaw : normalizeSnapshot(nextRaw)
  const hints = []

  const prevJobs = new Map(prev.jobs.map((j) => [j.id, j]))
  const jobsAdded = []
  const jobsChanged = []
  const jobsFinished = []
  for (const job of next.jobs) {
    const old = prevJobs.get(job.id)
    if (!old) {
      jobsAdded.push(job.id)
      hints.push(hint('job.added', job.id, `${job.role} (${job.state})`))
      continue
    }
    if (old.state !== job.state || old.status !== job.status || old.exit !== job.exit) {
      jobsChanged.push(job.id)
      const finished = !old.finishedAt && Boolean(job.finishedAt)
      if (finished) {
        jobsFinished.push(job.id)
        hints.push(hint('job.finished', job.id, `${job.role} · exit ${job.exit ?? '—'}`))
      } else {
        hints.push(hint('job.changed', job.id, `${old.state} -> ${job.state}`))
      }
    }
  }

  const prevThreads = new Map(prev.threads.map((t) => [t.id, t]))
  const pingsChanged = []
  for (const thread of next.threads) {
    const old = prevThreads.get(thread.id)
    if (!old) {
      pingsChanged.push({ threadId: thread.id, type: 'thread.new' })
      hints.push(hint('board.thread', thread.id, thread.author))
      continue
    }
    const oldMap = new Map(old.pings.map((p) => [p.role, p.state]))
    for (const p of thread.pings) {
      const before = oldMap.get(p.role)
      if (before !== p.state) {
        pingsChanged.push({ threadId: thread.id, role: p.role, from: before || null, to: p.state })
        hints.push(hint('board.ping', `${thread.id}:${p.role}`, `${before || 'none'} -> ${p.state}`))
      }
    }
  }

  let missionStageChanged = false
  if (
    (prev.mission?.id || null) !== (next.mission?.id || null) ||
    (prev.mission?.stageIndex ?? -1) !== (next.mission?.stageIndex ?? -1) ||
    (prev.mission?.state || '') !== (next.mission?.state || '')
  ) {
    if (next.mission || prev.mission) {
      missionStageChanged = true
      hints.push(hint('mission.stage', next.mission?.id || prev.mission?.id || '', `Stufe ${(next.mission?.stageIndex ?? 0) + 1}`))
    }
  }

  const prevKeys = new Map(prev.keys.map((k) => [k.key, k]))
  let routingChanged = prev.providerId !== next.providerId || prev.model !== next.model
  if (!routingChanged) {
    for (const k of next.keys) {
      const old = prevKeys.get(k.key)
      if (!old || Boolean(old.cooldownMs) !== Boolean(k.cooldownMs) || old.inflight !== k.inflight) {
        routingChanged = true
        break
      }
    }
  }
  if (routingChanged) {
    hints.push(hint('routing.state', next.providerId || 'provider', next.model || '—'))
  }

  return {
    kind: 'projection-diff',
    hasChanges: hints.length > 0,
    jobsAdded,
    jobsChanged,
    jobsFinished,
    pingsChanged,
    missionStageChanged,
    routingChanged,
    hints,
  }
}
