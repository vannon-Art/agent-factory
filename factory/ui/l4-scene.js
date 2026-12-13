// Reine Szenenwahrheit der Schwarm-Buehne. Kein DOM, kein SVG-Markup:
// graph.js und studio.js lesen ausschliesslich dieses Modell, damit
// Knotenwahl, Ranking, Paare, Lastfarbe und Datenluecken nie doppelt berechnet werden.
import { W, H, DAEMON, PROVIDER, computeDynamicLayout, edgeWidth, loadState, shortTask } from '/ui/graph-geometry.js'
import { buildProgressionIndex, deriveSwarmProgress } from '/ui/progression.js'
import { summarizeSwarmHealth } from '/ui/swarm-health.js'

export function buildScene(status = {}, routing = {}, board = { threads: [] }, view = {}, now = Date.now()) {
  const safeStatus = status && typeof status === 'object' ? status : {}
  const safeRouting = routing && typeof routing === 'object' ? routing : {}
  const safeBoard = board && typeof board === 'object' ? board : { threads: [] }
  const conn = view?.connection || { state: 'live', error: null }
  const host = safeStatus.baseUrlHost || safeStatus.provider?.host || ''
  const jobs = safeStatus.jobs || []
  const keys = safeRouting.keys || []
  const totalRpm = keys.reduce((s, k) => s + k.rpm, 0)
  const limit = Math.max(1, keys.reduce((s, k) => s + k.learnedLimit, 0))
  const ratio = totalRpm / limit
  const cooling = keys.some((k) => k.cooldownMs)

  const isRunningJob = (j) => !!j && (j.state === 'running' || (!!safeStatus.running && j.id === safeStatus.running))
  const currentJob = jobs.find((j) => isRunningJob(j) && j.id === safeStatus.running) || jobs.find(isRunningJob) || null
  const recentJob = jobs.find((j) => j.finishedAt && now - new Date(j.finishedAt).getTime() < 8000) || null
  const live = !!currentJob || !!recentJob
  const last = jobs.find((j) => j.tokens > 0) || jobs[0] || null
  const upTok = currentJob ? Math.round((currentJob.promptChars || 0) / 4) : last?.tokens || 0
  const upEst = currentJob ? '~' : ''
  const downTok = last?.completion || 0

  const rank = { open: 4, fetched: 3, seen: 2, done: 1 }
  const boardRoles = new Set()
  const pairs = new Map()
  const pingState = new Map()
  const threads = safeBoard.threads || []
  for (const t of threads) {
    const parts = new Set([t.author, ...(t.comments || []).map((c) => c.author), ...(t.pings || []).map((p) => p.role)])
    parts.delete('main')
    parts.delete(null)
    parts.delete(undefined)
    for (const r of parts) boardRoles.add(r)
    for (const p of t.pings || []) {
      const st = rank[p.state] ? p.state : 'done'
      if ((rank[st] || 0) > (rank[pingState.get(p.role)] || 0)) pingState.set(p.role, st)
    }
    const arr = [...parts]
    for (let i = 0; i < arr.length; i++) {
      for (let k = i + 1; k < arr.length; k++) {
        const key = [arr[i], arr[k]].sort().join('|')
        const edge = pairs.get(key) || { count: 0, state: 'done', topic: '' }
        edge.count += 1
        if (!edge.topic && t.title) edge.topic = shortTask(t.title, 22)
        for (const p of t.pings || []) {
          if (p.role !== arr[i] && p.role !== arr[k]) continue
          const st = rank[p.state] ? p.state : 'done'
          if (rank[st] > rank[edge.state]) edge.state = st
        }
        pairs.set(key, edge)
      }
    }
  }

  const roles = [...new Set([...jobs.slice(0, 24).map((j) => j.role), ...boardRoles, ...(safeStatus.dynamic || [])])]
  const activeAgents = (safeStatus.agents || []).filter((a) => a.state === 'active')
  // Die Buehne zeigt den ganzen Schwarm, nicht nur die gerade arbeitenden
  // Agenten. Ein ruhender Agent bleibt eine eigene Figur mit dem Zustand
  // `idle`; sonst verschwaende er aus dem Graph, sobald sein Job endet.
  const swarmAgents = (safeStatus.agents || []).slice()
  const runningIds = new Set()
  const runningRoles = new Set()
  for (const j of jobs) {
    if (!isRunningJob(j)) continue
    if (j.agentId) runningIds.add(j.agentId)
    if (j.role) runningRoles.add(j.role)
  }

  const workOf = (a) => runningIds.has(a.id) ? 4
    : runningRoles.has(a.role) ? 3
    : pingState.get(a.role) === 'open' ? 2
    : (a.jobs || 0) > 0 ? 1 : 0

  // Jeder Agent ist ein eigener Knoten. Die Buehne zeigt neun pro Seite;
  // der Rest ist ueber den Seitenwechsel erreichbar, statt still zu
  // verschwinden. Die Health-Zaehler laufen ueber alle Agenten, nicht nur
  // ueber die sichtbare Seite.
  const ranked = swarmAgents
    .sort((a, b) => workOf(b) - workOf(a) || (b.jobs || 0) - (a.jobs || 0) || (b.tokens || 0) - (a.tokens || 0) || String(a.id).localeCompare(String(b.id)))

  const covered = new Set(ranked.map((a) => a.role))
  for (const role of runningRoles) {
    if (covered.has(role)) continue
    ranked.unshift({ id: 'role-' + role, role, owner: 'main', jobs: 0, tokens: 0, state: 'active' })
    covered.add(role)
  }
  const allNodes = ranked.length
    ? ranked
    : roles.map((role) => ({ id: 'role-' + role, role, owner: 'main', jobs: 0, tokens: 0, state: 'declared' }))
  // Sitzetiketten gelten fuer den ganzen Schwarm, nicht fuer die sichtbare
  // Seite. Sonst haette dieselbe Rolle auf Seite 1 und 2 je "Sitz 1".
  const seatTagById = new Map()
  const nodesByRole = new Map()
  for (const node of allNodes) {
    const list = nodesByRole.get(node.role) || []
    list.push(node)
    nodesByRole.set(node.role, list)
  }
  for (const list of nodesByRole.values()) {
    if (list.length < 2) continue
    list.forEach((node, index) => {
      const raw = Number(node.seat ?? node.slot)
      const seat = Number.isFinite(raw) ? (raw < 1 ? raw + 1 : raw) : index + 1
      seatTagById.set(node.id, 'Sitz ' + seat)
    })
  }

  const pageSize = 9
  const agentPages = Math.max(1, Math.ceil(allNodes.length / pageSize))
  const agentPage = Math.min(agentPages - 1, Math.max(0, Number(view?.agentPage) || 0))
  const nodes = allNodes.slice(agentPage * pageSize, (agentPage + 1) * pageSize)

  const nodeOfRole = new Map()
  for (const a of nodes) if (!nodeOfRole.has(a.role)) nodeOfRole.set(a.role, a.id)
  const roleOfJob = new Map(jobs.map((j) => [j.id, j.role]))
  const layout = computeDynamicLayout({
    nodes,
    jobs,
    pairs,
    runningRoles,
    pingState,
    roleOfJob,
    nodeOfRole,
  })
  const posOf = layout.posOf
  const nodeTiers = layout.nodeTiers
  const hierarchyActive = layout.hierarchyActive

  // Aufgeloeste Aufgaben-Weitergaben (parentId -> Kind-Auftrag) mit Aufgaben-Kurztext
  const delegations = []
  const seenDeleg = new Set()
  for (const job of jobs) {
    if (!job.parentId) continue
    const parentRole = roleOfJob.get(job.parentId)
    if (!parentRole) continue
    const idA = nodeOfRole.get(parentRole)
    const idB = nodeOfRole.get(job.role)
    if (!idA || !idB || idA === idB) continue
    const dkey = parentRole + '>' + job.role
    if (seenDeleg.has(dkey)) continue
    seenDeleg.add(dkey)
    const p1 = posOf.get(idA)
    const p2 = posOf.get(idB)
    if (!p1 || !p2) continue
    delegations.push({
      id: job.id,
      parentId: job.parentId,
      fromId: idA,
      toId: idB,
      parentRole,
      childRole: job.role,
      fromPos: p1,
      toPos: p2,
      task: shortTask(job.task, 24),
      state: job.state || 'queued',
      isLive: job.state === 'running' || job.state === 'waiting' || job.state === 'queued',
    })
  }

  const mainPosts = threads.filter((t) => t.author === 'main').length +
    threads.reduce((n, t) => n + (t.comments || []).filter((c) => c.author === 'main').length, 0)

  const color = loadState(ratio, cooling)
  const stroke = color === 'bad' ? 'var(--bad)' : color === 'warm' ? 'var(--warn)' : 'var(--signal)'
  const upW = edgeWidth(upTok)
  const downW = edgeWidth(downTok)
  const dur = (ratio > 0.75 ? 0.9 : 1.6) + 's'

  const progression = buildProgressionIndex(view?.progression || null)
  const swarmProgress = deriveSwarmProgress(view?.progression || null, view?.teamSlots || [])
  const swarmHealth = summarizeSwarmHealth(allNodes, {
    jobs,
    currentJob,
    pingState,
    runningRoles,
    now,
    connection: conn,
    cooling,
    blocked: {
      missions: Number(safeStatus.blockedMissions || 0),
      jobs: Number(safeStatus.blockedJobs || 0),
      escalations: Number(safeStatus.openEscalations || 0),
    },
  })

  const mission = safeStatus.missions?.current || null
  const activeNodeId = currentJob?.agentId || (currentJob?.role ? nodeOfRole.get(currentJob.role) : null)
  const focusPos = activeNodeId ? posOf.get(activeNodeId) : null
  const focusPoint = focusPos
    ? { nx: Number((focusPos.x / W).toFixed(3)), ny: Number((1 - focusPos.y / H).toFixed(3)) }
    : { nx: 0.48, ny: 0.52 }

  return {
    now,
    host,
    jobs,
    keys,
    threads,
    totalRpm,
    limit,
    ratio,
    cooling,
    color,
    stroke,
    dur,
    upW,
    downW,
    upTok,
    upEst,
    downTok,
    live,
    currentJob,
    recentJob,
    activeAgents,
    nodes,
    agentTotal: allNodes.length,
    agentPage,
    agentPages,
    agentPageSize: pageSize,
    seatTagById,
    pairs,
    pingState,
    runningRoles,
    posOf,
    nodeTiers,
    hierarchyActive,
    delegations,
    mission,
    nodeOfRole,
    roleOfJob,
    mainPosts,
    provider: safeStatus.provider || null,
    routingStrategy: safeRouting.strategy || 'spread',
    activeModel: safeRouting.activeModel || safeStatus.modell || safeStatus.provider?.model || '',
    providersCount: Array.isArray(safeRouting.providers) ? safeRouting.providers.length : 1,
    focusPoint,
    running: safeStatus.running || null,
    dynamic: safeStatus.dynamic || [],
    dx: DAEMON.dx,
    dy: DAEMON.dy,
    px: PROVIDER.px,
    py: PROVIDER.py,
    connection: conn,
    progression,
    swarmProgress,
    swarmHealth,
    recentEvents: Array.isArray(view?.recentEvents) ? view.recentEvents : [],
  }
}

export function sceneSignature(scene, view = {}) {
  const newestThread = scene.threads.length ? scene.threads[scene.threads.length - 1] : null
  const missionSig = scene.mission
    ? [
        scene.mission.id || '',
        scene.mission.state || '',
        scene.mission.stageIndex || 0,
        (scene.mission.stages || []).map((s) => s.state).join(','),
        shortTask(scene.mission.goal, 22),
      ]
    : null
  return JSON.stringify([
    view.agentPage || 0,
    view.focusAgent || null,
    view.focusKey || null,
    view.healthFilter || null,
    view.qualityTier || 'full',
    scene.connection?.state || 'live',
    scene.connection?.error || null,
    scene.hierarchyActive ? 1 : 0,
    missionSig,
    scene.jobs.map((j) => [
      j.id, j.parentId || null, j.provider || null, j.state, j.exit ?? null, j.finishedAt || null,
      shortTask(j.task, 20), (j.activatedSkills || []).map((a) => `${a.skillKey}:${a.animationSpec?.preset || ''}`).join(','),
    ]),
    scene.activeAgents.length,
    scene.nodes.map((a) => {
      const p = scene.posOf.get(a.id)
      const h = scene.swarmHealth?.byAgentId?.get(a.id)?.state || 'idle'
      const sp = scene.progression?.byAgent?.get(a.id)?.skillPool || scene.progression?.byRole?.get(a.role)?.skillPool || null
      const spSig = sp
        ? `${sp.capacity}:${sp.isFull ? 1 : 0}:${(sp.fusionCandidates || []).length}:${(sp.skills || []).map((s) => `${s.skillKey}@${s.level}:${s.animationSpec?.preset || ''}`).join(',')}`
        : ''
      return [a.id, a.role, a.owner, a.jobs, a.tokens, scene.pingState.get(a.role) || null, h, p?.x || 0, p?.y || 0, spSig]
    }),
    [...scene.pairs].map(([k, v]) => [k, v.count, v.state]),
    scene.live,
    scene.totalRpm,
    scene.limit,
    scene.cooling,
    scene.upTok,
    scene.downTok,
    scene.provider,
    scene.routingStrategy,
    scene.activeModel,
    scene.providersCount,
    scene.running,
    scene.dynamic,
    scene.keys.map((k) => [k.key, k.rpm, k.learnedLimit, k.cooldownMs, k.tpm, k.inflight]),
    newestThread ? [newestThread.id, newestThread.title, newestThread.status] : null,
    scene.swarmProgress ? [scene.swarmProgress.totalXp, scene.swarmProgress.avgLevel, scene.swarmProgress.cleanJobs, scene.swarmProgress.skillsCount, scene.swarmProgress.secretPowers, scene.swarmProgress.fusionReadyAgents, scene.swarmProgress.xpPenalties || 0, scene.swarmProgress.redemptionBonuses || 0, scene.swarmProgress.activeBiases || 0] : null,
    (scene.progression?.recentActivations || []).slice(0, 6).map((a) => a.id),
    (scene.progression?.recentDialogues || []).slice(0, 4).map((d) => `${d.eventId || ''}:${d.at || ''}:${d.xpDelta || 0}`),
    (scene.recentEvents || []).filter((e) => {
      const t = String(e?.type || '')
      return t.startsWith('skill.') || t.startsWith('progression.')
    }).slice(-6).map((e) => e.id),
  ])
}
