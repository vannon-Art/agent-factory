// Eine Mission ist ein Zustandsobjekt, kein Nebenlaeufigkeitswunder. Jede
// Mutation, die eine Stufe einordnet oder verwirft, laeuft durch diese Kette;
// sonst koennen PATCH und Heartbeat gleichzeitig zwei Stufenjobs einreihen.
// Der Lock ist ein prozessweites Singleton und liegt deshalb in einem eigenen
// Modul: die Aufrufer (mission.mjs, advance.mjs) teilen ihn, ohne sich zu
// importieren.
let missionLock = Promise.resolve()

export function withMissionLock(fn) {
  const next = missionLock.then(fn, fn)
  missionLock = next.then(() => {}, () => {})
  return next
}
