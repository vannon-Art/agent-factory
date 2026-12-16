import { test } from '../../../helpers/harness.mjs'

export const required = ['meta.fx.dynamic_outer']

test('meta.fx.dynamic_outer', () => {
  test('meta.fx.dynamic_inner', () => {})
})
