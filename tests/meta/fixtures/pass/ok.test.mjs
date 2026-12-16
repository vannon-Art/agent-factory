import { test, eq } from '../../../helpers/harness.mjs'

export const required = ['meta.fx.pass_add', 'meta.fx.pass_text']

test('meta.fx.pass_add', () => { eq(1 + 1, 2) })
test('meta.fx.pass_text', () => { eq('a'.toUpperCase(), 'A') })
