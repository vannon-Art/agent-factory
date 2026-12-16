import { test, eq } from '../../../helpers/harness.mjs'

export const required = ['meta.fx.fail_assert']

test('meta.fx.fail_assert', () => { eq(1 + 1, 3) })
