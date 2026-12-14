// Wohin darf ein Key? Diese Datei beantwortet genau eine Frage: ist der
// Zielhost eines Provider-Aufrufs fuer Credentials freigegeben?
//
// Regel:
//   1. Der Host der Template-Base-URL ist freigegeben (api.z.ai, inpherio.co.uk).
//   2. Loopback ist immer freigegeben — Tests und lokale Stubs brauchen keinen
//      Sonderweg, und ein Key verlaesst die Maschine nicht.
//   3. Jeder weitere Host nur per expliziter Liste
//      `<PROVIDER>_ALLOWED_HOSTS=host-a,host-b`.
//
// Damit ist die Zuordnung Key->Host eine Entscheidung, kein Nebeneffekt einer
// frei setzbaren `<PROVIDER>_BASE_URL`. Ein unbekannter Host bekommt keinen
// Header; der Aufrufer bricht mit `untrusted_host` ab, statt still ohne Key zu
// senden.
import { effectiveEnv } from './env.mjs'
import { providers } from './provider-catalog.mjs'

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '0.0.0.0'])

export function hostOf(url) {
  try {
    return new URL(String(url || '')).hostname.replace(/^\[|\]$/g, '').toLowerCase()
  } catch {
    return ''
  }
}

export function isLoopbackHost(host) {
  return LOOPBACK.has(host) || host.endsWith('.localhost')
}

const envName = (providerId, suffix) => `${String(providerId).toUpperCase().replace(/-/g, '_')}_${suffix}`

export function trustedHosts(providerId, env = effectiveEnv()) {
  const out = new Set()
  const provider = providers().find((entry) => entry.id === providerId)
  const template = hostOf(provider?.baseUrl)
  if (template) out.add(template)
  for (const part of String(env[envName(providerId, 'ALLOWED_HOSTS')] || '').split(',')) {
    const host = part.trim().toLowerCase()
    if (host) out.add(host)
  }
  return out
}

export function credentialTargetAllowed(providerId, baseUrl, env = effectiveEnv()) {
  const host = hostOf(baseUrl)
  if (!host) return false
  if (isLoopbackHost(host)) return true
  return trustedHosts(providerId, env).has(host)
}

export function assertCredentialTarget(providerId, baseUrl, env = effectiveEnv()) {
  if (credentialTargetAllowed(providerId, baseUrl, env)) return
  const host = hostOf(baseUrl)
  throw Object.assign(
    new Error(`${providerId}: Zielhost ${host || '(ungueltig)'} ist fuer Credentials nicht freigegeben`),
    { code: 'untrusted_host', provider: providerId, host: host || null },
  )
}
