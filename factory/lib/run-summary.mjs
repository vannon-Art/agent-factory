// Der Status eines Testlaufs als reine Rechnung: `pass`, `fail`, `skip`,
// `not_run` und die eine Frage, die zaehlt — darf dieser Lauf als Messung in die
// Doku? Ein Lauf mit Skips ist nicht gruen. Ein Lauf mit `not_run` ist nicht
// vollstaendig. Beides steht im Status, statt sich hinter einer PASS-Zahl zu
// verstecken.
//
// Diese Datei ist die einzige Wahrheit fuer die Ableitung. `verify.mjs` schreibt
// die Zeilen; die Regel steht hier einmal.
export const SUMMARY_PREFIX = 'SUMMARY  status'

/**
 * @param {{pass?: number, fail?: number, skip?: number, notRun?: number, skips?: Array<{key: string, reason: string}>}} input
 */
export function classifyRun({ pass = 0, fail = 0, skip = 0, notRun = 0, skips = [] } = {}) {
  const counts = {
    pass: Math.max(0, Number(pass) || 0),
    fail: Math.max(0, Number(fail) || 0),
    skip: Math.max(0, Number(skip) || 0),
    notRun: Math.max(0, Number(notRun) || 0),
  }
  const complete = counts.fail === 0 && counts.skip === 0 && counts.notRun === 0
  return {
    ...counts,
    complete,
    // Nur ein vollstaendiger, fehlerfreier Lauf ist eine Messung. `not_run > 0`
    // heisst: ein Teil ist abgebrochen, ohne zu zaehlen.
    adoptable: complete,
    statusLine: `${SUMMARY_PREFIX} pass=${counts.pass} fail=${counts.fail} skip=${counts.skip} not_run=${counts.notRun} run=${complete ? 'complete' : 'incomplete'}`,
    skipLine: counts.skip
      ? `SUMMARY  skips=${skips.map((entry) => `${entry.key}(${entry.reason})`).join(' | ')}`
      : null,
    verdict: complete
      ? 'complete'
      : counts.fail > 0 ? 'failed' : counts.skip > 0 ? 'incomplete: skip' : 'incomplete: not_run',
  }
}

/**
 * Liest die Statuszeile aus einem Lauf-Log. Alte Logs ohne diese Zeile liefern
 * `null` — sie sind dann keine belegte Quelle fuer die neue Regel.
 */
export function parseRunStatus(text = '') {
  const status = String(text).match(/^SUMMARY {2}status pass=(\d+) fail=(\d+) skip=(\d+) not_run=(\d+) run=(complete|incomplete)\s*$/m)
  const skips = String(text).match(/^SUMMARY {2}skips=(.+)$/m)
  const list = skips
    ? skips[1].split('|').map((part) => part.trim()).filter(Boolean).map((part) => {
      const at = part.indexOf('(')
      return at === -1
        ? { key: part, reason: '' }
        : { key: part.slice(0, at).trim(), reason: part.slice(at + 1, part.lastIndexOf(')')).trim() }
    })
    : []
  if (!status) return { pass: null, fail: null, skip: null, notRun: null, complete: null, skips: list }
  return {
    pass: Number(status[1]),
    fail: Number(status[2]),
    skip: Number(status[3]),
    notRun: Number(status[4]),
    complete: status[5] === 'complete',
    skips: list,
  }
}
