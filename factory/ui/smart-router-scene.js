// Reine Szenen- und Topologiemodelle fuer die produktive Smart-Router-Buehne.
// Kein DOM, keine UI-Abhaengigkeit; Panels und Tests teilen dieselbe Szenenlogik.
import { shortTask } from './graph-geometry.js'
// Der Server liefert `lib/weighting.mjs` als `/ui/weights.js` aus. Die
// Schwellen fuer den Kontextverlust stehen dort (ESCALATION.contextLossRate)
// und werden hier gelesen, nicht als zweite Tabelle kopiert.
import { escalationLevel } from '/ui/weights.js'

export const SR_W = 980
export const SR_H = 390

// Beschriftung und Farbe sind Anzeige, keine Schwelle. Die Grenze kommt aus
// `escalationLevel`; hier steht nur, wie eine Stufe heisst und aussieht.
const LOSS_LABEL = Object.freeze({ ok: 'ok', warn: 'warn', escalate: 'eskaliert', fail: 'fehlgeschlagen', unknown: '' })
const LOSS_COLOR = Object.freeze({ ok: 'var(--mint)', warn: 'var(--sky)', escalate: 'var(--warn)', fail: 'var(--bad)', unknown: 'var(--dim)' })
const LEVEL_RANK = Object.freeze({ unknown: 0, ok: 1, warn: 2, escalate: 3, fail: 4 })

function keyStrokeFor(k) {
  if (!k) return 'var(--dim)'
  if (k.cooldownMs > 0) return 'var(--bad)'
  const ratio = Number(k.rpm || 0) / Math.max(1, Number(k.learnedLimit || 1))
  if (ratio > 0.85) return 'var(--bad)'
  if (ratio > 0.6) return 'var(--warn)'
  if (Number(k.inflight || 0) > 0) return 'var(--signal)'
  return 'var(--mint)'
}

function metricSummary(metrics) {
  const unknown = {
    regret: 'n/a', rejects: 'n/a', loss: 'n/a',
    lossLevel: 'unknown', lossLabel: '', lossColor: LOSS_COLOR.unknown,
    worstLevel: 'unknown',
  }
  if (!metrics) return unknown
  const hasValue = (m) => Number(m?.samples || 0) > 0 && m?.value !== null && m?.value !== undefined && Number.isFinite(Number(m.value))
  const fmt = (m) => {
    if (!hasValue(m)) return 'n/a'
    return `${(Number(m.value) * 100).toFixed(1)}%`
  }
  // Ein unbekannter Wert ist keine Stufe: `n/a` bleibt neutral und behauptet
  // nichts. Nur ein Wert mit Stichprobe bekommt eine Ampel.
  const lossLevel = hasValue(metrics.contextLossRate) ? escalationLevel('contextLossRate', Number(metrics.contextLossRate.value)) : 'unknown'
  const levels = [metrics.routeRegret?.level, metrics.contractRejectRate?.level, lossLevel]
  const worstLevel = levels.reduce((worst, level) => (LEVEL_RANK[level] > LEVEL_RANK[worst] ? level : worst), 'unknown')
  return {
    regret: fmt(metrics.routeRegret),
    rejects: fmt(metrics.contractRejectRate),
    loss: fmt(metrics.contextLossRate),
    lossLevel,
    lossLabel: LOSS_LABEL[lossLevel] || '',
    lossColor: LOSS_COLOR[lossLevel] || LOSS_COLOR.unknown,
    worstLevel,
  }
}

export function buildSmartRouterScene(
  routing = {},
  status = {},
  recentRoutingEvents = [],
  { now = Date.now(), compact = false } = {},
) {
  const safeRouting = routing && typeof routing === 'object' ? routing : {}
  const safeStatus = status && typeof status === 'object' ? status : {}
  const keys = Array.isArray(safeRouting.keys) ? safeRouting.keys : []
  const rawProviders = Array.isArray(safeRouting.providers) ? safeRouting.providers : []
  const strategy = safeRouting.strategy ? String(safeRouting.strategy) : 'unknown'
  const activeProviderId = String(safeRouting.provider || safeStatus.provider?.id || rawProviders.find((p) => p.active)?.id || 'default')
  const activeModel = String(safeRouting.activeModel || safeStatus.modell || safeStatus.provider?.model || '—')
  const metrics = safeRouting.metrics || null
  const metricInfo = metricSummary(metrics)

  const jobs = Array.isArray(safeStatus.jobs) ? safeStatus.jobs : []
  const currentJob = jobs.find((j) => j.state === 'running' || (safeStatus.running && j.id === safeStatus.running)) || null
  const recentJob = jobs.find((j) => j.finishedAt && now - new Date(j.finishedAt).getTime() < 6000) || null
  const mission = safeStatus.missions?.current || null

  const providers = rawProviders.length
    ? rawProviders.slice(0, compact ? 3 : 4)
    : [{
        id: activeProviderId,
        name: safeStatus.provider?.name || activeProviderId,
        free: false,
        auth: 'key',
        active: true,
        defaultModel: activeModel,
        keyCount: keys.length,
        capacity: keys.reduce((s, k) => s + Number(k.learnedLimit || 0), 0),
        models: activeModel && activeModel !== '—' ? [{ id: activeModel, weight: 1, free: false, contextWindow: 128000 }] : [],
      }]

  const totalRpm = keys.reduce((s, k) => s + Number(k.rpm || 0), 0)
  const totalTpm = keys.reduce((s, k) => s + Number(k.tpm || 0), 0)
  const totalLimit = Math.max(1, keys.reduce((s, k) => s + Number(k.learnedLimit || 0), 0))
  // Erwartung und Endpoint kommen aus dem Router-Snapshot, nicht aus einer
  // Formel in der UI. `expectedLimit` ist Key-Anzahl x echtes Provider-RPM.
  const rpmLimit = Math.max(1, Number(safeRouting.rpmLimit || Math.round(totalLimit / Math.max(1, keys.length)) || totalLimit))
  const expectedLimit = Math.max(1, Number(safeRouting.expectedLimit || keys.length * rpmLimit || totalLimit))
  const endpoint = String(safeRouting.endpoint || '—')
  const freeSlots = Math.max(0, Number(safeRouting.freeSlots || 0))
  const artDirector = safeRouting.vision?.artDirector || null
  const totalInflight = keys.reduce((s, k) => s + Number(k.inflight || 0), 0)
  const coolingCount = keys.filter((k) => Number(k.cooldownMs || 0) > 0).length
  const live = Boolean(currentJob || recentJob || totalInflight > 0)

  // Koordinaten im 980x390 Koordinatensystem
  const classifierNode = {
    id: 'classifier',
    kind: 'classifier',
    x: 112,
    y: SR_H / 2,
    w: 176,
    h: 112,
    title: currentJob ? shortTask(currentJob.role, 18) : (mission?.scope || 'Wache am Tor'),
    subtitle: currentJob
      ? shortTask(currentJob.task || 'Auftrag aktiv', 24)
      : (mission?.goal ? shortTask(mission.goal, 24) : 'Lauscht auf nächste Queste'),
    meta: currentJob
      ? `${Math.max(1, Math.round((currentJob.promptChars || 0) / 4))} Kraft · aktiv`
      : `${jobs.length} letzte Taten`,
    active: Boolean(currentJob),
    color: currentJob ? 'var(--signal)' : 'var(--sky)',
  }

  const gateNode = {
    id: 'gate',
    kind: 'gate',
    x: 332,
    y: SR_H / 2,
    w: 184,
    h: 126,
    title: strategy === 'pinned' ? 'Pfad: Gebunden' : strategy === 'spread' ? 'Pfad: Verteilt' : 'Policy-Gate',
    subtitle: `Reue ${metricInfo.regret} · Abwehr ${metricInfo.rejects}`,
    meta: `Verlust ${metricInfo.loss}${metricInfo.lossLabel ? ` · ${metricInfo.lossLabel}` : ''} · ${providers.length} Hallen`,
    active: live,
    color: metricInfo.worstLevel === 'fail'
      ? 'var(--bad)'
      : metricInfo.worstLevel === 'escalate' || metricInfo.worstLevel === 'warn'
        ? 'var(--warn)'
        : live
          ? 'var(--signal)'
          : 'var(--mint)',
  }

  const pGap = providers.length <= 1 ? 0 : Math.min(96, 268 / Math.max(1, providers.length - 1))
  const pStartY = SR_H / 2 - ((providers.length - 1) * pGap) / 2
  const providerNodes = providers.map((p, idx) => {
    const models = Array.isArray(p.models) ? p.models : []
    const topModels = models.slice(0, compact ? 2 : 3)
    const isActive = Boolean(p.active || p.id === activeProviderId || (currentJob?.provider && currentJob.provider === p.id))
    const py = Math.round(pStartY + idx * pGap)
    return {
      id: `provider:${p.id}`,
      providerId: p.id,
      kind: 'provider',
      x: 576,
      y: py,
      w: 214,
      h: Math.max(76, Math.min(104, 54 + topModels.length * 14)),
      title: shortTask(p.name || p.id, 22),
      subtitle: shortTask(p.defaultModel || activeModel, 26),
      models: topModels,
      totalModels: models.length,
      free: Boolean(p.free),
      capacity: Number(p.capacity || 0),
      keyCount: Number(p.keyCount || (isActive ? keys.length : 0)),
      active: isActive,
      hot: isActive && live,
      color: isActive ? (live ? 'var(--signal)' : 'var(--sky)') : 'var(--dim)',
    }
  })

  const shownKeys = keys.slice(0, compact ? 4 : 6)
  const kGap = shownKeys.length <= 1 ? 0 : Math.min(66, 292 / Math.max(1, shownKeys.length - 1))
  const kStartY = SR_H / 2 - ((shownKeys.length - 1) * kGap) / 2
  const keyNodes = shownKeys.map((k, idx) => {
    const ratio = Number(k.rpm || 0) / Math.max(1, Number(k.learnedLimit || 1))
    const hot = Boolean(k.inflight > 0 || (currentJob && currentJob.key === k.key))
    const ky = Math.round(kStartY + idx * kGap)
    return {
      id: `key:${k.key}`,
      keyId: k.key,
      kind: 'key',
      x: 848,
      y: ky,
      w: 196,
      h: 54,
      title: shortTask(k.key, 20),
      subtitle: `Atem ${k.rpm || 0}/${k.safeRpm ?? k.learnedLimit ?? 0} · ${k.phase || 'unbekannt'}`,
      meta: k.cooldownMs > 0
        ? `Ruhezeit ${Math.round(k.cooldownMs / 1000)}s`
        : (k.brakeRpm ? `Bremse ${k.brakeRpm} · Abstand ${k.margin} · ${Math.round(Number(k.confidence || 0) * 100)}%` : `Fluss ${k.tpm || 0} · rein ${k.ok || 0}/fehl ${k.err || 0}`),
      ratio: Math.max(0, Math.min(1, ratio)),
      inflight: Number(k.inflight || 0),
      cooldownMs: Number(k.cooldownMs || 0),
      latency: Number(k.latency || 0),
      rpm: Number(k.rpm || 0),
      learnedLimit: Number(k.learnedLimit || 0),
      // Kalibrierung ist Anzeige, keine Schaetzung: fehlt ein Feld, bleibt es
      // `null` und die Oberflaeche schreibt "unbekannt" statt einer 0.
      phase: String(k.phase || 'unknown'),
      brakeRpm: k.brakeRpm === null || k.brakeRpm === undefined ? null : Number(k.brakeRpm),
      safeRpm: k.safeRpm === null || k.safeRpm === undefined ? null : Number(k.safeRpm),
      confidence: Number(k.confidence || 0),
      safeRpm: k.safeRpm === null || k.safeRpm === undefined ? Number(k.learnedLimit || 0) : Number(k.safeRpm),
      brakeRpm: k.brakeRpm === null || k.brakeRpm === undefined ? null : Number(k.brakeRpm),
      margin: k.margin === null || k.margin === undefined ? null : Number(k.margin),
      confidence: Number(k.confidence || 0),
      phase: String(k.phase || 'unbekannt'),
      samples: Number(k.samples || 0),
      timeline: Array.isArray(k.timeline) ? k.timeline : [],
      hot,
      color: keyStrokeFor(k),
    }
  })

  // Kanten: Classifier -> Gate -> Providers -> Keys
  const edges = []
  edges.push({
    id: 'e-clf-gate',
    fromX: classifierNode.x + classifierNode.w / 2,
    fromY: classifierNode.y,
    toX: gateNode.x - gateNode.w / 2,
    toY: gateNode.y,
    color: live ? 'var(--signal)' : 'var(--sky)',
    width: live ? 2.6 : 1.5,
    animated: live,
    opacity: live ? 0.92 : 0.45,
    label: currentJob ? 'entsandt' : 'ruhig',
  })

  const activeProviderNode = providerNodes.find((p) => p.active) || providerNodes[0] || null
  for (const pn of providerNodes) {
    const isHot = pn.active && live
    edges.push({
      id: `e-gate-${pn.id}`,
      fromX: gateNode.x + gateNode.w / 2,
      fromY: gateNode.y,
      toX: pn.x - pn.w / 2,
      toY: pn.y,
      color: isHot ? 'var(--signal)' : pn.active ? 'var(--sky)' : 'var(--dim)',
      width: isHot ? 2.6 : pn.active ? 1.8 : 1.1,
      animated: isHot,
      opacity: isHot ? 0.92 : pn.active ? 0.65 : 0.24,
      label: pn.active ? (strategy === 'pinned' ? 'gebunden' : strategy === 'spread' ? 'leitpfad' : 'aktiv') : 'ersatz',
    })
  }

  if (activeProviderNode) {
    for (const kn of keyNodes) {
      const isHot = kn.hot || (live && kn.cooldownMs === 0 && totalInflight === 0 && kn === keyNodes[0])
      edges.push({
        id: `e-prov-${kn.id}`,
        fromX: activeProviderNode.x + activeProviderNode.w / 2,
        fromY: activeProviderNode.y,
        toX: kn.x - kn.w / 2,
        toY: kn.y,
        color: kn.cooldownMs > 0 ? 'var(--bad)' : isHot ? kn.color : 'var(--dim)',
        width: isHot ? 2.3 : 1.15,
        animated: isHot,
        opacity: kn.cooldownMs > 0 ? 0.42 : isHot ? 0.9 : 0.3,
        label: kn.inflight > 0 ? `${kn.inflight} aktiv` : '',
      })
    }
  }

  const normalizedEvents = (Array.isArray(recentRoutingEvents) ? recentRoutingEvents : [])
    .filter((ev) => {
      const t = String(ev?.type || '')
      return t.startsWith('routing.') || t.startsWith('llm.')
    })
    .slice(-12)
    .reverse()
    .map((ev, idx) => {
      const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : ev
      const msg = [
        p.von && p.nach ? `${p.von}→${p.nach}` : (p.provider || ev.provider),
        p.modell || p.model || ev.model,
        p.grund || p.reason || p.status || p.phase,
        p.latencyMs ? `${p.latencyMs}ms` : '',
      ].filter(Boolean).join(' · ') || 'Pfad-Impuls'
      return {
        id: ev.id || `${ev.t || ''}-${idx}`,
        time: String(ev.t || '').slice(11, 19) || '--:--:--',
        type: String(ev.type || 'routing'),
        msg,
        fresh: idx === 0,
      }
    })

  return {
    width: SR_W,
    height: SR_H,
    live,
    strategy,
    activeProviderId,
    activeModel,
    totalRpm,
    totalTpm,
    totalLimit,
    expectedLimit,
    rpmLimit,
    endpoint,
    freeSlots,
    artDirector,
    totalInflight,
    coolingCount,
    keysCount: keys.length,
    keysShown: shownKeys.length,
    providersCount: providers.length,
    metrics: metricInfo,
    classifierNode,
    gateNode,
    providerNodes,
    keyNodes,
    edges,
    events: normalizedEvents,
  }
}

// Alle sichtbaren Knoten in einer Reihenfolge. Die Komponente haelt nur die
// Auswahl, nicht die Geometrie des Graphen.
export function routerNodes(sr) {
  return [sr.classifierNode, sr.gateNode, ...sr.providerNodes, ...sr.keyNodes]
}
