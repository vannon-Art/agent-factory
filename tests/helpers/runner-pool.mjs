// Kleiner Worker-Pool: fuehrt Aufgaben parallel aus und liefert Ergebnisse
// immer in Eingabereihenfolge, damit Ausgabe und Cache stabil bleiben.
export async function mapPool(items, limit, worker) {
  const results = new Array(items.length)
  const total = items.length
  const requested = Number.isInteger(limit) && limit > 0 ? limit : 1
  const width = Math.max(1, Math.min(requested, total || 1))
  let next = 0
  const lane = async () => {
    while (true) {
      const index = next
      next += 1
      if (index >= total) return
      results[index] = await worker(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: width }, lane))
  return results
}
