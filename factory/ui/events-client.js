// Primaerer Live-Kanal ueber /api/events (SSE) mit /api/trace-Recovery,
// Deduplizierung, Reihenfolge, exponentiellem Backoff und Verbindungszustand
// (live / stale / reconnecting / offline).

// Der Server liefert flache Ereignisse (`{ id, t, type, ...data }`); hier wird
// nur die Mindestform erzwungen, damit ein kaputter Frame nicht als Event
// durchgeht. Keine Kopie in `payload`/`refs`: was der Producer schreibt, liest
// der Client direkt.
// Muss zu `EVENT_SCHEMA_VERSION` in `../lib/trace.mjs` passen; der Test in
// `events-pipeline.mjs` vergleicht beide Zahlen, damit sie nicht auseinanderlaufen.
export const EVENT_SCHEMA_VERSION = 1
export function normalizeEventEnvelope(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = Number(raw.id)
  if (!Number.isFinite(id) || id <= 0) return null
  return { ...raw, id, t: String(raw.t || ''), type: String(raw.type || 'unknown') }
}

export function createEventsClient({
  api,
  EventSourceCtor = globalThis.EventSource,
  onEvent,
  onConnectionChange,
  staleMs = 20000,
  baseBackoffMs = 1000,
  maxBackoffMs = 15000,
} = {}) {
  const seenIds = new Set()
  const seenOrder = []
  const MAX_SEEN = 2000

  let lastEventId = 0
  let source = null
  let stopped = true
  let reconnectAttempts = 0
  let reconnectTimer = null
  let staleTimer = null
  let recovering = false
  let flushingPending = false
  const pendingLive = new Map()
  let lastActivityAt = 0
  let connState = 'reconnecting'
  let connError = null
  // Ein neuerer Vertrag bleibt ein Befund: ein spaeterer Frame darf ihn nicht
  // still ueberschreiben.
  let contractMismatch = null
  // Der Server hat den Replay bei REPLAY_MAX gekappt. Der Stream ist gesund,
  // aber es fehlen Ereignisse; das bleibt sichtbar, bis das Nachladen das Ende
  // erreicht hat.
  let replayGap = null
  // Der Befund bleibt sichtbar, die Buchhaltung (Limit, letzte id) nicht: sie
  // sagt dem Benutzer nichts und steht im Log des Servers.
  const gapMessage = () => 'Der Verlauf ist noch unvollständig; ältere Ereignisse werden nachgeladen.'

  const setConnection = (nextState, error = null) => {
    if (connState === nextState && connError === error) return
    connState = nextState
    connError = error
    onConnectionChange?.({
      state: connState,
      error: connError,
      lastEventId,
      reconnectAttempts,
      lastActivityAt,
    })
  }

  const rememberId = (id) => {
    if (seenIds.has(id)) return false
    seenIds.add(id)
    seenOrder.push(id)
    while (seenOrder.length > MAX_SEEN) {
      const oldest = seenOrder.shift()
      if (oldest !== undefined) seenIds.delete(oldest)
    }
    return true
  }

  const deliverBatch = (list = [], { replay = false } = {}) => {
    // Der Vertragswiderspruch gilt fuer jeden Zustellweg, nicht nur fuer den
    // Stream: sonst liefert die HTTP-Recovery genau den Vertrag nach, den der
    // Client gerade abgelehnt hat.
    if (contractMismatch) return []
    const normalized = list
      .map(normalizeEventEnvelope)
      .filter(Boolean)
      .sort((a, b) => a.id - b.id)
    const delivered = []
    for (const ev of normalized) {
      if (!rememberId(ev.id)) continue
      if (ev.id > lastEventId) lastEventId = ev.id
      // Ein Nachladen ist keine neue Handlung. Das Feld bleibt additiv und
      // wird nicht in SQLite geschrieben; es gilt nur fuer diese Zustellung.
      const outbound = replay ? { ...ev, replay: true } : ev
      delivered.push(outbound)
      onEvent?.(outbound)
    }
    return delivered
  }

  const recoverSince = async (sinceId = lastEventId, limit = 200) => {
    if (recovering || typeof api !== 'function') return []
    recovering = true
    try {
      const query = sinceId > 0
        ? `/api/trace?since=${encodeURIComponent(String(sinceId))}&limit=${limit}`
        : `/api/trace?limit=${limit}`
      const data = await api(query)
      lastActivityAt = Date.now()
      // Ein leerer Batch ist der einzige sichere Beweis, dass ab `since` nichts
      // mehr fehlt. `length < limit` luegt bei einem vollen 2000er-Batch
      // (readEvents kappt jede Abfrage), der noch Tausende offen laesst.
      if (replayGap && (data?.events || []).length === 0) replayGap = null
      const delivered = deliverBatch(data?.events || [], { replay: true })
      // `live` gehoert dem Stream, nicht dem Nachladen: eine erfolgreiche
      // HTTP-Recovery beweist nicht, dass die Live-Verbindung steht. Sonst
      // meldet die Anzeige "Live", waehrend der EventSource tot ist und der
      // Reconnect noch laeuft.
      return delivered
    } catch (error) {
      // Ein fehlgeschlagenes Nachladen ist kein Urteil ueber den Stream: steht
      // die Verbindung, bleibt sie live und der Fehler wird nur gemeldet.
      if (!source || connState !== 'live') {
        setConnection(reconnectAttempts >= 2 ? 'offline' : 'stale', error?.message || 'Verlauf nicht erreichbar')
      }
      throw error
    } finally {
      recovering = false
      if (pendingLive.size && !flushingPending) void flushPendingLive()
    }
  }

  const armStaleWatch = () => {
    if (staleTimer) clearInterval(staleTimer)
    staleTimer = setInterval(() => {
      if (stopped) return
      if (connState === 'live' && lastActivityAt > 0 && Date.now() - lastActivityAt > staleMs) {
        setConnection('stale', 'Keine Live-Ereignisse seit ' + Math.round(staleMs / 1000) + 's')
      }
    }, Math.min(5000, Math.max(1000, Math.round(staleMs / 3))))
  }

  const scheduleReconnect = (reason) => {
    if (stopped || reconnectTimer) return
    reconnectAttempts += 1
    setConnection(reconnectAttempts >= 3 ? 'offline' : 'reconnecting', reason || 'Stream getrennt')
    const delay = Math.min(maxBackoffMs, baseBackoffMs * (2 ** Math.min(reconnectAttempts - 1, 4)))
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      if (!stopped) connectStream()
    }, delay)
  }

  const flushPendingLive = async () => {
    if (flushingPending || stopped) return
    flushingPending = true
    try {
      while (!stopped && pendingLive.size) {
        for (const id of pendingLive.keys()) {
          if (id <= lastEventId || seenIds.has(id)) pendingLive.delete(id)
        }
        if (!pendingLive.size) break
        const nextId = Math.min(...pendingLive.keys())
        if (lastEventId === 0 || nextId === lastEventId + 1) {
          const next = pendingLive.get(nextId)
          pendingLive.delete(nextId)
          deliverBatch([next])
          continue
        }
        // Spaetere Events bleiben gepuffert, bis die fehlenden IDs aus SQLite
        // nachgeladen wurden. Die UI sieht niemals 5 vor 4.
        const before = lastEventId
        try {
          await recoverSince(lastEventId, Math.max(200, nextId - lastEventId))
        } catch {
          break
        }
        if (lastEventId === before) break
      }
    } finally {
      flushingPending = false
    }
  }

  const handleStreamEvent = (raw) => {
    if (stopped || contractMismatch) return
    lastActivityAt = Date.now()
    reconnectAttempts = 0
    // Solange der gekappte Rueckstand nicht nachgeladen ist, ist "Live" eine
    // halbe Wahrheit: neue Ereignisse kommen an, die alten fehlen noch.
    if (replayGap) setConnection('stale', gapMessage(replayGap))
    else setConnection('live', null)
    // Roh puffern, normalisieren erst in `deliverBatch`: eine Normalisierung
    // pro Ereignis, nicht zwei hintereinander.
    const id = Number(raw?.id)
    if (!Number.isFinite(id) || id <= 0) return
    if (id <= lastEventId || seenIds.has(id)) return
    if (pendingLive.size >= MAX_SEEN) {
      setConnection('stale', 'Zu viele Ereignisse auf einmal; der Rückstand wird nachgeladen.')
      return
    }
    pendingLive.set(id, raw)
    void flushPendingLive()
  }

  const connectStream = () => {
    if (stopped) return
    if (typeof EventSourceCtor !== 'function') {
      setConnection('stale', 'Der Browser hält keine Live-Verbindung; die Ansicht lädt in Abständen.')
      return
    }
    if (source) {
      // Aufraeumen: ein bereits geschlossener Stream ist kein Fehler.
      try { source.close() } catch {}
      source = null
    }
    const url = lastEventId > 0
      ? `/api/events?since=${encodeURIComponent(String(lastEventId))}`
      : '/api/events'
    const es = new EventSourceCtor(url)
    source = es
    es.addEventListener('ready', (msg) => {
      if (stopped || source !== es) return
      lastActivityAt = Date.now()
      let version = EVENT_SCHEMA_VERSION
      try {
        version = Number(JSON.parse(msg?.data || '{}').schemaVersion || EVENT_SCHEMA_VERSION)
      // Bestand: ein kaputter ready-Frame faellt auf die aktuelle Schema-Version.
      } catch {}
      if (version > EVENT_SCHEMA_VERSION) {
        // Der Server spricht einen neueren Vertrag. Raten waere schlimmer als
        // es zu sagen: der Stream bleibt offen, die Anzeige nennt den Grund,
        // und spaetere Frames heben den Befund nicht auf.
        contractMismatch = `Diese Ansicht ist älter als der Ereignisstrom (v${version} statt v${EVENT_SCHEMA_VERSION}).`
        setConnection('stale', contractMismatch)
        return
      }
      contractMismatch = null
      reconnectAttempts = 0
      // Ein neuer Stream kuendigt einen weiterhin bestehenden Schnitt selbst
      // wieder an (`truncated`). Ohne diesen Reset bliebe ein alter Befund
      // nach einem Reconnect fuer immer stehen, obwohl der neue Replay den
      // Rest laengst geliefert hat — und der Poll wuerde nie wieder laufen.
      replayGap = null
      // Einziger Eigentuemer von `live`: ein Frame des Streams. Verpasste
      // Ereignisse liefert der Server ueber `?since=` selbst nach; Luecken
      // jenseits des Replay-Fensters schliesst `flushPendingLive`.
      setConnection('live', null)
    })
    es.onmessage = (msg) => {
      if (stopped || source !== es) return
      try {
        handleStreamEvent(JSON.parse(msg.data))
      } catch (error) {
        // Ein unlesbares Event wird verworfen; den Rueckstand holt der Client
        // ueber `since` nach. Der Grund bleibt lesbar, der Ablauf unveraendert.
        console.warn('events-client: unlesbares Event verworfen', String(msg?.data ?? '').slice(0, 200), error)
      }
    }
    // Der Server schickt alle 15 s einen benannten Herzschlag. Er ist der
    // einzige Beweis, dass ein ruhiger Stream noch lebt — die Abwesenheit von
    // Ereignissen ist keiner.
    es.addEventListener('heartbeat', () => {
      // Ein Herzschlag einer beendeten oder ersetzten Verbindung ist kein
      // Lebenszeichen der aktuellen.
      if (stopped || source !== es) return
      lastActivityAt = Date.now()
      if (connState === 'stale' && !contractMismatch && !replayGap) setConnection('live', null)
    })
    // Der Server sagt, wenn das Replay seinen Deckel erreicht hat. Ohne diesen
    // Frame sieht der Client nur "Stream offen" und merkt nie, dass zwischen
    // letzter bekannter und erster neuer ID Ereignisse fehlen.
    es.addEventListener('truncated', (msg) => {
      // Ein Vertragswiderspruch ist der staerkere Befund; er darf nicht von
      // einer Replay-Meldung ueberschrieben werden.
      if (stopped || source !== es || contractMismatch) return
      let info = {}
      // Bestand: ein kaputter truncated-Frame faellt auf die letzten bekannten Grenzen.
      try { info = JSON.parse(msg?.data || '{}') } catch {}
      replayGap = { limit: Number(info.limit) || 0, lastId: Number(info.lastId) || lastEventId }
      setConnection('stale', gapMessage(replayGap))
    })
    es.onerror = () => {
      if (source === es) {
        // Aufraeumen: der Stream wird nach einem Fehler geschlossen und neu verbunden.
        try { es.close() } catch {}
        source = null
      }
      scheduleReconnect('Event-Stream unterbrochen')
    }
  }

  const start = async () => {
    stopped = false
    setConnection('reconnecting', null)
    armStaleWatch()
    try {
      await recoverSince(0, 120)
    // Aufraeumen: der Rueckstand wird best-effort geholt; der Stream startet danach ohnehin.
    } catch {}
    connectStream()
  }

  const stop = () => {
    stopped = true
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null }
    if (staleTimer) { clearInterval(staleTimer); staleTimer = null }
    if (source) {
      // Aufraeumen: ein bereits geschlossener Stream ist kein Fehler.
      try { source.close() } catch {}
      source = null
    }
    // Ein gestoppter Client ist nicht live; der Badge soll das sagen, statt
    // den letzten Zustand einzufrieren.
    setConnection('offline', 'beendet')
  }

  return {
    start,
    stop,
    recoverSince,
    getLastEventId: () => lastEventId,
    getState: () => ({ state: connState, error: connError, lastEventId, reconnectAttempts, truncated: replayGap }),
  }
}
