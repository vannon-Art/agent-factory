// Key-Pool: verteilt die Key-Slots eines Anbieters als Leases an parallele
// Agenten. Zwei gleichzeitige Laeufe desselben Anbieters bekommen nie denselben
// Key; ist kein Key frei, wartet der naechste Lauf, statt sich einen zu teilen.
// Nach aussen sichtbar sind nur Slot-Namen und Zaehler, niemals Key-Werte.
import { RuntimeError } from './errors.mjs'

const cleanId = (value) => String(value || 'unknown')

export function createKeyPool() {
  const providers = new Map()
  const stateFor = (providerId) => {
    const id = cleanId(providerId)
    if (!providers.has(id)) providers.set(id, { busy: new Set(), waiters: [], cursor: 0 })
    return providers.get(id)
  }

  function keylessLease(providerId) {
    return { providerId, apiKey: null, keyName: null, keyless: true, release() {} }
  }

  // Liefert eine Lease fuer einen freien Key. Sind alle erlaubten Keys belegt,
  // wartet das Promise bis zu einem release(); ausgeschlossene Keys (bereits
  // probierte) werden nie erneut vergeben.
  function acquire({ providerId, keys = [], exclude = [] } = {}) {
    const id = cleanId(providerId)
    const seen = new Set()
    const list = []
    for (const entry of Array.isArray(keys) ? keys : []) {
      const apiKey = entry && typeof entry.apiKey === 'string' ? entry.apiKey : ''
      if (!apiKey || seen.has(apiKey)) continue
      seen.add(apiKey)
      list.push({ apiKey, keyName: typeof entry.keyName === 'string' ? entry.keyName : null })
    }
    if (list.length === 0) return Promise.resolve(keylessLease(id))
    const excluded = new Set((Array.isArray(exclude) ? exclude : []).filter((entry) => typeof entry === 'string' && entry))
    const state = stateFor(id)
    return new Promise((resolve, reject) => {
      const attempt = () => {
        const allowed = list.filter((entry) => !excluded.has(entry.apiKey) && !excluded.has(entry.keyName))
        if (allowed.length === 0) {
          reject(new RuntimeError('no_key', `Kein freier Key fuer ${id}`))
          return true
        }
        for (let offset = 0; offset < allowed.length; offset += 1) {
          const index = (state.cursor + offset) % allowed.length
          const candidate = allowed[index]
          if (state.busy.has(candidate.apiKey)) continue
          state.busy.add(candidate.apiKey)
          state.cursor = (index + 1) % allowed.length
          let released = false
          resolve({
            providerId: id,
            apiKey: candidate.apiKey,
            keyName: candidate.keyName,
            keyless: false,
            release() {
              if (released) return
              released = true
              state.busy.delete(candidate.apiKey)
              const pending = state.waiters.splice(0)
              for (const wake of pending) wake()
            },
          })
          return true
        }
        return false
      }
      if (attempt()) return
      const waiter = () => {
        if (attempt()) return
        state.waiters.push(waiter)
      }
      state.waiters.push(waiter)
    })
  }

  function stats(providerId) {
    const id = cleanId(providerId)
    const state = providers.get(id)
    return { providerId: id, busy: state ? state.busy.size : 0, waiting: state ? state.waiters.length : 0 }
  }

  return { acquire, stats }
}
