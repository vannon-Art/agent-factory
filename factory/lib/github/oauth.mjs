// GitHub-OAuth (Authorization Code). Kein Device-Flow, keine Client-Secrets
// im Browser: der Austausch passiert serverseitig. Fehlende Konfiguration ist
// ein ehrlicher Fehler, kein stiller Fallback auf "irgendwann spaeter".
import { randomBytes } from 'node:crypto'
import { resolveEnv } from '../env.mjs'
import { conflict, badRequest } from '../domain/errors.mjs'

const AUTHORIZE = 'https://github.com/login/oauth/authorize'
const TOKEN = 'https://github.com/login/oauth/access_token'
const DEFAULT_SCOPES = 'read:user repo'

export function oauthConfig(port = 7717) {
  const clientId = resolveEnv('GITHUB_CLIENT_ID').value.trim()
  const clientSecret = resolveEnv('GITHUB_CLIENT_SECRET').value.trim()
  const scopes = (resolveEnv('GITHUB_OAUTH_SCOPES').value || DEFAULT_SCOPES).trim()
  const redirectUri = (resolveEnv('GITHUB_REDIRECT_URI').value || '').trim() ||
    `http://127.0.0.1:${Number(port) || 7717}/api/github/oauth/callback`
  return { clientId, clientSecret, scopes, redirectUri, configured: Boolean(clientId && clientSecret) }
}

export function newState() {
  return randomBytes(24).toString('hex')
}

export function authorizeUrl({ clientId, redirectUri, scopes, state }) {
  const url = new URL(AUTHORIZE)
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('scope', scopes)
  url.searchParams.set('state', state)
  url.searchParams.set('allow_signup', 'false')
  return url.toString()
}

// Der Austausch ist die einzige Stelle, die das Secret sieht. Fehlertexte
// nennen den GitHub-Code, nie die Antwort mit einem Token darin.
export async function exchangeCode({ code, clientId, clientSecret, redirectUri, fetchImpl = globalThis.fetch }) {
  if (!code) throw badRequest('OAuth-Code fehlt')
  const response = await fetchImpl(TOKEN, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri }),
    signal: AbortSignal.timeout(20000),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok || body.error || !body.access_token) {
    throw conflict(`GitHub-OAuth abgelehnt${body.error ? `: ${body.error}` : ` (HTTP ${response.status})`}`)
  }
  return {
    token: String(body.access_token),
    scopes: String(body.scope || ''),
  }
}

export function requireConfig(port) {
  const cfg = oauthConfig(port)
  if (!cfg.configured) {
    throw conflict('GitHub-OAuth ist nicht konfiguriert: GITHUB_CLIENT_ID und GITHUB_CLIENT_SECRET setzen')
  }
  return cfg
}
