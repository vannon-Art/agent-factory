// Reine Workspace-Helfer der UI: Liste saeubern, Auswahl normalisieren,
// Query-Parameter bauen und Fehler ehrlich benennen. Kein DOM, keine erfundenen
// Daten; Host-Pfade aus der API gelangen nie in den UI-Zustand.

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')

// Nur gueltige, eindeutige Eintraege; Default steht vorn, danach nach ID.
export function parseWorkspaces(payload) {
  const source = payload && typeof payload === 'object' && !Array.isArray(payload) && Array.isArray(payload.workspaces)
    ? payload.workspaces
    : []
  const seen = new Set()
  const entries = []
  for (const raw of source) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const id = cleanText(raw.id)
    if (!id || seen.has(id)) continue
    seen.add(id)
    const entry = {
      id,
      label: cleanText(raw.label) || id,
      readOnly: raw.readOnly === true,
      available: raw.available === true,
      source: cleanText(raw.source) || null,
      managed: raw.managed === true,
    }
    const location = safeLocation(raw.location)
    if (location) entry.location = location
    entries.push(entry)
  }
  const rank = (entry) => (entry.id === 'default' ? 0 : 1)
  return entries.sort((a, b) => (rank(a) - rank(b)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

// Nur relative Anzeige-Pfade fuer den Nutzer; Host-Pfade oder Ausbrueche
// gelangen nie in den UI-Zustand.
function safeLocation(value) {
  const text = cleanText(value).replace(/\\/g, '/')
  if (!text || text.startsWith('/') || text.includes(':') || text.includes('\0')) return ''
  const parts = text.split('/')
  if (parts.some((part) => !part || part === '.' || part === '..')) return ''
  return parts.join('/')
}

// Name fuer einen neuen verwalteten Workspace: gleiche Regel wie die Registry.
export function workspaceNameError(name) {
  const clean = cleanText(name)
  if (!clean) return 'Name fehlt.'
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(clean)) {
    return 'Name: Buchstabe oder Zahl zuerst, dann nur Buchstaben, Zahlen, _ oder -, max. 64 Zeichen.'
  }
  return ''
}

// Behaelt die Auswahl nur, wenn sie existiert; sonst Default, sonst erste ID.
export function normalizeWorkspaceSelection(workspaces, currentId) {
  const list = Array.isArray(workspaces) ? workspaces : []
  const candidates = list
    .map((entry) => (entry && typeof entry === 'object' ? cleanText(entry.id) : ''))
    .filter(Boolean)
  const current = cleanText(currentId)
  if (current && candidates.includes(current)) return current
  if (candidates.includes('default')) return 'default'
  return candidates[0] || ''
}

// Schuetzt vor veralteten Antworten: nur der zuletzt begonnene Lauf gilt.
export function createLatestGuard() {
  let latest = 0
  return {
    begin() { latest += 1; return latest },
    isCurrent(token) { return token === latest },
  }
}

// Haengt den Workspace nur bei nicht-leerer ID an; bestehende Query bleibt.
export function withWorkspaceQuery(path, workspaceId) {
  const base = String(path ?? '')
  const id = cleanText(workspaceId)
  if (!id) return base
  const separator = base.includes('?') ? '&' : '?'
  return `${base}${separator}workspace=${encodeURIComponent(id)}`
}

const STATUS_BY_CODE = Object.freeze({
  bad_request: 400,
  confirm_writable_required: 400,
  unknown_workspace: 400,
  workspace_path_invalid: 400,
  workspace_path_protected: 400,
  workspaces_unavailable: 400,
  unauthorized: 401,
  workspace_missing: 404,
  workspace_exists: 409,
  workspace_path_duplicate: 409,
  workspace_nested: 409,
  workspace_limit: 409,
  workspace_protected: 409,
  workspace_busy: 409,
  workspace_read_only: 409,
  workspace_unavailable: 409,
})

// Ehrliche Meldung mit Code und Status; niemals ein Erfolg, nie ein Token.
export function workspaceErrorMessage(error) {
  const source = error && typeof error === 'object' ? error : { message: typeof error === 'string' ? error : '' }
  const code = cleanText(source.code)
  const status = Number.isInteger(source.status) ? source.status : (code ? STATUS_BY_CODE[code] ?? null : null)
  const detail = (typeof source.message === 'string' ? source.message.trim() : '').slice(0, 300)
  const suffix = detail ? `: ${detail}` : '.'
  if (code === 'unauthorized' || status === 401) {
    return `Nicht autorisiert (${status ?? 401} unauthorized): Token fehlt oder ist ungueltig.`
  }
  if (code === 'unknown_workspace') {
    return `Workspace unbekannt (${status ?? 400} unknown_workspace)${suffix}`
  }
  if (code === 'workspace_read_only') {
    return `Workspace ist schreibgeschuetzt (${status ?? 409} workspace_read_only)${suffix}`
  }
  if (code === 'workspace_busy') {
    return `Workspace hat aktive Jobs (${status ?? 409} workspace_busy)${suffix}`
  }
  if (code === 'workspace_missing') {
    return `Workspace fehlt (${status ?? 404} workspace_missing)${suffix}`
  }
  if (!code && status === null) {
    return `Netzwerkfehler: Server nicht erreichbar${detail ? ` (${detail})` : ''}.`
  }
  const shownStatus = status ?? 'unbekannt'
  const shownCode = code || 'unbekannt'
  return `Fehler (${shownStatus} ${shownCode})${suffix}`
}
