// Pflichtfall fuer den Herzschlag: jede Runde der Werkzeugschleife sendet ein
// job.tick-Ereignis mit Job-Id und steigender Schrittnummer, damit SSE und
// Buehne pulsieren, solange das Modell arbeitet - keine Stille mehr.
import { test, eq, ok } from '../helpers/harness.mjs'
import { runWithRoutes } from '../../factory/runtime/routing.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { cueSpecsFor } from '../../factory/app/client/stage-cues.mjs'
import { applyEvent, createUiState } from '../../factory/app/client/store.mjs'
import { validateEvent } from '../../factory/core/events.mjs'

export const required = ['runtime.heartbeat.tick_per_step']

function fakeLlm(replies) {
  let index = 0
  return { chat: async () => replies[Math.min(index++, replies.length - 1)] }
}

const route = { provider: { id: 'p', baseUrl: 'http://x' }, model: 'm', apiKey: null }

test('runtime.heartbeat.tick_per_step', () => {
  const log = createEventLog({ now: () => 1 })
  const ctx = { steps: 0, attempts: [] }
  const replies = [
    { content: '', toolCalls: [{ id: '1', name: 'list_files', arguments: '{}' }] },
    { content: 'Ergebnis', toolCalls: null },
  ]
  const tools = { definitions: [], execute: () => '{}' }
  return runWithRoutes({ llm: fakeLlm(replies), routes: [route], tools, messages: [], maxSteps: 4, timeoutMs: 1000, jobId: 'job-9', eventLog: log, ctx })
    .then((content) => {
      eq(content, 'Ergebnis')
      const ticks = log.list({}).filter((entry) => entry.type === 'job.tick')
      eq(ticks.length, 2, 'zwei Runden, zwei Herzschlaege')
      ok(ticks.every((entry) => entry.jobId === 'job-9'), 'jedes Tick traegt die Job-Id')
      eq(ticks[0].payload.seq, 1)
      eq(ticks[1].payload.seq, 2)
      // Cue-Spezifikation: aus dem Tick wird ein Paket auf der Auftragskante
      const spec = cueSpecsFor({ type: 'job.tick', jobId: 'job-9', payload: { seq: 2, tokens: 1540 } })
      eq(spec.length, 1)
      eq(spec[0].edgeType, 'job_role')
      eq(spec[0].nodeId, 'job:job-9')
      eq(spec[0].label, '2·1.5k')
      const plain = cueSpecsFor({ type: 'job.tick', jobId: 'job-9', payload: { seq: 3 } })
      eq(plain[0].label, '3')
      eq(cueSpecsFor({ type: 'job.tick', payload: { seq: 4 } }), [])
      const seq0 = cueSpecsFor({ type: 'job.tick', jobId: 'job-9', payload: { seq: 0 } })
      eq(seq0, [])
      // Store: job.tick setzt lastSeq fort, zaehlt nicht als skipped und
      // aendert keinen Job-Zustand.
      const base = createUiState()
      const after = applyEvent(base, { seq: 1, type: 'job.tick', jobId: 'job-9', at: 1, payload: { seq: 2, tokens: 900 } })
      eq(after.lastSeq, 1)
      eq(after.skipped || 0, 0)
      eq(Object.keys(after.jobs).length, 0)
      const bad = applyEvent(after, { seq: 2, type: 'job.tick', jobId: 'job-9', at: 1, payload: { seq: 0 } })
      eq(bad.lastSeq, 2)
      // Katalog: seq 0 ist ungueltig, tokens fehlen darf; die Validation
      // beweist die strenge Pruefung, die der Mutant aufweichen will.
      const zero = validateEvent({ id: 'e-1', type: 'job.tick', at: 1, seq: 1, jobId: 'job-9', payload: { seq: 0 } })
      eq(zero.ok, false)
      ok(zero.errors.some((entry) => entry.code === 'payload_field_invalid'))
      const good = validateEvent({ id: 'e-2', type: 'job.tick', at: 1, seq: 1, jobId: 'job-9', payload: { seq: 1, tokens: 1200 } })
      eq(good.ok, true)
    })
})
