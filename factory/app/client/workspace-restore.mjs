// Zuletzt gewähltes Projekt merken: gespeicherte ID nur übernehmen, wenn
// sie in der echten Liste existiert. Speicher wird injiziert (Tests ohne DOM).

export const WORKSPACE_KEY = 'factory.workspaceId'
const clean = (value) => (typeof value === 'string' ? value.trim() : '')

function defaultStorage() {
  try { return window.localStorage } catch { return null }
}

export function readSavedWorkspaceId(storage = defaultStorage()) {
  try { return clean(storage?.getItem(WORKSPACE_KEY)) } catch { return '' }
}

export function saveWorkspaceId(id, storage = defaultStorage()) {
  try {
    const value = clean(id)
    if (value) storage?.setItem(WORKSPACE_KEY, value)
    else storage?.removeItem(WORKSPACE_KEY)
    return true
  } catch { return false }
}

// Gültige Auswahl: gespeicherte ID, sonst default, sonst erster Eintrag.
export function resolveWorkspaceId({ savedId = '', workspaces = [], fallback = 'default' } = {}) {
  const ids = (Array.isArray(workspaces) ? workspaces : [])
    .map((entry) => clean(entry?.id)).filter(Boolean)
  const wanted = clean(savedId)
  if (wanted && (ids.length === 0 || ids.includes(wanted))) return wanted
  const fb = clean(fallback)
  if (fb && (ids.length === 0 || ids.includes(fb))) return fb
  return ids[0] || fb || 'default'
}
