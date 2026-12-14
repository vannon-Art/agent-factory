// Die eine Fixture fuer die CVaR-Tail-Messung: 40 Buchungen durch den echten
// Pfad (`recordAgentWorkTelemetry`), nicht durch direktes INSERT.
//
// Werkzeug (`factory/tools/cvar-sample-size.mjs`) und Abnahme
// (`factory/test/analytics-risk.mjs`) benutzen dieselbe Reihe. Zwei Kopien
// wuerden auseinanderlaufen, und dann pruefte der Test eine andere Mischung,
// als das Werkzeug sie erzeugt.
//
// Jeder vierte Lauf ist schlecht, im Wechsel: gesperrt ohne Contract, Warnung
// mit Contract, fehlgeschlagen. Von den guten Laeufen hat jeder siebte nur
// einen Evidence-Eintrag statt vier. Der Tail besteht damit aus drei
// verschiedenen Werten und kann wirklich schwanken.
export const CVAR_SAMPLE_CASES = 40
const BAD_EVERY = 4

const BAD_VARIANTS = [
  { state: 'blocked', status: 'blocked', exit: 96, contract: '' },
  { state: 'complete', status: 'complete_with_errors', exit: 0, contract: { role: 'editor', status: 'complete_with_errors' } },
  { state: 'failed', status: 'failed', exit: 1, contract: '' },
]

export function cvarSampleJob(index, now = new Date().toISOString()) {
  const bad = index % BAD_EVERY === 0
  const variant = BAD_VARIANTS[(index / BAD_EVERY - 1) % BAD_VARIANTS.length]
  const thinGood = index % 7 === 0
  if (bad) {
    return {
      id: `cvar-job-${index}`, agent_id: 'ag-cvar', role: 'editor', job_kind: 'work',
      ...variant,
      task: 'Synthetischer Sperrfall fuer die Tail-Messung.',
      started_at: now, finished_at: now, created_at: now,
      contract: JSON.stringify(variant.contract),
    }
  }
  return {
    id: `cvar-job-${index}`, agent_id: 'ag-cvar', role: 'editor', job_kind: 'work',
    state: 'complete', status: 'complete', exit: 0,
    task: 'Synthetischer Erfolgsfall fuer die Tail-Messung in factory/lib/analytics/risk.mjs.',
    started_at: now, finished_at: now, created_at: now,
    contract: JSON.stringify({
      role: 'editor', status: 'complete', summary: 'Synthetischer Lauf.',
      evidence: thinGood
        ? ['factory/lib/analytics/risk.mjs:1']
        : ['factory/lib/analytics/risk.mjs:1', 'npm run test', 'suite gruen', 'log sauber'],
    }),
  }
}
