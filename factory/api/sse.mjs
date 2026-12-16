// SSE-Strom aus dem Event-Log: erst Replay ab `after`, dann live. Die
// subscriberseite wird VOR dem Replay registriert und danach dedupliziert,
// damit kein Ereignis zwischen Liste und Abo verloren geht. Jeder Frame
// traegt `id: <seq>`; die UI erkennt Luecken selbst.
import { HttpError } from './http.mjs'

export function parseAfter(value) {
  if (value === undefined || value === null || value === '') return 0
  if (!/^\d+$/.test(String(value))) {
    throw new HttpError(400, 'after muss eine ganze Zahl >= 0 sein', 'bad_request')
  }
  const after = Number(value)
  if (!Number.isSafeInteger(after)) throw new HttpError(400, 'after ist zu gross', 'bad_request')
  return after
}

export function writeSseEvent(res, event) {
  res.write(`id: ${event.seq}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
}

export function openSse({ req, res, eventLog, after = 0, pingMs = 15000 }) {
  // Ein after hinter der letzten Sequenz wuerde jeden kuenftigen Frame still
  // verwerfen; lieber ehrlich 400 als ein tauber Strom.
  const last = eventLog.lastSeq()
  if (after > last) {
    throw new HttpError(400, `after (${after}) liegt hinter der letzten Sequenz (${last})`, 'bad_request')
  }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  res.flushHeaders?.()
  let lastSent = after
  let live = false
  let closed = false
  const buffered = []
  const send = (event) => {
    if (event.seq <= lastSent) return
    lastSent = event.seq
    writeSseEvent(res, event)
  }
  const unsubscribe = eventLog.subscribe((event) => {
    if (closed) return
    if (live) send(event)
    else buffered.push(event)
  })
  for (const event of eventLog.list({ after })) send(event)
  for (const event of buffered) send(event)
  buffered.length = 0
  live = true
  const ping = setInterval(() => {
    if (!closed) res.write(': ping\n\n')
  }, pingMs)
  ping.unref?.()
  const cleanup = () => {
    if (closed) return
    closed = true
    clearInterval(ping)
    unsubscribe()
  }
  req.on('close', cleanup)
  res.on('close', cleanup)
  res.on('error', cleanup)
  res.write(': verbunden\n\n')
  return cleanup
}
