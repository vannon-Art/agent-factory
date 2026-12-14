// Statistik ohne Bibliothek: Mittel, Streuung, gepaartes Bootstrap und die
// Fallzahl, die noetig waere, um den gemessenen Unterschied von Rauschen zu
// trennen. Alles deterministisch ueber einen Seed.
export function mean(values) {
  const list = values.filter((value) => Number.isFinite(value))
  return list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null
}

export function sd(values) {
  const list = values.filter((value) => Number.isFinite(value))
  if (list.length < 2) return null
  const center = mean(list)
  const variance = list.reduce((sum, value) => sum + (value - center) ** 2, 0) / (list.length - 1)
  return Math.sqrt(variance)
}

export function rng(seed = 1) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

export function percentile(sorted, fraction) {
  if (!sorted.length) return null
  const at = (sorted.length - 1) * fraction
  const low = Math.floor(at)
  const high = Math.ceil(at)
  if (low === high) return sorted[low]
  return sorted[low] + (sorted[high] - sorted[low]) * (at - low)
}

export function bootstrapCI(values, { seed = 1, iterations = 2000, fraction = 0.95 } = {}) {
  const list = values.filter((value) => Number.isFinite(value))
  if (list.length < 2) return { low: null, high: null, n: list.length, iterations: 0, note: 'zu wenige Paare' }
  const random = rng(seed)
  const means = []
  for (let round = 0; round < iterations; round += 1) {
    let sum = 0
    for (let index = 0; index < list.length; index += 1) sum += list[Math.floor(random() * list.length)]
    means.push(sum / list.length)
  }
  means.sort((a, b) => a - b)
  const tail = (1 - fraction) / 2
  return { low: percentile(means, tail), high: percentile(means, 1 - tail), n: list.length, iterations, note: null }
}

export function excludesZero(ci) {
  return Boolean(ci && Number.isFinite(ci.low) && Number.isFinite(ci.high) && (ci.low > 0 || ci.high < 0))
}

export function intervalLabel(ci, unit = '') {
  if (!ci || !Number.isFinite(ci.low) || !Number.isFinite(ci.high)) return 'n/a'
  return `[${format(ci.low)}${unit}; ${format(ci.high)}${unit}]`
}

export function format(value, digits = 3) {
  if (!Number.isFinite(value)) return 'n/a'
  return String(Number(value.toFixed(digits)))
}

export function requiredRuns(spread, difference, z = 1.96) {
  if (!Number.isFinite(spread) || !Number.isFinite(difference) || difference === 0) return null
  if (spread === 0) return 1
  return Math.max(2, Math.ceil(((z * spread) / Math.abs(difference)) ** 2))
}

export function wilson(success, n, z = 1.96) {
  if (!n) return { rate: null, low: null, high: null }
  const p = success / n
  const denominator = 1 + (z * z) / n
  const center = (p + (z * z) / (2 * n)) / denominator
  const spread = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denominator
  return { rate: p, low: Math.max(0, center - spread), high: Math.min(1, center + spread) }
}
