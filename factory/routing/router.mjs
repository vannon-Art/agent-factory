// Der Key-Router: jede Kombination (Provider, Key) ist ein eigener Slot mit
// eigenem RPM-Fenster, eigenem TPM-Fenster und eigenem Inflight-Deckel. Ein
// voller, belegter oder abgelehnter Key blockiert den Lauf nicht — der Router
// nimmt den naechsten freien Slot aus dem Pool, ueber Provider- und
// Key-Grenzen hinweg. Nach aussen sichtbar sind nur Slot-Namen und Zaehler,
// niemals Key-Werte.
import { RuntimeError } from '../runtime/errors.mjs'
import {
  resolveWindowMs, pruneRpm, keyFreeAt, pruneTokens, tokenTotal, tokenFreeAt, MIN_WAIT_MS,
} from './window.mjs'

const cleanId = (value) => String(value || 'unknown')
const toLimit = (value) => (Number.isInteger(value) && value > 0 ? value : 0)
// Deckel normalisieren: 0/null/Unsinn heisst "kein Deckel".
const limitsOf = (source = {}) => ({
  rpmLimit: toLimit(source?.rpmLimit), tpmLimit: toLimit(source?.tpmLimit), inflightLimit: toLimit(source?.inflightLimit),
})

export function createKeyRouter({ now = Date.now, env = process.env, production = false } = {}) {
  const windowMs = resolveWindowMs(env, { production })
  // providerId -> { busy: Map<apiKey, Anzahl Leases>, waiters, cursor,
  //                slots: Map<apiKey, { rpm:[], tokens:[{at,tokens}] }> }
  const providers = new Map()
  const timers = new Set()

  const stateFor = (providerId) => {
    const id = cleanId(providerId)
    if (!providers.has(id)) providers.set(id, { busy: new Map(), waiters: [], cursor: 0, slots: new Map() })
    return providers.get(id)
  }

  const slotOf = (state, apiKey) => {
    if (!state.slots.has(apiKey)) state.slots.set(apiKey, { rpm: [], tokens: [] })
    return state.slots.get(apiKey)
  }

  function keylessLease(providerId) {
    return { providerId, apiKey: null, keyName: null, keyless: true, release() {} }
  }

  // Freies Fenster? Nutzt die reinen window.mjs-Funktionen; die Uhr kommt
  // genau einmal je Pruefung aus `now()`, nie aus dem Modul. Ohne Deckel gibt
  // es kein Fenster — nur der Inflight-Deckel greift immer (Default: ein
  // Aufruf je Key, damit parallele Laeufe sich nicht denselben Slot teilen).
  function keyReady(state, apiKey, limits, at) {
    const inflightCap = limits.inflightLimit > 0 ? limits.inflightLimit : 1
    if ((state.busy.get(apiKey) ?? 0) >= inflightCap) return false
    const slot = state.slots.get(apiKey)
    if (!slot) return true
    if (limits.rpmLimit > 0) {
      slot.rpm = pruneRpm(slot.rpm, at, windowMs)
      if (slot.rpm.length >= limits.rpmLimit) return false
    }
    if (limits.tpmLimit > 0) {
      slot.tokens = pruneTokens(slot.tokens, at, windowMs)
      if (tokenTotal(slot.tokens) >= limits.tpmLimit) return false
    }
    return true
  }

  // Wann oeffnet ein Fenster wieder? Spaeteste der beiden Grenzen zaehlt.
  function nextWindowWake(state, apiKey, limits) {
    const slot = state.slots.get(apiKey)
    if (!slot) return now()
    const at = now()
    let wake = at
    if (limits.rpmLimit > 0) {
      const stamps = slot.rpm.slice().sort((a, b) => a - b)
      if (stamps.length >= limits.rpmLimit) wake = Math.max(wake, stamps[stamps.length - limits.rpmLimit] + windowMs)
    }
    if (limits.tpmLimit > 0) {
      wake = Math.max(wake, tokenFreeAt({ tokens: slot.tokens }, limits.tpmLimit, at, windowMs))
    }
    return wake
  }

  function takeSlot(state, apiKey, at) {
    state.busy.set(apiKey, (state.busy.get(apiKey) ?? 0) + 1)
    const slot = slotOf(state, apiKey)
    slot.rpm = pruneRpm(slot.rpm, at, windowMs)
    slot.rpm.push(at)
  }

  function makeLease({ providerId, apiKey, keyName, state }) {
    let released = false
    return {
      providerId, apiKey, keyName, keyless: false,
      release() {
        if (released) return
        released = true
        const count = state.busy.get(apiKey) ?? 0
        if (count <= 1) state.busy.delete(apiKey)
        else state.busy.set(apiKey, count - 1)
        const pending = state.waiters.splice(0)
        for (const wake of pending) wake()
      },
    }
  }

  // Liefert eine Lease fuer einen freien Key. Sind alle erlaubten Keys belegt,
  // im RPM- oder TPM-Fenster voll, wartet das Promise bis zur Freigabe oder
  // bis ein Fenster aufmacht. Ausgeschlossene Keys (bereits probierte) werden
  // nie erneut vergeben.
  function acquire({ providerId, keys = [], exclude = [], limits = null } = {}) {
    const id = cleanId(providerId)
    const caps = limitsOf(limits ?? {})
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
      let settled = false
      let timer = null
      const cleanup = () => {
        if (timer !== null) { clearTimeout(timer); timers.delete(timer); timer = null }
      }
      const attempt = () => {
        if (settled) return true
        const at = now()
        const allowed = list.filter((entry) => !excluded.has(entry.apiKey) && !excluded.has(entry.keyName))
        if (allowed.length === 0) {
          settled = true
          cleanup()
          reject(new RuntimeError('no_key', `Kein freier Key fuer ${id}`))
          return true
        }
        for (let offset = 0; offset < allowed.length; offset += 1) {
          const index = (state.cursor + offset) % allowed.length
          const candidate = allowed[index]
          if (!keyReady(state, candidate.apiKey, caps, at)) continue
          state.cursor = (index + 1) % allowed.length
          // Aufruf zaehlt ins Fenster des Keys; der Slot bleibt bis release belegt.
          takeSlot(state, candidate.apiKey, at)
          settled = true
          cleanup()
          resolve(makeLease({ providerId: id, apiKey: candidate.apiKey, keyName: candidate.keyName, state }))
          return true
        }
        return false
      }
      if (attempt()) return
      // Warten: Freigabe weckt; ein volles Fenster oeffnet zeitgesteuert.
      const waiter = () => { if (!attempt()) state.waiters.push(waiter) }
      state.waiters.push(waiter)
      const wakeAt = list
        .filter((entry) => !excluded.has(entry.apiKey) && !state.busy.has(entry.apiKey))
        .map((entry) => nextWindowWake(state, entry.apiKey, caps))
        .reduce((min, value) => Math.min(min, value), Number.POSITIVE_INFINITY)
      if (Number.isFinite(wakeAt)) {
        const delay = Math.max(MIN_WAIT_MS, Math.min(windowMs, wakeAt - now()))
        timer = setTimeout(() => { timer = null; timers.delete(timer); waiter() }, delay)
        timer.unref?.()
        timers.add(timer)
      }
    })
  }

  // Route-Ebene: die geordnete Routenliste des Pools durchsuchen (Provider-
  // und Key-uebergreifend). Innerhalb einer Provider-Gruppe gilt Round-Robin;
  // die Deckel (rpm/tpm/inflight) kommen aus dem Anbieter der Route.
  function acquireRoute({ routes = [], exclude = [] } = {}) {
    const list = Array.isArray(routes) ? routes : []
    const excluded = new Set((Array.isArray(exclude) ? exclude : []).filter((entry) => typeof entry === 'string' && entry))
    if (list.length === 0) return Promise.reject(new RuntimeError('no_key', 'Kein Key im Pool'))
    const groups = []
    const groupOf = new Map()
    for (const route of list) {
      const pid = cleanId(route?.provider?.id)
      if (!groupOf.has(pid)) { groupOf.set(pid, { providerId: pid, routes: [] }); groups.push(groupOf.get(pid)) }
      groupOf.get(pid).routes.push(route)
    }
    const entryOf = (route) => {
      const k = Array.isArray(route.keys) ? route.keys[0] : null
      return { apiKey: k?.apiKey ?? route.apiKey ?? null, keyName: k?.keyName ?? route.keyName ?? null }
    }
    const tryGroup = (group) => {
      const state = stateFor(group.providerId)
      const at = now()
      const n = group.routes.length
      for (let offset = 0; offset < n; offset += 1) {
        const index = (state.cursor + offset) % n
        const route = group.routes[index]
        const { apiKey, keyName } = entryOf(route)
        if (!apiKey) return { route, lease: keylessLease(group.providerId) }
        if (excluded.has(apiKey) || excluded.has(keyName)) continue
        if (!keyReady(state, apiKey, limitsOf(route?.provider), at)) continue
        state.cursor = (index + 1) % n
        takeSlot(state, apiKey, at)
        return { route, lease: makeLease({ providerId: group.providerId, apiKey, keyName, state }) }
      }
      return null
    }
    return new Promise((resolve, reject) => {
      let settled = false
      let timer = null
      const cleanup = () => {
        if (timer !== null) { clearTimeout(timer); timers.delete(timer); timer = null }
      }
      const anyCandidate = () => groups.some((group) => group.routes.some((route) => {
        const { apiKey, keyName } = entryOf(route)
        if (apiKey && (excluded.has(apiKey) || excluded.has(keyName))) return false
        return true
      }))
      const attempt = () => {
        if (settled) return true
        for (const group of groups) {
          const found = tryGroup(group)
          if (found) {
            settled = true
            cleanup()
            resolve(found)
            return true
          }
        }
        if (!anyCandidate()) {
          settled = true
          cleanup()
          reject(new RuntimeError('no_key', 'Kein freier Key im Pool'))
          return true
        }
        return false
      }
      if (attempt()) return
      const waiter = () => {
        if (settled) return
        if (!attempt()) {
          for (const group of groups) stateFor(group.providerId).waiters.push(waiter)
        }
      }
      for (const group of groups) stateFor(group.providerId).waiters.push(waiter)
      const wakeAt = groups
        .flatMap((group) => group.routes)
        .map((route) => {
          const { apiKey } = entryOf(route)
          if (!apiKey) return now()
          const state = stateFor(route.provider.id)
          if (state.busy.has(apiKey)) return Number.POSITIVE_INFINITY
          return nextWindowWake(state, apiKey, limitsOf(route?.provider))
        })
        .reduce((min, value) => Math.min(min, value), Number.POSITIVE_INFINITY)
      if (Number.isFinite(wakeAt)) {
        const delay = Math.max(MIN_WAIT_MS, Math.min(windowMs, wakeAt - now()))
        timer = setTimeout(() => { timer = null; timers.delete(timer); waiter() }, delay)
        timer.unref?.()
        timers.add(timer)
      }
    })
  }

  // Echte usage-Zahlen nach dem Aufruf ins TPM-Fenster des Keys buchen.
  // Ein Aufruf ohne usage bucht nichts; negative Werte sind ungueltig.
  function recordTokens({ providerId, apiKey, tokens, at = now() } = {}) {
    const value = Number(tokens)
    if (!apiKey || !Number.isFinite(value) || value <= 0) return false
    const state = stateFor(providerId)
    const slot = slotOf(state, apiKey)
    slot.tokens = pruneTokens(slot.tokens, at, windowMs)
    slot.tokens.push({ at, tokens: value })
    return true
  }

  function stats(providerId) {
    const id = cleanId(providerId)
    const state = providers.get(id)
    return { providerId: id, busy: state ? state.busy.size : 0, waiting: state ? state.waiters.length : 0 }
  }

  // Sicht fuer die UI: je Provider die Slots mit Belegung und Zaehlern —
  // keine Key-Werte, nur Slot-Nummer, Aufrufe und Tokens im Fenster.
  function snapshot() {
    const out = []
    for (const [id, state] of providers) {
      const slots = []
      let index = 0
      for (const [, value] of state.slots) {
        slots.push({ slot: ++index, used: value.rpm.length, tokens: tokenTotal(value.tokens) })
      }
      out.push({
        providerId: id, busy: state.busy.size, waiting: state.waiters.length,
        windowMs, slots,
      })
    }
    return out
  }

  function dispose() {
    for (const timer of timers) clearTimeout(timer)
    timers.clear()
  }

  return { windowMs, acquire, acquireRoute, recordTokens, stats, snapshot, dispose }
}
