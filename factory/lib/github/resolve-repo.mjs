// Aufloesung einer Repo-Angabe fuer die Job-Einreihung.
//
// Eine Repo-Angabe ist kein reines Etikett: fehlt der geklonte Klon, wird der
// Name aufgeloest (verbunden per API, sonst oeffentlich direkt geklont).
// Nur eine repo-Id kann nicht nachgeholt werden; die dann klare Fehlermeldung
// statt „GitHub nicht verbunden".
import { findRepo, repoById } from './store.mjs'
import { ensureRepoByName } from './service.mjs'

export function normalizeRepoName(value) {
  const raw = String(value || '').trim()
  const match = raw.match(/^(?:https?:\/\/github\.com\/|git@github\.com:)?([^/]+\/[^/]+?)(?:\.git)?\/?$/i)
  return match ? match[1] : raw
}

export async function resolveRepoBinding(input) {
  const raw = String(input?.repo ?? input?.repoId ?? input?.repo_id ?? '').trim()
  if (!raw) return null
  if (raw.startsWith('repo-')) return requireRepoById(raw)
  return ensureRepoByName(normalizeRepoName(raw))
}

export function requireRepoById(id) {
  try { return repoById(id) } catch {
    throw Object.assign(new Error(`Repository nicht vorhanden: ${id}`), { code: 'not_found', feld: 'repo' })
  }
}