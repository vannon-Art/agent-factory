import test from 'node:test'
import assert from 'node:assert/strict'
import { add } from '../src/calc.mjs'

test('addiert zwei positive Zahlen', () => {
  assert.equal(add(2, 3), 5)
})

test('addiert negative Zahlen', () => {
  assert.equal(add(-2, -3), -5)
})
