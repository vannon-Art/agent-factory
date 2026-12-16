import { test } from '../../../helpers/harness.mjs'

export const required = ['meta.fx.haengt']

test('meta.fx.haengt', async () => {
  // Ein offener Timer haelt den Kindprozess am Leben, bis der Runner ihn killt.
  await new Promise((resolve) => setTimeout(resolve, 60000))
})
