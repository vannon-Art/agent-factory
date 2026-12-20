// Pflichtfall fuer die Tokens/s-Anzeige: nur echte usage-Zahlen des Anbieters
// zaehlen, der neueste Job mit Durchsatz gewinnt, fehlende Werte bleiben leer.
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { latestThroughput, throughputLabel } from '../../factory/app/client/throughput.mjs'

export const required = ['ui.throughput.latest_usage_and_label']

const usage = (tokensPerSecond, completion = 120, total = 300) => ({ usage: { tokensPerSecond, completion, total } })

test('ui.throughput.latest_usage_and_label', () => {
  eq(latestThroughput([]), null)
  eq(latestThroughput(null), null)
  eq(latestThroughput([{ id: 'a', state: 'complete', result: { contract: {} } }]), null, 'ohne usage bleibt es leer')
  eq(latestThroughput([{ id: 'a', result: { usage: { completion: 5 } } }]), null, 'ohne tokensPerSecond kein Wert')
  const jobs = [
    { id: 'alt', updatedAt: 10, result: usage(12.34) },
    { id: 'neu', updatedAt: 20, result: usage(48.7, 300, 800) },
    { id: 'kaputt', updatedAt: 30, result: { usage: { tokensPerSecond: 'viel' } } },
    { id: 'ohne', updatedAt: 40, result: { contract: { summary: 'Fertig.' } } },
    null,
  ]
  const entry = latestThroughput(jobs)
  eq(entry.jobId, 'neu')
  eq(entry.tokensPerSecond, 48.7)
  eq(entry.completionTokens, 300)
  eq(entry.totalTokens, 800)
  eq(entry.at, 20)
  const older = latestThroughput([{ id: 'x', updatedAt: 5, result: usage(9.99) }, { id: 'y', updatedAt: 50, result: {} }])
  eq(older.jobId, 'x', 'Jobs ohne usage verdraengen den letzten Messwert nicht')
  eq(older.tokensPerSecond, 10, 'Durchsatz wird auf eine Nachkommastelle gerundet')
  eq(throughputLabel(null), 'Tokens/s —')
  eq(throughputLabel(entry), 'Tokens/s 48.7')
  eq(throughputLabel({ tokensPerSecond: null }), 'Tokens/s —')
  includes(throughputLabel(older), '10.0')
  ok(throughputLabel(entry).startsWith('Tokens/s'))
  notOk(throughputLabel(entry).includes('undefined'))
})
