// Misst die Tail-Streuung des CVaR ueber eine wachsende Stichprobe.
//
// Frage: ab welchem n aendert sich `cvar` beim naechsten Lauf um weniger als
// `CVAR_STABILITY_EPSILON`? Die Zeilen entstehen durch dieselbe Buchung wie im
// Betrieb (`recordAgentWorkTelemetry`), nicht durch direktes INSERT. Ohne
// Provider-Keys sind das synthetische Laeufe durch den echten Pfad; der Bericht
// nennt das ausdruecklich, damit niemand sie fuer Betriebsmessungen haelt.
//
// Die Messung reicht NICHT `CVAR_MIN_SAMPLES` an `cvarLowerTail` durch. Wer die
// Reihe erst ab der Zahl anfangen laesst, die sie belegen soll, misst nur die
// eigene Voraussetzung: unter der Schwelle gibt es `null`, also ist "stabil ab
// der Schwelle" zwangslaeufig. `cvarStability` rechnet deshalb mit einem
// eigenen Mindest-n und meldet `stableFrom` als Ergebnis.
//
// Aufruf: node factory/tools/cvar-sample-size.mjs [--write]
// Writes: factory/data/analytics/cvar-stichprobe.md (mit --write)
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CVAR_SAMPLE_CASES, cvarSampleJob } from '../lib/analytics/cvar-sample.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const DOC = 'factory/data/analytics/cvar-stichprobe.md'
const CASES = CVAR_SAMPLE_CASES

const TMP = mkdtempSync(path.join(os.tmpdir(), 'factory-cvar-'))
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'cvar.db')

const { run, closeDb } = await import('../lib/db.mjs')
const { recordAgentWorkTelemetry } = await import('../lib/skill-telemetry.mjs')
const { cvarLowerTail } = await import('../lib/analytics/risk.mjs')
const { CVAR_STABILITY_EPSILON, cvarStability, CVAR_MIN_SAMPLES } = await import('../lib/analytics/risk.mjs')

const now = new Date().toISOString()
const stamp = now.slice(0, 10)

try {
  run("INSERT INTO agents (id, role, owner, state, jobs, tokens, created_at) VALUES ('ag-cvar', 'editor', 'messwerkzeug', 'active', 0, 0, ?)", now)
  const scores = []
  for (let index = 1; index <= CASES; index += 1) {
    const booked = recordAgentWorkTelemetry(cvarSampleJob(index, now), { agentId: 'ag-cvar' })
    scores.push(Number(booked.quality_score))
  }
  const stability = cvarStability(scores)
  const overall = cvarLowerTail(scores)
  const sorted = [...scores].sort((a, b) => a - b)
  const median = sorted.length % 2
    ? sorted[(sorted.length - 1) / 2]
    : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2

  const withValue = stability.measured
  const last = withValue.at(-1)
  const stable = stability.stableFrom
  const lines = [
    '# CVaR: Tail-Streuung und Mindeststichprobe',
    '',
    `Gemessen am ${stamp} von \`factory/tools/cvar-sample-size.mjs\`.`,
    `Quelle: \`${DOC}\` (erzeugt mit \`--write\`), nicht von Hand gepflegt.`,
    '',
    '## Was hier gemessen wurde — und was nicht',
    '',
    `Die ${CASES} Zeilen entstehen durch dieselbe Buchung wie im Betrieb`,
    '(`recordAgentWorkTelemetry`), nicht durch direktes INSERT. Ohne API-Key',
    'liefert die Fabrik keine echten Modell-Laeufe: das sind **synthetische',
    'Laeufe durch den echten Pfad**, keine Betriebsmessung. Jeder vierte Lauf ist',
    'schlecht, im Wechsel: gesperrt ohne Contract, gesperrt mit Contract-Feldern,',
    'Warnung mit duennem Nachweis. Von den guten Laeufen hat jeder siebte nur',
    'einen Evidence-Eintrag statt vier. Der Tail besteht damit aus drei',
    'verschiedenen Werten und kann wirklich schwanken.',
    '',
    `Stabilitaetsschwelle: \`CVAR_STABILITY_EPSILON = ${CVAR_STABILITY_EPSILON}\` (ein`,
    'Prozentpunkt im schlechtesten Tail).',
    '',
    '## Kennzahlen des Laufs',
    '',
    `- median: ${median.toFixed(4)}`,
    `- CVaR (Tail ${Math.round(overall.alpha * 100)} %, ${overall.tail} Zeilen): ${overall.value}`,
    `- Messungen mit Wert: ${withValue.length} von ${CASES}; gemessen ab n=${stability.minSamples} (eigener Mindestwert, nicht \`CVAR_MIN_SAMPLES\`)`,
    `- letzte Aenderung bei n=${last?.n}: ${last?.delta === null ? '—' : last.delta}`,
    `- stabil ab n: ${stable === null ? '**nicht erreicht** (jede weitere Zeile bewegt den Tail noch)' : stable}`,
    '',
    '## Nachtrag: die alte Messung war zirkulaer',
    '',
    'Der fruehere Lauf reichte `CVAR_MIN_SAMPLES = 36` an `cvarLowerTail` durch.',
    'Unter 36 gab es damit nie einen Wert, und die Reihe begann erst bei n=36.',
    '"Stabil ab 36" war deshalb die Voraussetzung der Messung und nicht ihr',
    'Ergebnis; der Commit hat den Wert nicht belegt, sondern wiederholt. Die',
    `Messung laeuft jetzt mit einem eigenen Mindest-n (hier ${stability.minSamples}) und meldet`,
    '`stableFrom` als Ergebnis. `CVAR_MIN_SAMPLES` ist die Mindeststichprobe der',
    'Anzeige, nicht die Bedingung der Messung.',
    '',
    '## Tabelle',
    '',
    '| n | cvar | delta zum vorherigen n |',
    '|---:|---:|---:|',
    ...stability.rows.map((row) => `| ${row.n} | ${row.cvar === null ? 'null' : row.cvar} | ${row.delta === null ? '—' : row.delta} |`),
    '',
    '## Was daraus fuer die Mindeststichprobe folgt',
    '',
    stable === null
      ? [
          `Bei dieser Mischung bleibt die Reihe bis n=${CASES} in Bewegung; ein stabiles n`,
          'ist nicht belegt. Damit ist auch `CVAR_MIN_SAMPLES` nicht als Messung',
          'belegt, sondern eine Setzung. Wer die Zahl belegen will, braucht einen',
          'Lauf mit echten Modell-Ergebnissen (siehe `todo.md`).',
        ].join('\n')
      : stable >= CASES
      ? [
          `Die Reihe wird erst am Rand der Stichprobe stabil (${stable} von ${CASES}); mehr`,
          'Zeilen koennten sie weiter verschieben. Die Zahl ist eine Messung mit',
          'Datum und keine Wahrheit. `CVAR_MIN_SAMPLES` ist die Mindeststichprobe der',
          'Anzeige, nicht die Bedingung der Messung.',
        ].join('\n')
      : stable > CVAR_MIN_SAMPLES
      ? [
          `Ab n=${stable} bleibt jede weitere Aenderung unter ${CVAR_STABILITY_EPSILON}. Die`,
          `Schwelle \`CVAR_MIN_SAMPLES = ${CVAR_MIN_SAMPLES}\` liegt **darunter** und ist fuer diese`,
          `Mischung zu klein; der Wert steht hier als offener Punkt, nicht als`,
          'stiller Deckel.',
        ].join('\n')
      : [
          `Ab n=${stable} bleibt jede weitere Aenderung unter ${CVAR_STABILITY_EPSILON}. Die`,
          `Schwelle \`CVAR_MIN_SAMPLES = ${CVAR_MIN_SAMPLES}\` liegt ${stable === CVAR_MIN_SAMPLES ? 'genau darauf' : 'darueber'}`,
          `und ist fuer diese Mischung ${stable === CVAR_MIN_SAMPLES ? 'damit belegt' : 'konservativ, aber gedeckt'}.`,
        ].join('\n'),
    '',
  ]
  const text = `${lines.join('\n')}\n`
  process.stdout.write(text)
  if (process.argv.includes('--write')) {
    const target = path.join(ROOT, DOC)
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, text)
    console.log(`[cvar-sample-size] geschrieben: ${DOC}`)
  } else {
    console.log('[cvar-sample-size] Lauf ohne --write; Doku unveraendert.')
  }
} finally {
  closeDb()
  // Aufraeumen: das Temp-Verzeichnis soll weg sein; ein Fehler aendert das Ergebnis nicht.
  try { rmSync(TMP, { recursive: true, force: true }) } catch {}
}
