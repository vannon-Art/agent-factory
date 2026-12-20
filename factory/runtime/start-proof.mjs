// Abnahme-Gate fuer erzeugte Programme: Nur ein echter Start mit sauberer
// Konsole, Screenshot/Aufnahme und beobachteter Kernfunktion ist VERIFIED.
// read_file und node --check bleiben Datei-/Syntaxpruefung und zaehlen nicht.
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const text = (value) => (typeof value === 'string' ? value.trim() : '')
const push = (errors, code, field, message) => errors.push({ code, field, message })

const RUNNABLE_PATTERNS = [
  /^index\.html$/i,
  /^[^/]+\.html$/i,
  /^src\/[^]+\.(?:js|mjs|jsx|ts|tsx)$/i,
  /^game\/[^]+\.(?:js|mjs|jsx|ts|tsx)$/i,
  /^(?:game|main|app|coreLoop|pieces)\.(?:js|mjs|jsx)$/i,
]
const NON_PROGRAM = /^(?:tests?|node_modules|\.factory|\.freebuff)\//i

export function isRunnableProgram(files = []) {
  const list = Array.isArray(files) ? files : (isObject(files) ? Object.keys(files) : [])
  return list.some((raw) => {
    const file = String(raw ?? '').replace(/\\/g, '/').replace(/^\.\//, '')
    if (!file || NON_PROGRAM.test(file)) return false
    return RUNNABLE_PATTERNS.some((pattern) => pattern.test(file))
  })
}

function consoleErrorsOf(proof) {
  if (Array.isArray(proof.consoleErrors)) return proof.consoleErrors
  if (isObject(proof.console) && Array.isArray(proof.console.errors)) return proof.console.errors
  return null
}

export function validateStartProof(proof) {
  const errors = []
  if (!isObject(proof)) {
    push(errors, 'start_proof_missing', 'startProof', 'Startbeweis fehlt.')
    return { ok: false, status: 'UNVERIFIED', errors }
  }
  if (proof.started !== true) push(errors, 'start_not_executed', 'started', 'Programm wurde nicht gestartet.')
  const consoleErrors = consoleErrorsOf(proof)
  if (consoleErrors === null) push(errors, 'console_errors_missing', 'consoleErrors', 'Konsole wurde nicht erfasst.')
  else if (consoleErrors.length > 0) push(errors, 'console_errors_present', 'consoleErrors', 'Konsole enthaelt Fehler.')
  const screenshot = text(proof.screenshot)
  const recording = text(proof.recording)
  const visual = screenshot || recording
  if (!visual || !/\.(?:png|jpe?g|webp|gif|webm|mp4|mov)$/i.test(visual)) {
    push(errors, 'visual_proof_missing', 'screenshot', 'Screenshot oder Aufnahme fehlt.')
  }
  const motion = proof.motion
  if (!isObject(motion) || motion.observed !== true || !text(motion.detail)) {
    push(errors, 'motion_proof_missing', 'motion', 'Kernfunktion in Bewegung nicht belegt.')
  }
  const method = text(proof.method || proof.kind).toLowerCase()
  if (method === 'read_file' || method === 'node --check' || method === 'node_check' || method === 'syntax') {
    push(errors, 'not_a_run_proof', 'method', 'Datei- oder Syntaxpruefung ist kein Startbeweis.')
  }
  return { ok: errors.length === 0, status: errors.length === 0 ? 'VERIFIED' : 'UNVERIFIED', errors }
}
