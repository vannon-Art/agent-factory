import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, ok } from '../../../helpers/harness.mjs'

// Gegenstueck zu a.test.mjs: erst parallele Ausfuehrung loest die Flagge ein.
const dir = path.join(os.tmpdir(), `factory-meta-parallel-${process.ppid}`)
const own = path.join(dir, 'b.flag')
const other = path.join(dir, 'a.flag')
const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

export const required = ['meta.fx.parallel_b']

test('meta.fx.parallel_b', () => {
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(own, '1')
  const deadline = Date.now() + 1500
  while (!fs.existsSync(other) && Date.now() < deadline) wait(10)
  ok(fs.existsSync(other), 'a.test.mjs muss gleichzeitig laufen')
})
