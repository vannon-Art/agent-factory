// Browser-Event-Client fuer /api/events und /api/trace.
// Der Client fuehrt die Vertragsversion getrennt vom Server, weil der Browser
// keine Server-Lib importieren kann; events-pipeline.mjs prueft die Gleichheit.
// Replay und Live teilen die Envelope-Form und werden ueber `id` dedupliziert.
export const EVENT_SCHEMA_VERSION = 1

// Der Server kappt eine Trace-Abfrage auf 2000 Zeilen (lib/trace.mjs). Ein
// voller Batch dieser Groesse beweist das Ende eines Rueckstands nicht.
const SERVER_TRACE_BATCH = 2000
const DEFAULT_STALE_MS = 45000
const DEFAULT_BASE_BACKOFF_MS = 1000
const DEFAULT_MAX_BACKOFF_MS = 30000
const MAX_RECONNECT_ATTEMPTS = 3

export function normalizeEventEnvelope(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = Number(raw.id)
  if (!Number.isFinite(id) || id <= 0) return null
  if (typeof raw.type !== 'string' || !raw.type) return null
  // Die Form bleibt flach: payload/refs/schemaVersion gehoeren nicht in ein
  // Ereignis (schemaVersion steht im ready-Frame der Verbindung).
  const { payload: _payload, refs: _refs, schemaVersion: _schemaVersion, ...rest } = raw
  return { ...rest, id }
}

function parseFrame(event) {
  try {
    return JSON.parse(event?.data)
  } catch {
    // Ein kaputter Frame ist kein Ereignis; der naechste Frame darf weiterlaufen.
    return null
  }
}

async function defaultApi(url) {
  const response = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

export function createEventsClient(options = {}) {
  const EventSourceCtor = options.EventSourceCtor
    || (typeof EventSource !== 'undefined' ? EventSource : null)
  const api = options.api || defaultApi
  const baseUrl = options.url || '/api/events'
  const staleMs = Number.isFinite(options.staleMs) ? options.staleMs : DEFAULT_STALE_MS
  const baseBackoffMs = Number.isFinite(options.baseBackoffMs) ? options.baseBackoffMs : DEFAULT_BASE_BACKOFF_MS
  const maxBackoffMs = Number.isFinite(options.maxBackoffMs) ? options.maxBackoffMs : DEFAULT_MAX_BACKOFF_MS
  const onEvent = typeof options.onEvent === 'function' ? options.onEvent : () => {}
  const onConnectionChange = typeof options.onConnectionChange === 'function' ? options.onConnectionChange : () => {}

  let conn = 'offline'
  let error = null
  let truncated = null
  let lastId = 0
  let source = null
  let stopped = false
  let ready = false
  let contractMismatch = false
  let reconnectAttempts = 0
  let staleTimer = null
  let reconnectTimer = null
  let draining = false
  const seen = new Set()
  const pending = new Map()

  const getState = () => ({
    state: conn,
    error,
    truncated: truncated ? { ...truncated } : null,
    lastId,
    schemaVersion: EVENT_SCHEMA_VERSION,
  })

  function notify() {
    try {
      onConnectionChange(getState())
    } catch {
      // Ein defekter Zuhoerer darf den Event-Client nicht anhalten.
    }
  }

  function setConn(next, nextError = error) {
    const changed = conn !== next || error !== nextError
    conn = next
    error = nextError
    if (changed) notify()
  }

  function clearStaleTimer() {
    if (staleTimer) { clearTimeout(staleTimer); staleTimer = null }
  }

  function clearReconnectTimer() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null }
  }

  function armStaleTimer() {
    clearStaleTimer()
    if (!(staleMs > 0) || stopped || !ready || contractMismatch) return
    staleTimer = setTimeout(() => {
      staleTimer = null
      if (stopped || !ready || contractMismatch) return
      if (conn === 'live') setConn('stale', 'kein Lebenszeichen vom Stream')
    }, staleMs)
    if (typeof staleTimer.unref === 'function') staleTimer.unref()
  }

  function markAlive() {
    armStaleTimer()
    if (conn === 'stale' && !truncated && !contractMismatch) setConn('live', null)
  }

  function deliverOne(ev) {
    if (!ev || seen.has(ev.id)) return false
    seen.add(ev.id)
    if (ev.id > lastId) lastId = ev.id
    onEvent(ev)
    return true
  }

  function deliverBatch(rawEvents) {
    const list = rawEvents
      .map(normalizeEventEnvelope)
      .filter(Boolean)
      .filter((ev) => !seen.has(ev.id))
      .sort((a, b) => a.id - b.id)
    const delivered = []
    for (const ev of list) {
      if (deliverOne(ev)) delivered.push(ev)
    }
    return delivered
  }

  async function fetchTrace(from, requestedLimit, { clearTruncated = false } = {}) {
    if (contractMismatch || stopped) return []
    const limit = Math.max(1, Number(requestedLimit) || 5000)
    const since = Math.max(0, Number(from) || 0)
    let data
    try {
      data = await api(`/api/trace?since=${since}&limit=${limit}`)
    } catch (caught) {
      if (!stopped) setConn(conn, String(caught?.message || caught))
      return []
    }
    if (contractMismatch || stopped) return []
    const rawEvents = Array.isArray(data?.events) ? data.events : []
    const delivered = deliverBatch(rawEvents)
    if (rawEvents.length) markAlive()
    if (clearTruncated && truncated) {
      const effectiveLimit = Math.min(limit, SERVER_TRACE_BATCH)
      if (rawEvents.length < effectiveLimit) {
        truncated = null
        if (ready && source && !contractMismatch && conn === 'stale') {
          conn = 'live'
          error = null
        }
        notify()
      }
    }
    return delivered
  }

  function closeSource() {
    if (!source) return
    const current = source
    source = null
    try { current.close() } catch { /* Aufraeumen: geschlossene Quelle ist kein Fehler */ }
  }

  function openStream() {
    if (stopped) return
    if (!EventSourceCtor) {
      ready = false
      setConn('offline', 'EventSource ist nicht verfuegbar')
      return
    }
    closeSource()
    const url = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}since=${lastId}`
    const current = new EventSourceCtor(url)
    source = current
    const guard = (handler) => (event) => {
      if (stopped || source !== current) return
      handler(event)
    }
    current.addEventListener('ready', guard(onReady))
    current.addEventListener('message', guard(onMessage))
    current.addEventListener('truncated', guard(onTruncated))
    current.addEventListener('heartbeat', guard(onHeartbeat))
    current.addEventListener('error', guard(onError))
  }

  function onReady(event) {
    const data = parseFrame(event)
    const version = Number(data?.schemaVersion)
    if (Number.isFinite(version) && version !== EVENT_SCHEMA_VERSION) {
      contractMismatch = true
      ready = false
      clearStaleTimer()
      truncated = null
      conn = 'stale'
      error = `Server-Vertrag v${version} wird nicht unterstuetzt (Client v${EVENT_SCHEMA_VERSION})`
      notify()
      return
    }
    contractMismatch = false
    ready = true
    reconnectAttempts = 0
    truncated = null
    error = null
    conn = 'live'
    armStaleTimer()
    notify()
  }

  async function drainPending() {
    if (draining) return
    draining = true
    try {
      while (!stopped && !contractMismatch) {
        while (pending.has(lastId + 1)) {
          const next = pending.get(lastId + 1)
          pending.delete(lastId + 1)
          deliverOne(next)
        }
        const waiting = [...pending.keys()].filter((id) => id > lastId)
        if (!waiting.length) break
        const before = lastId
        await fetchTrace(lastId, 5000, { clearTruncated: false })
        if (lastId === before && !pending.has(lastId + 1)) break
      }
    } finally {
      draining = false
    }
  }

  function onMessage(event) {
    if (contractMismatch) return
    const ev = normalizeEventEnvelope(parseFrame(event))
    if (!ev) return
    markAlive()
    if (seen.has(ev.id) || pending.has(ev.id)) return
    if (ev.id <= lastId) return
    pending.set(ev.id, ev)
    void drainPending()
  }

  function onTruncated(event) {
    if (contractMismatch || stopped) return
    const data = parseFrame(event) || {}
    const limit = Number(data.limit)
    const cursor = Number(data.lastId)
    truncated = {
      limit: Number.isFinite(limit) ? limit : null,
      lastId: Number.isFinite(cursor) ? cursor : null,
    }
    error = null
    setConn('stale', null)
  }

  function onHeartbeat() {
    if (contractMismatch || stopped) return
    markAlive()
  }

  function onError() {
    if (stopped) return
    clearStaleTimer()
    ready = false
    closeSource()
    reconnectAttempts += 1
    if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      clearReconnectTimer()
      setConn('offline', 'Stream nach drei Fehlversuchen nicht erreichbar')
      return
    }
    setConn('reconnecting', null)
    const delay = Math.min(maxBackoffMs, baseBackoffMs * (2 ** (reconnectAttempts - 1)))
    clearReconnectTimer()
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      if (!stopped) openStream()
    }, delay)
    if (typeof reconnectTimer.unref === 'function') reconnectTimer.unref()
  }

  async function start() {
    stopped = false
    ready = false
    contractMismatch = false
    reconnectAttempts = 0
    clearStaleTimer()
    clearReconnectTimer()
    closeSource()
    setConn('connecting', null)
    await fetchTrace(lastId, SERVER_TRACE_BATCH, { clearTruncated: false })
    if (stopped) return
    openStream()
  }

  async function recoverSince(since = null, limit = 5000) {
    if (contractMismatch || stopped) return []
    const from = since === null || since === undefined ? lastId : since
    return fetchTrace(from, limit, { clearTruncated: true })
  }

  function stop() {
    stopped = true
    ready = false
    clearStaleTimer()
    clearReconnectTimer()
    closeSource()
    pending.clear()
    setConn('offline', null)
  }

  return { start, stop, recoverSince, getState }
}
