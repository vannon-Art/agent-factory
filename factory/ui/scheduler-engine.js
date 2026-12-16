// Zustandsbehafteter Kern des UI-Schedulers. Reine Daten, kein DOM, keine
// React-Abhaengigkeit, kein Schreibzugriff auf Runtime-Zustaende. Alle Klassen,
// Choreografien und Verhaltensdaten kommen aus scheduler.js; hier lebt nur
// der Lebenszyklus: Dedup, Prioritaet, Abbruch, Baseline-Schweigen, Timer.
//
// Jeder aktive Record traegt eventId, target, startedAt, durationMs, repeat,
// cancelledAt/cancelReason, endedAt, priority, pose, whenState, fx, bubble.
// Der Scheduler aendert nie ein uebergebenes Ereignis und nie die Runtime.
const MAX_SEEN = 512
const MAX_RECORDS = 1024

const FALLBACK_BEHAVIOUR = Object.freeze({
  motion: null, repeat: 'once', pose: null, whenState: null, fx: null, bubble: false,
})

export function createSchedulerEngine({
  now = () => Date.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  reduced = false,
  lowPower = false,
  classes = [],
  choreographies = {},
  behaviour = {},
  classFor = (value) => value,
  priorityFor = () => 0,
  undelivered = [],
} = {}) {
  const classList = new Set(classes)
  const undeliveredSet = new Set(undelivered)
  const active = new Map()
  const records = new Map()
  const seen = new Set()
  const lastAt = new Map()
  const timers = new Map()
  const listeners = new Set()
  let env = { reduced: Boolean(reduced), lowPower: Boolean(lowPower) }
  let version = 0
  // Ehrliches Protokoll (Demo-Regel): gespielt = angenommene Records,
  // zusammengefasst = verdrängte/fortgesetzte gleiche Sache,
  // verworfen = je Event, das an Dedup/Stale/Prio scheiterte.
  const stats = { played: 0, coalesced: 0, dropped: 0 }
  let snapshot = Object.freeze({ version: 0, active: Object.freeze([]) })

  const touch = () => {
    version += 1
    const list = [...active.values()].map((record) => Object.freeze({ ...record }))
    snapshot = Object.freeze({ version, active: Object.freeze(list) })
    for (const listener of [...listeners]) {
      // Ein defekter Abonnent darf die Choreografie nicht anhalten.
      try { listener(snapshot) } catch { /* Darstellung, nicht Wahrheit */ }
    }
  }

  const remember = (id) => {
    seen.add(id)
    while (seen.size > MAX_SEEN) seen.delete(seen.values().next().value)
  }

  const dropTimer = (eventId) => {
    if (!timers.has(eventId)) return
    clearTimer(timers.get(eventId))
    timers.delete(eventId)
  }

  const cancelRecord = (record, reason, at) => {
    if (active.get(record.eventId) !== record) return false
    active.delete(record.eventId)
    dropTimer(record.eventId)
    if (reason === 'replaced' || reason === 'superseded') stats.coalesced += 1
    record.cancelledAt = at
    record.cancelReason = reason
    record.endedAt = at
    return true
  }

  const finishRecord = (record, at) => {
    if (active.get(record.eventId) !== record) return false
    active.delete(record.eventId)
    dropTimer(record.eventId)
    record.endedAt = at
    return true
  }

  const prune = (at = now()) => {
    let changed = false
    for (const record of [...active.values()]) {
      if (record.repeat !== 'once') continue
      if (!Number.isFinite(record.durationMs) || record.durationMs <= 0) continue
      if (at >= record.startedAt + record.durationMs) {
        changed = finishRecord(record, record.startedAt + record.durationMs) || changed
      }
    }
    return changed
  }

  const planFor = (eventClass, environment) => {
    if (!classList.has(eventClass)) return null
    const steps = choreographies[eventClass]
    if (!Array.isArray(steps) || !steps.length) return null
    const base = behaviour[eventClass] || FALLBACK_BEHAVIOUR
    const step = steps[0]
    const stepDuration = Number.isFinite(step?.durationMs) ? step.durationMs : null
    const repeat = base.repeat || 'once'
    const motion = base.motion === null ? null : (base.motion || eventClass)
    const priority = priorityFor(eventClass)
    if (environment.reduced) {
      const displayOnly = motion === 'talk'
      return Object.freeze({
        class: eventClass,
        priority,
        motion: 'static',
        pose: base.pose || null,
        whenState: base.whenState || null,
        durationMs: displayOnly ? stepDuration : (repeat === 'while-state' ? null : 0),
        repeat,
        fx: null,
        particles: false,
        bubble: Boolean(base.bubble),
        reduced: true,
      })
    }
    const fx = environment.lowPower || !base.fx ? null : Object.freeze({ ...base.fx })
    return Object.freeze({
      class: eventClass,
      priority,
      motion,
      pose: base.pose || null,
      whenState: base.whenState || null,
      durationMs: repeat === 'while-state' ? null : stepDuration,
      repeat,
      fx,
      particles: Boolean(fx),
      bubble: Boolean(base.bubble),
      reduced: false,
    })
  }

  function ingest(events, at = now()) {
    const list = Array.isArray(events) ? events : [events]
    const accepted = []
    let changed = false

    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue
      // Klassenname direkt akzeptieren; nur wenn kein `class` gesetzt ist, darf
      // ein lokaler Kind-Name (start/done/...) ueber classFor abgebildet werden.
      // Ein erfundenes `class` faellt nie auf status.change zurueck.
      const eventClass = raw.class !== undefined && raw.class !== null
        ? (classList.has(raw.class) ? raw.class : null)
        : classFor(raw.kind)
      const eventId = raw.id !== undefined && raw.id !== null ? String(raw.id) : ''
      const target = raw.target !== undefined && raw.target !== null ? String(raw.target) : ''
      if (!eventId || !target || !eventClass || !classList.has(eventClass)) { stats.dropped += 1; continue }
      // Bewusst nicht gelieferte Klassen (relation.confirmed) werden nie
      // angenommen, auch nicht aus einem erfundenen Ereignis.
      if (undeliveredSet.has(eventClass)) { stats.dropped += 1; continue }
      // Ein bereits verarbeitetes Ereignis startet keine zweite Animation.
      if (seen.has(eventId)) { stats.dropped += 1; continue }
      remember(eventId)
      const eventAt = Number.isFinite(raw.at) ? raw.at : at
      // Veraltete Ereignisse ueberschreiben keinen neueren Zustand desselben Ziels.
      if (lastAt.has(target) && eventAt < lastAt.get(target)) { stats.dropped += 1; continue }
      const plan = planFor(eventClass, env)
      if (!plan) { stats.dropped += 1; continue }

      const own = [...active.values()].filter((record) => record.target === target)
      // Neuer Runtime-Zustand bricht unpassende laufende Animationen ab.
      if (plan.whenState) {
        for (const record of own) {
          if (record.bubble) continue
          if (record.whenState === plan.whenState && record.repeat === 'while-state') continue
          const reason = record.whenState && record.whenState !== plan.whenState ? 'superseded' : 'state_change'
          // Gleicher Zustand am selben Ziel: das neue Ereignis fasst die
          // laufende Sache fort, statt sie zu verwerfen.
          if (record.whenState && record.whenState === plan.whenState) stats.coalesced += 1
          changed = cancelRecord(record, reason, eventAt) || changed
        }
      }

      if (plan.repeat === 'while-state') {
        const already = [...active.values()].some((record) => record.target === target
          && record.repeat === 'while-state' && record.whenState === plan.whenState)
        if (already) { stats.coalesced += 1; continue }
      } else if (plan.bubble) {
        // Eine neue Nachricht ersetzt die alte Blase desselben Agenten; sie
        // wird nicht von einer Bewegung verdraengt, damit kein Text verloren geht.
        for (const record of own) {
          if (record.bubble && record.priority <= plan.priority) changed = cancelRecord(record, 'replaced', eventAt) || changed
        }
      } else {
        const blocking = own.filter((record) => record.repeat === 'once' && !record.bubble)
        const higher = blocking.find((record) => record.priority > plan.priority)
        if (higher) { stats.dropped += 1; continue }
        for (const record of blocking) changed = cancelRecord(record, 'replaced', eventAt) || changed
      }

      lastAt.set(target, eventAt)
      // Sofortiger Zustandswechsel (Reduced Motion): kein Timer, kein aktiver
      // Bewegungszustand; die Pose kommt aus dem echten Runtime-Zustand.
      if (plan.durationMs === 0 && plan.repeat === 'once') {
        changed = true
        stats.played += 1
        accepted.push(Object.freeze({ eventId, class: eventClass, target, instant: true, startedAt: eventAt, durationMs: 0 }))
        continue
      }

      const record = {
        eventId,
        class: eventClass,
        target,
        role: raw.role || null,
        jobId: raw.jobId || null,
        text: raw.text || '',
        skillKey: raw.skillKey || null,
        motion: plan.motion,
        pose: plan.pose,
        whenState: plan.whenState,
        startedAt: eventAt,
        durationMs: plan.durationMs,
        repeat: plan.repeat,
        priority: plan.priority,
        fx: plan.fx,
        bubble: plan.bubble,
        cancelledAt: null,
        cancelReason: null,
        endedAt: null,
      }
      records.set(eventId, record)
      if (records.size > MAX_RECORDS) {
        for (const key of records.keys()) {
          if (!active.has(key)) { records.delete(key); break }
        }
      }
      active.set(eventId, record)
      if (plan.repeat === 'once' && Number.isFinite(plan.durationMs) && plan.durationMs > 0) {
        const delay = Math.max(0, record.startedAt + record.durationMs - now())
        const timer = setTimer(() => {
          if (active.get(eventId) !== record) return
          finishRecord(record, record.startedAt + record.durationMs)
          touch()
        }, delay)
        timers.set(eventId, timer)
      }
      changed = true
      stats.played += 1
      accepted.push(Object.freeze({ ...record }))
    }

    if (changed) touch()
    return accepted
  }

  // Neue Runtime-Wahrheit: bricht jede laufende Animation ab, deren Zustand
  // nicht mehr gilt. Aendert nie den Runtime-Zustand, nur die Anzeige.
  function reconcile(states, at = now()) {
    const read = (target) => {
      if (states instanceof Map) return states.get(target)
      if (states && typeof states === 'object') return states[target]
      return undefined
    }
    let changed = false
    for (const record of [...active.values()]) {
      if (!record.whenState) continue
      const state = read(record.target)
      if (state === undefined) changed = cancelRecord(record, 'state_missing', at) || changed
      else if (state !== record.whenState) changed = cancelRecord(record, 'state_changed', at) || changed
    }
    if (changed) touch()
    return changed
  }

  function setEnvironment(next = {}) {
    const merged = {
      reduced: next.reduced === undefined ? env.reduced : Boolean(next.reduced),
      lowPower: next.lowPower === undefined ? env.lowPower : Boolean(next.lowPower),
    }
    if (merged.reduced === env.reduced && merged.lowPower === env.lowPower) return
    const wasLow = env.lowPower
    env = merged
    let changed = false
    // Reduzierte Bewegung schaltet laufende Bewegung sofort ab; Zustand bleibt.
    if (env.reduced) {
      for (const record of [...active.values()]) {
        if (record.bubble) {
          // Text bleibt sichtbar, nur die Bewegung entfaellt.
          if (record.motion !== 'static') { record.motion = 'static'; changed = true }
          continue
        }
        if (record.motion === 'static') continue
        changed = cancelRecord(record, 'reduced_motion', now()) || changed
      }
    }
    if (env.lowPower && !wasLow) {
      for (const record of active.values()) {
        if (record.fx) { record.fx = null; changed = true }
      }
    }
    if (changed) touch()
  }

  function activeAt(at = now()) {
    if (prune(at)) touch()
    return snapshot.active
  }

  function visualFor(target, at = now()) {
    const list = [...active.values()].filter((record) => record.target === target && record.motion !== 'static')
    if (!list.length) return null
    const once = list.filter((record) => record.repeat === 'once')
    const pool = once.length ? once : list
    pool.sort((a, b) => b.priority - a.priority || b.startedAt - a.startedAt)
    const record = pool[0]
    const progress = record.repeat === 'once' && Number.isFinite(record.durationMs) && record.durationMs > 0
      ? Math.max(0, Math.min(1, (at - record.startedAt) / record.durationMs))
      : null
    return Object.freeze({
      eventId: record.eventId,
      class: record.class,
      target: record.target,
      motion: record.motion,
      pose: record.pose,
      priority: record.priority,
      startedAt: record.startedAt,
      durationMs: record.durationMs,
      repeat: record.repeat,
      fx: record.fx,
      progress,
    })
  }

  function cancel(eventId, reason = 'manual', at = now()) {
    const record = active.get(String(eventId))
    if (!record) return false
    cancelRecord(record, reason, at)
    touch()
    return true
  }

  function cancelTarget(target, reason = 'manual', at = now()) {
    let changed = false
    for (const record of [...active.values()]) {
      if (record.target === target) changed = cancelRecord(record, reason, at) || changed
    }
    if (changed) touch()
    return changed
  }

  function clear(reason = 'cleared', at = now()) {
    let changed = false
    for (const record of [...active.values()]) changed = cancelRecord(record, reason, at) || changed
    if (changed) touch()
    return changed
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') return () => {}
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }

  function dispose() {
    for (const record of [...active.values()]) cancelRecord(record, 'disposed', now())
    for (const timer of timers.values()) clearTimer(timer)
    timers.clear()
    active.clear()
    listeners.clear()
    version += 1
    snapshot = Object.freeze({ version, active: Object.freeze([]) })
  }

  return {
    get version() { return version },
    get environment() { return { ...env } },
    getSnapshot: () => snapshot,
    getStats: () => Object.freeze({ ...stats }),
    subscribe,
    ingest,
    reconcile,
    setEnvironment,
    activeAt,
    visualFor,
    getRecord: (eventId) => {
      const record = records.get(String(eventId))
      return record ? Object.freeze({ ...record }) : null
    },
    cancel,
    cancelTarget,
    clear,
    dispose,
  }
}
