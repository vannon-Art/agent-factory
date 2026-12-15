// Transport des Daemons: JSON-Antwort, Body-Lesen mit Deckel und die
// Zuordnung Fehlercode -> HTTP-Status. Reine HTTP-Regeln, kein Domaenenwissen,
// kein Zustand — damit server.mjs Routen bleibt und nicht Leitung.

export const json = (res, code, data) => {
  const body = JSON.stringify(data)
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(body)
}

export const BODY_MAX = 1_000_000
// Ein abgerissener Upload hinterlaesst eine tote Keep-Alive-Verbindung: der
// Client bekommt seinen 413, die naechste Anfrage auf demselben Socket aber
// ECONNRESET. Deshalb wird der Rest verworfen statt den Stream zu killen —
// aber nicht unbegrenzt, sonst waere der Drain selbst ein Angriff.
export const BODY_DRAIN_MAX = 16_000_000

export function bodyOf(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let settled = false
    const fail = (error) => {
      if (settled) return
      settled = true
      reject(error)
    }
    req.on('data', (chunk) => {
      size += chunk.length
      if (settled) {
        if (size > BODY_DRAIN_MAX) req.destroy()
        return
      }
      if (size > BODY_MAX) {
        fail(Object.assign(new Error('Body zu gross'), { code: 'too_large' }))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (settled) return
      settled = true
      if (!chunks.length) return resolve({})
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(Object.assign(new Error('JSON ungueltig'), { code: 'bad_request' }))
      }
    })
    req.on('error', (error) => fail(Object.assign(new Error('Body nicht lesbar: ' + error.message), { code: 'bad_request' })))
  })
}

// Fehlercode -> HTTP-Status. Ein unbekannter Code bleibt 500: lieber ein
// ehrlicher Serverfehler als ein geratener 4xx, der einen Bug verdeckt.
const STATUS_BY_CODE = {
  bad_request: 400, invalid_mission: 400, invalid_release: 400, session_required: 400,
  // Zu grosser Body ist kein Serverfehler. Ohne diesen Eintrag meldete der
  // Daemon 500, obwohl der Client die Grenze gerissen hat.
  too_large: 413,
  // Eine veraltete Mission-Revision ist ein Client-Konflikt, kein Serverfehler:
  // sonst sehen LLM-Clients 500 und retryen einen Job, der nie gueltig war.
  stale_revision: 409,
  session_closed: 409, forbidden: 403, not_found: 404, conflict: 409, release_blocked: 409,
  unknown_role: 404, job_terminal: 409, cancelled: 409,
  // Katalog und Battle sind Nutzungsfehler, keine Serverfehler. Ohne diese
  // Zuordnung sieht der Nutzer beim Klick auf "Freigeben" einen 500er.
  catalog_unanswered: 400, catalog_invalid: 400, catalog_not_approved: 409,
  battle_invalid: 400, battle_not_cleared: 409, battle_vetoed: 409, battle_rejected: 409,
  // Patches: Nutzung verweigert (409), Konflikt/Lock/veralteter Plan (409),
  // kaputter Pfad oder Bundle (400).
  patch_disabled: 409, patch_conflict: 409, stale_plan: 409, patch_locked: 409,
  patch_failed: 409, path_blocked: 400, patch_invalid: 400,
  // GitHub-Konnektor: fehlende Konfiguration ist ein Nutzungsfehler, ein
  // abgelehnter Token ein Auth-Fehler, ein GitHub-Ausfall ein Gateway-Fehler.
  github_not_configured: 409, github_unauthorized: 401, github_rate_limited: 429, github_error: 502,
  // Zu wenig Coins ist ein Nutzungsfehler (402), kein Serverfehler: ohne
  // diese Zuordnung meldete der Gacha-Zug einen 500er beim Leerziehen.
  coins_insufficient: 402,
  habit_consent_required: 400,
  habit_unverified_evidence: 422,
}

export function statusFor(error) {
  return STATUS_BY_CODE[error?.code] || 500
}
