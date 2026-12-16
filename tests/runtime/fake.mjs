// Testhilfen der Runtime-Suite: geskripteter LLM-Ersatz, gueltiger Vertrag,
// Provider-Fixture. Kein Netz, keine echten Keys.
export const TEST_PROVIDER = Object.freeze({
  id: 'testprov',
  name: 'Testanbieter',
  baseUrl: 'https://llm.test/v1',
  defaultModel: 'test-model',
  keyEnv: ['TEST_KEY'],
  maxTokens: 1000,
  auth: 'bearer',
})

export function testKeys(map = { TEST_KEY: ['test-key'] }) {
  return (name) => map[name] ?? []
}

export function scriptedLlm(steps = []) {
  const queue = Array.isArray(steps) ? steps.slice() : [steps]
  const calls = []
  return {
    calls,
    async chat(args) {
      calls.push({ ...args, messages: JSON.parse(JSON.stringify(args.messages ?? [])) })
      if (queue.length === 0) throw new Error('Fake-LLM: keine Antwort mehr geskriptet')
      const next = queue.shift()
      if (typeof next === 'function') return next(args, calls.length - 1)
      if (next instanceof Error) throw next
      return { content: next.content ?? '', toolCalls: next.toolCalls ?? [] }
    },
  }
}

export function toolCall(name, args, id = 'call-1') {
  return { content: '', toolCalls: [{ id, name, arguments: JSON.stringify(args) }] }
}

export function contract(over = {}) {
  return {
    role: 'editor',
    status: 'complete',
    summary: 'Die Datei wurde im Auftrag geaendert.',
    evidence: ['tests/run.mjs: gruen'],
    board: {
      state: 'done',
      summary: 'Auftrag abgeschlossen.',
      openTasks: [],
      knownIssues: [],
      checked: ['app.txt'],
      handoff: '',
    },
    patch: 'siehe Lieferung',
    tests: [{ name: 'unit', status: 'passed', evidence: 'exit 0' }],
    changeReasons: { 'app.txt': 'Neuer Inhalt laut Auftrag.' },
    ...over,
  }
}
