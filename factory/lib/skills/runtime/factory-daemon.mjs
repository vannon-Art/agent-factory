// Skill `factory-daemon` als Skript: erst starten, dann arbeiten. Prueft den
// Health-Stand vor der Nutzung, bekannte Exit-Codes und dass keine Secrets im
// Payload stehen. Der Daemon selbst wird hier nicht gestartet (kein Netz, kein
// Spawn); das Skript ist der Vertrag, gegen den der Aufrufer prueft.
import { result, violation } from './_shared.mjs'

export const meta = {
  id: 'factory-daemon',
  file: 'factory/skill/factory-daemon/SKILL.md',
  purpose: 'Daemon-Vorbedingung, Exit-Codes und Secret-Freiheit pruefen.',
  roles: ['orchestrator', 'main', 'department-manager'],
}

export const EXIT_CODES = Object.freeze({
  0: 'Contract gueltig',
  95: 'Contract ungueltig',
  96: 'blocked/partial',
  97: 'Rolle unbekannt',
  99: 'Laufzeitfehler',
  3: 'kein nutzbarer Key',
})

const SECRET_KEYS = /^(api[_-]?key|token|secret|password|authorization|bearer)$/i
const PORT_DEFAULT = 7717

export function run(input = {}) {
  const out = []
  const health = input.health && typeof input.health === 'object' ? input.health : null
  if (!health) {
    out.push(violation('factory-daemon', 'not_started', 'kein Health-Stand: node factory/server.mjs --ensure'))
  } else {
    if (health.ok !== true) out.push(violation('factory-daemon', 'unhealthy', `Health nicht ok (${health.status || 'unbekannt'})`))
    const port = Number(health.port || input.port || PORT_DEFAULT)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      out.push(violation('factory-daemon', 'port', String(health.port)))
    }
  }
  for (const [index, code] of (Array.isArray(input.exitCodes) ? input.exitCodes : []).entries()) {
    if (EXIT_CODES[Number(code)] === undefined) {
      out.push(violation('factory-daemon', 'exit_code', `exitCodes[${index}]: ${code}`))
    }
  }
  const payload = input.payload && typeof input.payload === 'object' ? input.payload : {}
  const walk = (value, path) => {
    if (!value || typeof value !== 'object') return
    for (const [key, inner] of Object.entries(value)) {
      if (SECRET_KEYS.test(key) && typeof inner === 'string' && inner.trim()) {
        out.push(violation('factory-daemon', 'secret_in_payload', `${path}${key}`))
      } else {
        walk(inner, `${path}${key}.`)
      }
    }
  }
  walk(payload, '')
  if (input.readOnlyViolation) {
    out.push(violation('factory-daemon', 'read_only', 'Schreibversuch im read-only Mount'))
  }
  return result('factory-daemon', {
    status: out.length ? 'blocked' : 'complete',
    port: Number(health?.port || input.port || PORT_DEFAULT),
    exitCodes: Object.keys(EXIT_CODES).map(Number),
  }, out)
}
