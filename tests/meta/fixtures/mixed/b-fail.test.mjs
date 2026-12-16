import { test } from '../../../helpers/harness.mjs'

export const required = ['meta.fx.mixed_fail']

test('meta.fx.mixed_fail', () => {
  throw new Error('absichtlich kaputt')
})
