// Persistenter OpenAI-kompatibler Stub fuer die Demo-Instanz (Port 7810).
// Erste Runde je Job: ein Werkzeugaufruf. Sobald ein Tool-Ergebnis vorliegt: Contract.
import http from 'node:http'

const PORT = Number(process.env.STUB_PORT || 7810)

const server = http.createServer(async (req, res) => {
  // Model-Liste fuer den Key-Test der Oberflaeche.
  if (req.method === 'GET' && req.url.startsWith('/v1/models')) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: [{ id: 'stub-model', object: 'model' }] }))
    return
  }

  // Oeffentliche Modell-Liste, aber der Chat-Call verlangt einen Key.
  // So testen wir, dass ein 200 bei /models NICHT als gueltiger Key gilt.
  if (String(req.headers.authorization || '').includes('nvapi-bad')) {
    res.writeHead(401, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'invalid api key' } }))
    return
  }

  let raw = ''
  for await (const chunk of req) raw += chunk

  let messages = []
  try {
    messages = JSON.parse(raw).messages || []
  // Testaufbau: Fehler absichtlich ignoriert
  } catch {}

  // Die letzte Rollenangabe gewinnt: der Contract-Hinweis steht am Ende des Auftrags.
  const alle = messages.map((m) => (typeof m.content === 'string' ? m.content : '')).join('\n')
  const treffer = [...alle.matchAll(/role="([a-z0-9-]+)"/g)]
  const system = messages.find((m) => m.role === 'system')?.content || ''
  const systemRole = String(system).match(/Du bist ([a-z0-9-]+) \(/)?.[1]
  // Der normale Contract-Pfad behaelt seine bisherige Rollenwahl. Nur der
  // Battle-Zweig nutzt die Panel-Rolle aus dem Systemprompt.
  const role = treffer.length ? treffer[treffer.length - 1][1] : 'thinker'
  const battleRole = systemRole || role
  const afterTool = messages.some((m) => m.role === 'tool')
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content || ''
  let battleInput = null
  // Testaufbau: Fehler absichtlich ignoriert
  try { battleInput = JSON.parse(lastUser) } catch {}
  const battleVote = Boolean(battleInput && battleInput.summary && String(system).includes('stimmst unabhaengig ab'))
  const battleAnswer = Boolean(battleInput && !battleVote && Array.isArray(battleInput.questions) &&
    battleInput.questions.every((question) => Array.isArray(question.options)) && String(system).includes('Team-Meeting'))
  const stubMode = `STUB-MODE=${battleRole}`
  if (battleAnswer) {
    const content = JSON.stringify({
      selections: battleInput.questions.map((question) => ({
        questionKey: question.key,
        optionId: question.options[0].id,
      })),
      note: `${stubMode}; unabhaengige Stub-Antwort mit der ersten Option je Frage.`,
      evidence: `stub:${battleRole}`,
      confidence: 0.5,
    })
    await new Promise((r) => setTimeout(r, Number(process.env.STUB_DELAY_MS || 900)))
    console.log(`stub-battle answer role=${battleRole} mode=${stubMode} status=200 body=${content.slice(0, 240)}`)
    res.writeHead(200, { 'Content-Type': 'application/json', 'x-stub-mode': stubMode })
    res.end(JSON.stringify({
      id: 'stub-battle-answer',
      object: 'chat.completion',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 120, completion_tokens: 90 },
    }))
    return
  }
  if (battleVote) {
    const content = JSON.stringify({
      vote: 'approve',
      reason: `${stubMode}; Protokoll ist vollstaendig, Empfehlung an den Nutzer.`,
    })
    await new Promise((r) => setTimeout(r, Number(process.env.STUB_DELAY_MS || 900)))
    console.log(`stub-battle vote role=${battleRole} mode=${stubMode} status=200 body=${content.slice(0, 240)}`)
    res.writeHead(200, { 'Content-Type': 'application/json', 'x-stub-mode': stubMode })
    res.end(JSON.stringify({
      id: 'stub-battle-vote',
      object: 'chat.completion',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 120, completion_tokens: 90 },
    }))
    return
  }

  const contract = {
    role,
    status: 'complete',
    summary: `Stub-Report für ${role}: Konfiguration und Rollenrahmen geprüft.`,
    evidence: ['factory/config.json:1', 'factory/lib/orchestrator.mjs:1'],
    ...(['crosscheck', 'red-team'].includes(role)
      ? { verdict: 'pass_with_notes', findings: [] }
      : {}),
  }

  const message = afterTool
    ? {
        role: 'assistant',
        content: 'Kurzbericht.\n\nCONTRACT:\n```json\n' + JSON.stringify(contract, null, 2) + '\n```',
      }
    : {
        role: 'assistant',
        content: null,
        tool_calls: [{
          id: 'stub-' + Date.now(),
          type: 'function',
          function: { name: 'read_file', arguments: JSON.stringify({ path: 'factory/config.json' }) },
        }],
      }

  // Demo-Tempo: langsam genug, dass Fluss und Glühen in der Oberfläche sichtbar werden.
  await new Promise((r) => setTimeout(r, Number(process.env.STUB_DELAY_MS || 900)))

  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({
    id: 'stub',
    object: 'chat.completion',
    choices: [{ index: 0, message, finish_reason: afterTool ? 'stop' : 'tool_calls' }],
    usage: { prompt_tokens: 120, completion_tokens: 90 },
  }))
})

server.listen(PORT, '127.0.0.1', () => console.log(`stub: http://127.0.0.1:${PORT}/v1`))
