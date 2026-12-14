// Kein eigenstaendiger Runner: Fallmodul fuer die `rotation`-Suite, aufgerufen
// in `factory/test/rotation.mjs:255`. Einzeln ausgefuehrt definiert diese Datei
// nur `run429Fallback` und endet mit 0 PASS-Zeilen.
// Echter 429-Pfad fuer die Rotation: Stub-Provider liefert auf NVIDIA 429,
// der Daemon muss auf Agnes wechseln, den Job mit dem Agnes-Modell persistieren
// und NVIDIA als fehlgeschlagen, Agnes als erfolgreich scoren. Kein Mock der
// Router-Entscheidung: der Job läuft durch llm.chat() und die echte Queue.
import http from 'node:http'
import { startDaemon } from './daemon-fixture.mjs'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function contractFor() {
  return {
    role: 'thinker',
    status: 'complete',
    summary: '429-Rotation: Fallback auf Agnes erfolgreich.',
    scope: 'Routing-Fallback pruefen.',
    acceptance: 'Job complete, Provider Agnes, NVIDIA-Fehler gescort.',
    evidence: ['factory/config.json:1'],
    board: {
      state: 'idle',
      summary: '429-Fallback abgeschlossen.',
      openTasks: [],
      knownIssues: [],
      checked: ['thinker', 'orchestrator'],
      handoff: 'Keine offenen Punkte.',
    },
  }
}

function startStub() {
  return http.createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    let parsed = {}
    // Testaufbau: Fehler absichtlich ignoriert
    try { parsed = JSON.parse(raw) } catch {}
    const messages = parsed.messages || []
    const text = messages.map((message) => (typeof message.content === 'string' ? message.content : '')).join('\n')
    const hasTool = messages.some((message) => message.role === 'tool')
    const model = String(parsed.model || '')

    if (model.startsWith('nvidia/') && text.includes('429-ROTATION')) {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'rate limited by rotation stub' } }))
      return
    }
    if (!hasTool) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        id: 'rotation-429-tool',
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: null,
            tool_calls: [{ id: 'rotation-429-1', type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'factory/config.json' }) } }],
          },
          finish_reason: 'tool_calls',
        }],
        usage: { prompt_tokens: 5, completion_tokens: 5 },
      }))
      return
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      id: 'rotation-429-contract',
      choices: [{
        index: 0,
        message: {
          role: 'assistant',
          content: `Bericht.\n\nCONTRACT:\n\`\`\`json\n${JSON.stringify(contractFor(), null, 2)}\n\`\`\``,
        },
        finish_reason: 'stop',
      }],
      usage: { prompt_tokens: 8, completion_tokens: 12 },
    }))
  })
}

export async function run429Fallback({ root, dataDir, breakFallback = false }) {
  const stub = startStub()
  await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve))
  const stubBase = `http://127.0.0.1:${stub.address().port}/v1`
  const env = {
    ...process.env,
    FACTORY_PROVIDER: 'nvidia',
    FACTORY_MODEL: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    FACTORY_WORKERS: '1',
    FACTORY_RPM_LIMIT: '100',
    FACTORY_BASE_URL: stubBase,
    AGNES_BASE_URL: stubBase,
    NVIDIA_API_KEY: 'nvapi-rotation-429-123456',
    // S1: Kein Schalter mehr. Ohne Key ist Agnes kein Kandidat der Rangfolge.
    AGNES_API_KEY: breakFallback ? '' : 'agnes-rotation-429-123456',
    NVIDIA_NIM_API_KEY: '',
    NVIDIA_API_KEYS: '',
    FACTORY_API_KEY: '',
    AGENT_KEYS: '',
    AGENT_KEYS_FILE: '',
    GROQ_API_KEY: '',
    OPENROUTER_API_KEY: '',
  }
  const daemon = await startDaemon({ root, dataDir, name: '429', env, attempts: 80 })
  const { base, port: daemonPort } = daemon
  const log = () => daemon.log()
  try {
    await daemon.ready()

    const headers = { 'content-type': 'application/json', origin: base }
    // Der Daemon startet mit frischer DB: ohne Pool-Eintrag ist weder das
    // gepinnte NVIDIA-Modell noch der Agnes-Fallback routbar. Der Test baut
    // den Pool ueber dieselbe API auf, die auch der Betreiber benutzt.
    for (const entry of [
      { provider: 'nvidia', model: 'nvidia/nemotron-3.5-lightning-30b-a3b', pool: true },
      { provider: 'agnes', model: 'agnes-2.5-flash', pool: true },
    ]) {
      const seeded = await fetch(`${base}/api/config/models`, {
        method: 'POST',
        headers,
        body: JSON.stringify(entry),
      })
      if (!seeded.ok) throw new Error(`Pool-Seed HTTP ${seeded.status}: ${(await seeded.text()).slice(0, 200)}`)
    }
    const queuedResponse = await fetch(`${base}/api/jobs`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        role: 'thinker',
        task: '429-ROTATION: pruefe den Wechsel auf einen freien Provider.',
        model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      }),
    })
    if (!queuedResponse.ok) throw new Error(`429-Job HTTP ${queuedResponse.status}: ${(await queuedResponse.text()).slice(0, 300)}`)
    const queued = await queuedResponse.json()

    // Der Status-Poll ist ein Health-Abruf auf Loopback, keine Produktzusage:
    // 1000 ms waren eine Host-Annahme. Unter Last (OneDrive-Wurzel, volle
    // Suite) haelt der Daemon den Event-Loop kurz an — der Abort brach den
    // ganzen Fall ab, obwohl der Job weiterlief. Jetzt 5000 ms pro Abruf, und
    // ein Abort zaehlt als verpasster Versuch statt als Fehlschlag. Das
    // Gesamtbudget (200 Runden) und die Haenge-Meldung bleiben.
    let job = null
    let aborts = 0
    for (let attempt = 0; attempt < 200; attempt += 1) {
      let response
      try {
        response = await fetch(`${base}/api/jobs/${encodeURIComponent(queued.id)}`, { signal: AbortSignal.timeout(5000) })
      } catch (error) {
        if (error.name !== 'AbortError' && error.name !== 'TimeoutError') throw error
        aborts += 1
        await sleep(100)
        continue
      }
      job = await response.json()
      if (job.state !== 'running' && job.state !== 'queued') break
      await sleep(100)
    }
    if (!job || job.state === 'running' || job.state === 'queued') throw new Error(`429-Job haengt: ${JSON.stringify(job)?.slice(0, 300)} (Aborts: ${aborts})`)
    if (job.state !== 'complete' || job.exit !== 0) throw new Error(`429-Job nicht complete: ${job.state}/${job.exit} ${job.error || job.contractError || ''} ${(job.resultPreview || '').slice(0, 500)} LOG=${log().slice(-500)}`)
    if (job.provider !== 'agnes') throw new Error(`Fallback nicht persistiert: ${job.provider}/${job.model}`)
    if (!String(job.model || '').includes('agnes')) throw new Error(`Agnes-Modell nicht persistiert: ${job.model}`)

    const traceResponse = await fetch(`${base}/api/trace?limit=500`, { signal: AbortSignal.timeout(2000) })
    const trace = await traceResponse.json()
    const fallback = trace.events.find((event) => event.type === 'routing.fallback' && event.jobId === queued.id)
    if (!fallback || fallback.von !== 'nvidia' || fallback.nach !== 'agnes' || fallback.grund !== 'rpm_limit') {
      throw new Error(`Fallback-Trace falsch: ${JSON.stringify(fallback || null)}`)
    }
    // S4: Scores kommen aus terminalen JOBS, nicht aus Route-Versuchen. Der 429
    // ist ein Fallback INNERHALB desselben Jobs (der Job endet als agnes), also
    // gibt es fuer nvidia gar kein Job-Ergebnis. Ein 429 ist kein Qualitaets-
    // urteil und darf NVIDIA weder als Fehlschlag noch als Lieferung anrechnen.
    // Dass der 429 passiert ist, beweist der Trace oben (routing.fallback,
    // von nvidia nach agnes, grund rpm_limit) — nicht eine Score-Zeile.
    // Die fruehere Forderung `nvidia.failures >= 1` war die alte
    // Versuch-Zaehlung und widersprach `live.scores_jobs_only` (routing-live).
    const scoresResponse = await fetch(`${base}/api/model-scores`, { signal: AbortSignal.timeout(2000) })
    const scores = await scoresResponse.json()
    const nvidia = scores.scores.find((entry) => entry.provider === 'nvidia')
    const agnes = scores.scores.find((entry) => entry.provider === 'agnes')
    if (nvidia && (nvidia.failures !== 0 || nvidia.contractRejectRate !== 0)) {
      throw new Error(`429 als Modellurteil gescort: ${JSON.stringify(nvidia)}`)
    }
    if (!agnes || agnes.failures !== 0) throw new Error(`Agnes unerwartet bestraft: ${JSON.stringify(agnes || null)}`)
    return `nvidia=unbewertet agnes=${job.model} job=${job.id.slice(-6)}`
  } finally {
    await daemon.stop().catch(() => {})
    await new Promise((resolve) => stub.close(resolve))
  }
}
