// Recovery fuer Exit 93: ein Job, dessen Prompt nicht ins Kontextbudget passt,
// endete bisher leer. Einmal wird der Kontext halbiert und der Job erneut
// eingereiht; erst wenn das nicht mehr hilft, bleibt es bei 93.
//
// Die Halbierung ist bewusst grob: der Job bekommt den Hinweis, fehlende
// Details per read_job_result nachzuladen, statt sie zu raten. "Einmal" gilt
// pro Job und Prozesslauf; nach einem Neustart ist ein weiterer Versuch
// moeglich, aber die Untergrenze verhindert, dass daraus eine Halbierungs-
// Schleife bis auf null wird.
export const CONTEXT_RECOVERY_FLOOR_BYTES = 1500

const recovered = new Set()

export function planContextRecovery(jobId, context = '', { floor = CONTEXT_RECOVERY_FLOOR_BYTES } = {}) {
  if (!jobId) return null
  if (recovered.has(jobId)) return null
  const bytes = Buffer.byteLength(String(context || ''), 'utf8')
  if (bytes <= floor) return null
  recovered.add(jobId)
  const target = Math.floor(bytes / 2)
  const halved = Buffer.from(String(context || ''), 'utf8').subarray(0, target).toString('utf8')
  const note = '\n\n[HINWEIS: Kontext nach Budget-Ueberschreitung auf die Haelfte gekuerzt. Fehlende Details per read_job_result nachladen, nicht raten.]'
  const next = halved + note
  return {
    context: next,
    fromBytes: bytes,
    toBytes: Buffer.byteLength(next, 'utf8'),
    budgetBytes: target,
  }
}

// Nur fuer Tests: der Prozesslauf beginnt ohne Merker.
export function resetContextRecovery() {
  recovered.clear()
}
