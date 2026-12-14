// Ein Daemon auf einem festen Port ist erst dann der eigene, wenn er die
// eigene PID meldet. Vorher galt jede 200 auf `/api/health` als Beweis: ein
// fremder Prozess auf 7806 oder 7814 wurde fuer den eigenen Daemon gehalten,
// die HTTP-Pruefungen liefen gruen und jeder Job starb mit
// "Provider nicht erreichbar (netz)", weil der fremde Daemon auf einen toten
// Stub zeigte. Der eigene Stub sah null Aufrufe. Der Fehler stand als
// Umgebungsbefund im Bericht und gehoerte niemandem.
//
// Zwei Aussagen, zwei Funktionen, kein Retry um echte Fehler herum:
// `portHold` belegt, dass der Port vor dem Start frei ist; `assureOwnDaemon`
// vergleicht die PID aus `/api/health` mit dem gestarteten Kind.
import net from 'node:net'

export const describeHealth = (health) =>
  health ? `pid=${health.pid ?? '?'} port=${health.port ?? '?'} db=${health.db ?? '?'}` : 'keine Antwort'

// Belegt den Port probeweise. `null` heisst frei; sonst steht im Text, wer
// den Port haelt (Adresse, Fehlercode). Der Socket wird sofort wieder
// geschlossen, damit der Daemon binden kann.
export function portHold(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const server = net.createServer()
    const done = (text) => {
      server.removeAllListeners()
      if (server.listening) server.close(() => resolve(text))
      else resolve(text)
    }
    server.once('error', (error) => resolve(`Port ${host}:${port} ist belegt (${error.code || error.message})`))
    server.once('listening', () => done(null))
    server.listen(port, host)
  })
}

export async function healthOf(base) {
  const response = await fetch(`${base}/api/health`)
  if (!response.ok) throw new Error(`/api/health auf ${base} -> HTTP ${response.status}`)
  return response.json()
}

// Wartet auf den eigenen Daemon. Antwortet ein anderer PID, wartet die
// Funktion nicht weiter: Warten macht einen fremden Prozess nicht zum eigenen.
// Der Grund nennt Port, fremde PID, Datenbank und die erwartete PID.
export async function assureOwnDaemon(base, pid, { attempts = 1, waitMs = 100 } = {}) {
  let last = null
  for (let i = 0; i < attempts; i += 1) {
    try {
      const health = await healthOf(base)
      last = health
      if (health.ok === true && health.pid === pid) return { ok: true, health }
      if (Number.isInteger(health.pid) && health.pid !== pid) {
        const port = new URL(base).port
        return {
          ok: false,
          health,
          foreign: true,
          reason: `Port ${port} gehoert einem fremden Daemon (${describeHealth(health)}), der eigene Kindprozess hat PID ${pid}`,
        }
      }
    // Testaufbau: Fehler absichtlich ignoriert
    } catch {}
    if (i + 1 < attempts) await new Promise((resolve) => setTimeout(resolve, waitMs))
  }
  return {
    ok: false,
    health: last,
    foreign: false,
    reason: `eigener Daemon (PID ${pid}) antwortet nicht auf ${base}/api/health${last ? ` (zuletzt ${describeHealth(last)})` : ''}`,
  }
}
