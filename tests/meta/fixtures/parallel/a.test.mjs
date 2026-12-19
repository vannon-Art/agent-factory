import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, ok } from '../../../helpers/harness.mjs'

// Beide Dateien warten auf die Flagge der anderen: nur mit zwei Arbeitern gruen.
const dir = path.join(os.tmpdir(), `factory-meta-parallel-${process.ppid}`)
const own = path.join(dir, 'a.flag')
const other = path.join(dir, 'b.flag')
const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

export const required = ['meta.fx.parallel_a']

test('meta.fx.parallel_a', () => {
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(own, '1')
  const deadline = Date.now() + 1500
  while (!fs.existsSync(other) && Date.now() < deadline) wait(10)
  ok(fs.existsSync(other), 'b.test.mjs muss gleichzeitig laufen')
})
