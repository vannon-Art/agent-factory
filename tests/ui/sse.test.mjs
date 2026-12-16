// SSE-Parser der UI: Frames kommen stueckweise an, Kommentare und Pings
// duerfen keine Ereignisse erfinden, die ID wird zur Sequenznummer.
import { test, eq, ok } from '../helpers/harness.mjs'
import { createSseParser } from '../../factory/app/client/sse.mjs'

export const required = [
  'ui.sse.single_frame',
  'ui.sse.split_chunks',
  'ui.sse.comment_ping_ignored',
  'ui.sse.multiline_data',
  'ui.sse.non_numeric_id_null',
  'ui.sse.incomplete_frame_kept',
  'ui.sse.reset_clears_buffer',
]

function collect() {
  const frames = []
  return { frames, parser: createSseParser((frame) => frames.push(frame)) }
}

test('ui.sse.single_frame', () => {
  const { frames, parser } = collect()
  parser.push('id: 4\nevent: job.started\ndata: {"seq":4,"type":"job.started"}\n\n')
  eq(frames.length, 1)
  eq(frames[0].seq, 4)
  eq(frames[0].event, 'job.started')
  eq(frames[0].data, { seq: 4, type: 'job.started' })
})

test('ui.sse.split_chunks', () => {
  const { frames, parser } = collect()
  parser.push('id: 5\nevent: job.assigned\nda')
  eq(frames.length, 0)
  parser.push('ta: {"seq":5,"type":"job.assigned"}\n')
  eq(frames.length, 0)
  parser.push('\n')
  eq(frames.length, 1)
  eq(frames[0].seq, 5)
  parser.push('id: 6\nevent: message.delivered\ndata: {"seq":6}\n\nid: 7\nevent: message.delivered\ndata: {"seq":7}\n\n')
  eq(frames.map((frame) => frame.seq), [5, 6, 7])
})

test('ui.sse.comment_ping_ignored', () => {
  const { frames, parser } = collect()
  parser.push(': ping\n\n')
  parser.push(': keepalive\n\n')
  eq(frames.length, 0)
  parser.push('id: 1\nevent: message.delivered\ndata: {"seq":1}\n\n')
  eq(frames.length, 1)
})

test('ui.sse.multiline_data', () => {
  const { frames, parser } = collect()
  parser.push('id: 9\nevent: message.delivered\ndata: {"seq":9,\ndata: "type":"message.delivered"}\n\n')
  eq(frames.length, 1)
  eq(frames[0].data, { seq: 9, type: 'message.delivered' })
  eq(frames[0].event, 'message.delivered')
})

test('ui.sse.non_numeric_id_null', () => {
  const { frames, parser } = collect()
  parser.push('id: abc\nevent: message.delivered\ndata: {"seq":2}\n\n')
  eq(frames[0].seq, null)
  parser.push('event: message.delivered\ndata: {"seq":3}\n\n')
  eq(frames[1].seq, null)
  eq(frames[1].event, 'message.delivered')
})

test('ui.sse.incomplete_frame_kept', () => {
  const { frames, parser } = collect()
  parser.push('id: 11\nevent: job.started\ndata: {"seq":11')
  eq(frames.length, 0)
  parser.push(',"type":"job.started"}\n\n')
  eq(frames.length, 1)
  eq(frames[0].seq, 11)
  // Daten ohne JSON sind kein Ereignis, sondern werden als Rohtext gemeldet.
  parser.push('id: 12\nevent: message.delivered\ndata: kein json\n\n')
  eq(frames.length, 2)
  eq(frames[1].data, null)
  eq(frames[1].raw, 'kein json')
})

test('ui.sse.reset_clears_buffer', () => {
  const { frames, parser } = collect()
  parser.push('data: {"halb')
  parser.reset()
  parser.push('data: {"seq":20}\n\n')
  eq(frames.length, 1)
  eq(frames[0].data, { seq: 20 })
  ok(typeof parser.reset === 'function')
})
