// Battle-Kapazitaet (Audit): parallele Modellaufrufe des Panels waren fuer die
// Kapazitaetsplanung unsichtbar. Sie laufen durch dieselbe In-flight-Grenze,
// die ihr Pin deklariert (`inflightLimit` je Provider/Modell): wer keinen
// Slot hat, wartet sichtbar im Trace statt die Grenze zu umfahren. Ohne
// Limit bleibt alles wie bisher.
const battleInflight = new Map()
const battleWaiters = new Map()

async function acquireBattleSlot(pin, traceFn, missionId) {
  const limit = Number(pin?.capabilities?.inflightLimit) || 0
  if (!limit) return () => {}
  const key = `${pin.provider}/${pin.model}`
  if ((battleInflight.get(key) || 0) >= limit) {
    await traceFn('battle.capacity_wait', {
      provider: pin.provider, model: pin.model, limit, missionId: missionId || null,
    })
    await new Promise((resolve) => {
      const queue = battleWaiters.get(key) || []
      queue.push(resolve)
      battleWaiters.set(key, queue)
    })
  }
  battleInflight.set(key, (battleInflight.get(key) || 0) + 1)
  let released = false
  return () => {
    if (released) return
    released = true
    const next = (battleInflight.get(key) || 0) - 1
    if (next > 0) battleInflight.set(key, next)
    else battleInflight.delete(key)
    const queue = battleWaiters.get(key) || []
    const resolve = queue.shift()
    if (queue.length) battleWaiters.set(key, queue)
    else battleWaiters.delete(key)
    if (resolve) resolve()
  }
}

export async function withBattleSlot(pin, traceFn, missionId, run) {
  const release = await acquireBattleSlot(pin, traceFn, missionId)
  try {
    return await run()
  } finally {
    release()
  }
}

// Sichtbarkeit fuer Status/API: wie viele Battle-Aufrufe laufen gerade.
export function battleInflightTotal() {
  let total = 0
  for (const value of battleInflight.values()) total += value
  return total
}
