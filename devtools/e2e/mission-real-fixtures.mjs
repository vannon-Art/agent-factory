// Fixtures fuer die echte Mission-E2E: Konstanten, Vertraege und ein
// deterministisches Fake-LLM. Das Fake-LLM liefert nur Modellantworten und
// write_file-Aufrufe; HTTP, Runtime, Store, Events, SSE, Tools, Dateien und
// Apply bleiben real. Keine echten Keys, kein Netz.
import { RuntimeError } from '../../factory/runtime/errors.mjs'

export const TARGET_FILE = 'src/calculator.mjs'
export const MID_FILE = 'src/mid.mjs'
export const FAIL_MARKER = 'FEHLER-ISOLATION'
export const MID_FAIL_MARKER = 'MITTE-ABBRUCH'
export const FAIL_GOAL = `Absichtlich scheiternde Mission (${FAIL_MARKER}): prueft die Fehlerisolierung.`
export const MID_FAIL_GOAL = `Absichtlich in der Mitte scheiternde Mission (${MID_FAIL_MARKER}): prueft die Fehlerisolierung nach dem Schreiben.`
export const GOAL = 'Erweitere src/calculator.mjs um eine echte multiply-Funktion und liefere einen anwendbaren Patch.'
export const BASELINE = 'export function add(a, b) {\n  return a + b\n}\n'
export const EXTENDED = `${BASELINE}\nexport function multiply(a, b) {\n  return a * b\n}\n`
export const MID_BASELINE = 'export const mid = 1\n'
export const MID_EXTENDED = 'export const mid = 2\n'
export const STAGES = ['plan', 'plan-review', 'implement', 'adversarial-review', 'harden', 'final-gate', 'push']
export const ROLES = ['orchestrator', 'crosscheck', 'editor', 'evil-twin', 'test-agent', 'gate', 'publish']
export const MODELS = ['alpha-model', 'beta-model', 'alpha-model', 'beta-model', 'beta-model', 'beta-model', 'alpha-model']
const provider = (id, model) => ({ id, name: `${id} E2E`, baseUrl: `https://${id}.e2e.invalid/v1`, defaultModel: model, keyEnv: [`${id.toUpperCase()}_KEY`], supportsTools: true, maxTokens: 512 })
export const PROVIDERS = [provider('alpha', 'alpha-model'), provider('beta', 'beta-model')]
export const KEY_VALUES = { ALPHA_KEY: ['e2e-alpha-key'], BETA_KEY: ['e2e-beta-key'] }

function baseContract(role, over = {}) {
  return { role, status: 'complete', summary: 'Die Rolle hat ihre Aufgabe vollstaendig geprueft und belegt.', evidence: [`${TARGET_FILE}:1 gelesen`],
    board: { state: 'done', summary: 'Auftrag abgeschlossen.', openTasks: [], knownIssues: [], checked: [TARGET_FILE], handoff: '' }, ...over }
}

function contractFor(role, goal) {
  if (role === 'orchestrator') return baseContract(role, {
    summary: 'Der Plan fuer die Rechner-Erweiterung steht und ist pruefbar.', scope: 'src/calculator.mjs um multiply erweitern',
    acceptance: 'Workspace-Datei enthaelt multiply, Lieferung ist anwendbar',
    plan: { steps: [{ id: 's1', title: 'Rechner erweitern', purpose: 'Multiplikation ergaenzen', expected_result: 'multiply exportiert', acceptance: 'node --check gruen', depends_on: [] }] },
  })
  if (role === 'crosscheck' || role === 'evil-twin') return baseContract(role, { verdict: 'pass', findings: [] })
  if (role === 'editor') {
    const mid = goal.includes(MID_FAIL_MARKER)
    const file = mid ? MID_FILE : TARGET_FILE
    return baseContract(role, {
      summary: mid ? 'Die Mittendatei wurde um eine echte Aenderung erweitert und belegt.' : 'Die Rechner-Datei wurde um multiply erweitert und belegt.',
      evidence: [`${file}:1 gelesen`, 'tools: write_file ausgefuehrt'],
      patch: 'siehe Lieferung', tests: [{ name: 'write_file e2e', status: 'passed', evidence: 'Datei real geschrieben und mit node --check geprueft' }],
      changeReasons: { [file]: mid ? 'Mittendatei als Isolationsfall erweitert.' : 'Multiplikation als Erweiterung ergaenzt.' },
    })
  }
  return baseContract(role)
}

const ROLE_MARKERS = [['orchestrator', 'Du bist der Orchestrator'], ['crosscheck', 'Du bist die Crosscheck-Rolle'], ['editor', 'Du bist der Editor'], ['evil-twin', 'Du bist der Evil Twin'], ['test-agent', 'Du bist der Test-Agent'], ['gate', 'Du bist die Gate-Rolle'], ['publish', 'Du bist die Publish-Rolle']]
function detectRole(system) {
  const text = String(system || '')
  const hit = ROLE_MARKERS.find(([, marker]) => text.includes(marker))
  if (!hit) throw new Error('Fake-LLM: Rolle im Systemprompt nicht erkannt')
  return hit[0]
}

export function createFakeLlm(llmCalls, toolCalls) {
  return {
    async chat(request) {
      const system = request.messages.find((message) => message.role === 'system')?.content || ''
      const role = detectRole(system)
      const lastUser = [...request.messages].reverse().find((message) => message.role === 'user')?.content || ''
      const goal = String(lastUser)
      const entry = { role, goal: goal.slice(0, 120), model: request.model, baseUrl: request.baseUrl, apiKeyPresent: Boolean(request.apiKey),
        toolNames: (request.tools || []).map((item) => item.function?.name).filter(Boolean),
        hasToolResult: request.messages.some((message) => message.role === 'tool') }
      if (goal.includes(FAIL_MARKER)) {
        llmCalls.push({ ...entry, failed: true })
        throw new RuntimeError('provider_unavailable', 'Isolierter E2E-Modellfehler: Mission darf nur sich selbst stoppen', { exit: 90 })
      }
      if (goal.includes(MID_FAIL_MARKER) && role === 'evil-twin') {
        llmCalls.push({ ...entry, failed: true })
        throw new RuntimeError('provider_unavailable', 'Isolierter E2E-Modellfehler in der Mitte: Mission darf nur sich selbst stoppen', { exit: 90 })
      }
      llmCalls.push({ ...entry, failed: false })
      if (role === 'editor') {
        const mid = goal.includes(MID_FAIL_MARKER)
        const file = mid ? MID_FILE : TARGET_FILE
        const content = mid ? MID_EXTENDED : EXTENDED
        if (!entry.hasToolResult) {
          toolCalls.push({ role, name: 'write_file', path: file, contentBytes: content.length, toolResult: null })
          return { content: '', toolCalls: [{ id: mid ? 'call-write-mid' : 'call-write-1', name: 'write_file', arguments: JSON.stringify({ path: file, content }) }] }
        }
        const toolMessage = [...request.messages].reverse().find((message) => message.role === 'tool')
        if (!toolMessage || !String(toolMessage.content).includes('"written":true')) throw new Error('Fake-LLM: write_file-Werkzeugantwort fehlt')
        const record = [...toolCalls].reverse().find((call) => call.path === file && call.toolResult === null)
        if (record) record.toolResult = String(toolMessage.content).slice(0, 240)
      }
      return { content: JSON.stringify(contractFor(role, goal)), toolCalls: [] }
    },
  }
}

export function traceJob(job, events) {
  return { id: job.id, missionId: job.missionId ?? null, stage: job.stage ?? null, role: job.role, state: job.state, exit: job.exit ?? null,
    provider: job.result?.provider ?? null, resultCode: job.result?.code ?? null, resultError: job.result?.error ?? null,
    deliverableId: job.deliverable?.id ?? null, eventChain: events.filter((event) => event.jobId === job.id).map((event) => `${event.seq}:${event.type}`) }
}
