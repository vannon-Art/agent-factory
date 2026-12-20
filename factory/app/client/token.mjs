// Token-Zugriff der UI: nur localStorage oder Query-Parameter, der Wert selbst
// wird nie angezeigt oder geloggt. Im Node-Test ohne window ehrlich leer.
export const TOKEN_KEY = 'factory.token'

export function readToken() {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('token')
    if (fromUrl) {
      window.localStorage.setItem(TOKEN_KEY, fromUrl)
      // Der Token verlaesst die Adresszeile: er wandert einmal in den lokalen
      // Speicher und wird danach nur noch als Header gesendet.
      try {
        const clean = new URL(window.location.href)
        clean.searchParams.delete('token')
        window.history.replaceState(null, '', clean.pathname + (clean.search || '') + clean.hash)
      } catch { /* Adresszeile bleibt, Token ist lokal gespeichert */ }
      return fromUrl
    }
    return window.localStorage.getItem(TOKEN_KEY) || ''
  } catch { return '' }
}

export function saveToken(value) {
  try {
    const trimmed = typeof value === 'string' ? value.trim() : ''
    if (trimmed) window.localStorage.setItem(TOKEN_KEY, trimmed)
    else window.localStorage.removeItem(TOKEN_KEY)
    return true
  } catch { return false }
}

// Fragt den Token im Browser ab, speichert ihn lokal und laedt die Ansicht neu.
export function requestToken() {
  try {
    const value = window.prompt('Factory-Token eingeben (wird nur lokal gespeichert):')
    if (value === null) return false
    saveToken(value)
  } catch { return false }
  try { window.location.reload() } catch { /* keine Navigation */ }
  return true
}
