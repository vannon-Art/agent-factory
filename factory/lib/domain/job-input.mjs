// Form-Regeln fuer Job-Eingaben. Eine Quelle fuer beide Tueren: der HTTP-Pfad
// (`factory/server.mjs`) und die internen Aufrufer (Mission, Manager, Schwarm)
// ueber `enqueueBatch`. Ohne diese gemeinsame Pruefung ist nur das Haus
// bewacht, nicht die Hintertuer.
//
// Grenzen bewusst grosszuegig: 100k Zeichen Task und 20k Zeichen context
// reichen fuer jeden echten Auftrag und halten die DB-Zeile im Rahmen.
//
// Die Session-Existenz ist bewusst NICHT hier: intern gibt es Mission-Sessions,
// die an der HTTP-Tuer nichts zu suchen haben. Diese Pruefung bleibt dort.
export const JOB_TASK_MAX = 100_000
export const JOB_CONTEXT_MAX = 20_000
// Dieselbe Grenze fuer jede Tuer. Vorher pruefte nur der Missionspfad 4000
// Zeichen; ein Dispatch konnte beliebig viel schreiben.
export const JOB_ACCEPTANCE_MAX = 4_000

export function jobShapeProblem(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { feld: 'body', text: 'Job-Body muss ein Objekt sein' }
  }
  const task = body.task
  if (typeof task !== 'string' || !task.trim()) return { feld: 'task', text: 'task fehlt oder ist leer' }
  if (task.length > JOB_TASK_MAX) return { feld: 'task', text: `task zu lang (${task.length} > ${JOB_TASK_MAX} Zeichen)` }
  const role = body.role
  if (typeof role !== 'string' || !role.trim()) return { feld: 'role', text: 'role fehlt' }
  if (body.model !== undefined && body.model !== null && typeof body.model !== 'string') {
    return { feld: 'model', text: 'model muss ein String sein' }
  }
  // Die Abnahme ist Text, kein Objekt und keine Zahl. Laenge und Typ gelten
  // fuer HTTP, Dispatch, Mission und Schwarm gleich.
  if (body.acceptance !== undefined && body.acceptance !== null) {
    if (typeof body.acceptance !== 'string') return { feld: 'acceptance', text: 'acceptance muss ein String sein' }
    if (body.acceptance.length > JOB_ACCEPTANCE_MAX) {
      return { feld: 'acceptance', text: `acceptance zu lang (${body.acceptance.length} > ${JOB_ACCEPTANCE_MAX} Zeichen)` }
    }
  }
  if (body.context !== undefined && body.context !== null) {
    // Bestands-Clients schicken einen String; Objekte sind erlaubt und werden
    // serialisiert. Alles andere (Array, Zahl, Boolean) ist kein Kontext.
    const isObject = typeof body.context === 'object' && !Array.isArray(body.context)
    if (typeof body.context !== 'string' && !isObject) {
      return { feld: 'context', text: 'context muss String oder Objekt sein' }
    }
    const size = typeof body.context === 'string' ? body.context.length : JSON.stringify(body.context).length
    if (size > JOB_CONTEXT_MAX) return { feld: 'context', text: `context zu gross (${size} > ${JOB_CONTEXT_MAX} Zeichen)` }
  }
  return null
}
