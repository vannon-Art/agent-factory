// Reine Release-Regeln: Ton, Evidenzzeile, Aktionsnormalisierung und die
// Pfad-Sperre fuer den Commit. Keine Git-/DB-Abhaengigkeit, damit Runtime und
// Tests dieselbe Wahrheit benutzen.
export const RELEASE_TONES = ['sachlich', 'knapp', 'sarkastisch']
export const DEFAULT_RELEASE_CONFIG = Object.freeze({
  mode: 'manual',
  tone: 'sachlich',
  remote: 'origin',
  base: 'main',
  // Keine Vorgabe-Identity: ein leerer Wert laesst git die Konfiguration des
  // Ziel-Repos benutzen. Eine fest eingebaute, persoenliche Git-Identity gehoert
  // nicht in ein Release-Paket; der Betreiber setzt sie bei Bedarf in
  // `config.release` oder ueber die Release-Konfiguration.
  identityName: '',
  identityEmail: '',
  cleanupTmp: true,
})

export function normalizeTone(tone) {
  const value = String(tone || '').trim().toLowerCase()
  return RELEASE_TONES.includes(value) ? value : DEFAULT_RELEASE_CONFIG.tone
}

function clipLine(text, max = 320) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

export function evidenceLine({ jobCount = 0, fileCount = 0, evidence = '', tone = 'sachlich' } = {}) {
  const jobs = Math.max(0, Number(jobCount) || 0)
  const files = Math.max(0, Number(fileCount) || 0)
  const proof = clipLine(evidence, 180)
  const proofPart = proof ? ` · Evidenz: ${proof}` : ' · Evidenz: keine Belege'
  const normalized = normalizeTone(tone)
  if (normalized === 'knapp') return clipLine(`${jobs} Schritte · ${files} Dateien${proofPart}`)
  if (normalized === 'sarkastisch') return clipLine(`${jobs} Schritte, ${files} Dateien, kein Wunder:${proofPart}`)
  return clipLine(`Fertig: ${jobs} Schritte · ${files} Dateien${proofPart}`)
}

export function normalizeReleaseActions(input = []) {
  const raw = Array.isArray(input) ? input : [input]
  const allowed = new Set(['commit', 'push', 'pr', 'merge'])
  const actions = new Set(raw.map((item) => String(item || '').trim().toLowerCase()).filter((item) => allowed.has(item)))
  if (!actions.size) actions.add('push')
  // Merge setzt einen PR voraus; ein PR setzt den gepushten Branch voraus.
  if (actions.has('merge')) actions.add('pr')
  if (actions.has('pr')) actions.add('push')
  return ['commit', 'push', 'pr', 'merge'].filter((action) => actions.has(action))
}

export function isForbiddenReleasePath(input) {
  const path = String(input || '').replace(/\\/g, '/').replace(/^\.\//, '')
  if (!path) return true
  if (/(^|\/)\.env(\.|$)/i.test(path) && !/\.env\.example$/i.test(path)) return true
  if (/(^|\/)(secrets?|node_modules|\.git|\.freebuff)(\/|$)/i.test(path)) return true
  if (/(^|\/)(factory\/data|factory\/state|factory\/test\/\.tmp)(\/|$)/i.test(path)) return true
  if (/(^|\/)\.factory-release(-tmp)?(\/|$)/i.test(path)) return true
  return false
}

export function commitMessageGuard(message) {
  const text = String(message || '').trim()
  if (!text) throw new Error('Commit-Nachricht fehlt')
  assertCleanAttribution(text, 'Commit-Nachricht')
  if (text.length > 200) throw new Error('Commit-Nachricht ist zu lang (max 200 Zeichen)')
  return text
}

export function assertCleanAttribution(text, label = 'Text') {
  if (/co-authored-by|generated with|codebuff|claude code/i.test(String(text || ''))) {
    throw new Error(`${label} enthaelt verbotene Attribution`)
  }
  return String(text || '')
}

export function releaseStateLabel(state) {
  return ({
    ready: 'Freigabe wartet',
    awaiting_release: 'Loops fertig · Push wartet',
    awaiting_pr: 'Push erledigt · PR wartet',
    running: 'Git laeuft',
    complete: 'abgeschlossen',
    blocked: 'blockiert',
    failed: 'fehlgeschlagen',
  })[state] || state
}