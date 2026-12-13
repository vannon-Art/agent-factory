// Praesentationsformatierung der UI. Keine API, kein Zustand: nur stabile
// Umrechnungen, die auch der Graph und die Drawer gemeinsam verwenden.
import { esc } from '/ui/core.js'
import { accentFor, portraitSrc } from '/ui/cast.js'

const pad = (n) => String(n).padStart(2, '0')

export const clock = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) }

export const fmtTime = (iso) => {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds())
}

// Archivdaten sind Kalenderdaten, keine Uhrzeiten. Ein nur relativer
// "noch 23 Tage"-Hinweis versteckt, wann tatsaechlich archiviert wurde.
export const fmtDate = (iso) => {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? String(iso) : `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`
}

// Eine Quelle fuer die Archivzeile. `compact` ist die schmale Session-Zeile
// (Archiv + Tage), der Default die Chronik mit ausgeschriebenem Loeschdatum.
// Die beiden Varianten bleiben absichtlich textgleich zu ihren bisherigen
// Darstellungen; nur die Formatierung liegt nicht mehr doppelt im UI.
export function fmtArchive(session = {}, { compact = false } = {}) {
  const archivedAt = session.archivedAt
  const expiresAt = compact ? session.purgeAfter : (session.expiresAt || session.purgeAfter)
  if (compact) {
    const days = session.daysLeft ?? 0
    return `Archiv ${archivedAt ? fmtDate(archivedAt) : '?'} · ${expiresAt ? `${days} T` : 'ohne Frist'}`
  }
  const archived = archivedAt ? `Archiviert ${fmtDate(archivedAt)}` : 'Archivdatum unbekannt'
  const expires = expiresAt ? `löscht ${fmtDate(expiresAt)}` : 'keine Löschfrist'
  const days = expiresAt && Number.isFinite(Number(session.daysLeft)) ? `${session.daysLeft} T` : ''
  return `${archived} · ${expires}${days ? ` · ${days}` : ''}`
}

export const fmtNum = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n || 0))

// Interne Kennungen bleiben intern. Eine Quelle, ein Prüfverdikt und ein
// Freigabezustand werden hier einmal uebersetzt, damit keine Anzeige den
// Rohwert aus der Datenbank zeigt. Unbekannte Werte bleiben lesbar statt leer.
const SOURCE_WORDS = { data: 'gespeichert', process: 'Umgebung', secret: 'Geheimnis' }
export const sourceLabel = (source) => SOURCE_WORDS[String(source || '')] || (source ? String(source) : '—')

const VERDICT_WORDS = { valid: 'gültig', invalid: 'ungültig', unknown: 'unklar', error: 'nicht prüfbar' }
export const verdictLabel = (verdict) => VERDICT_WORDS[String(verdict || '')] || 'unklar'

export function elapsed(iso) {
  if (!iso) return ''
  const ms = Date.now() - new Date(iso).getTime()
  if (!Number.isFinite(ms) || ms < 0) return ''
  const s = Math.floor(ms / 1000)
  if (s < 60) return s + 's'
  const m = Math.floor(s / 60)
  if (m < 60) return m + 'm'
  return Math.floor(m / 60) + 'h'
}

export function duration(job) {
  if (!job.finishedAt) return elapsed(job.createdAt)
  const ms = new Date(job.finishedAt).getTime() - new Date(job.createdAt).getTime()
  if (!Number.isFinite(ms) || ms < 0) return ''
  return ms < 1000 ? Math.round(ms) + 'ms' : Math.round(ms / 1000) + 's'
}

// Ein Gesicht statt Initialen. Der Ring traegt die Identitaetsfarbe der Rolle,
// das Bild kommt aus dem Charakterblatt; ohne Bild bleibt der Alt-Text die
// Rolle, damit die Zeile nicht leer wird.
export function avatar(name, size = 22) {
  const key = String(name ?? '')
  const ring = accentFor(key)
  return '<span class="avatar' + (size < 22 ? ' sm' : '') +
    '" style="--ring:' + ring + ';width:' + size + 'px;height:' + size + 'px" title="' + esc(key) + '">' +
    '<img src="' + portraitSrc(key) + '" alt="" width="' + size + '" height="' + size + '" loading="lazy" decoding="async">' +
    '</span>'
}
