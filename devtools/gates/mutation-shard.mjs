// Shard-Helfer des Mutations-Gates: gewichtsbasierte, scope-gruppierte
// Verteilung und CRLF-toleranter Textvergleich. Dieselbe Mutantenmenge landet
// auf jeder Plattform im selben Shard, auch wenn Manifest-Reihenfolgen sich
// unterscheiden; grosse Scopes werden nur so weit geteilt wie noetig.

export const toLf = (text) => String(text).replace(/\r\n/g, '\n')

export function parseShardArg(argv) {
  const args = Array.isArray(argv) ? argv.map(String) : []
  const index = args.indexOf('--shard')
  if (index === -1) return { spec: '', index: 0, total: 0, error: '' }
  const value = args[index + 1]
  const match = typeof value === 'string' ? /^(\d+)\/(\d+)$/.exec(value.trim()) : null
  if (!match) return { spec: value || '', index: 0, total: 0, error: '--shard verlangt i/n mit 1 <= i <= n.' }
  const part = Number(match[1])
  const total = Number(match[2])
  if (!Number.isInteger(part) || !Number.isInteger(total) || total < 1 || part < 1 || part > total) {
    return { spec: value, index: 0, total: 0, error: '--shard verlangt i/n mit 1 <= i <= n.' }
  }
  return { spec: `${part}/${total}`, index: part, total, error: '' }
}

const weightOf = (mutant) => {
  const weight = Number(mutant?.weight)
  return Number.isFinite(weight) && weight > 0 ? weight : 1
}

const keyOf = (mutant) => `${mutant?.manifest || ''}\u0000${mutant?.id || ''}`

export function partitionMutants(mutants, shard) {
  const list = Array.isArray(mutants) ? mutants : []
  if (!shard || !shard.total) return mutants
  const count = shard.total
  const totalWeight = list.reduce((sum, mutant) => sum + weightOf(mutant), 0)
  const cap = Math.ceil(totalWeight / count)
  const groups = new Map()
  list.forEach((mutant, index) => {
    const raw = typeof mutant?.scope === 'string' ? mutant.scope.trim() : ''
    const key = raw || `\u0000${keyOf(mutant)}\u0000${index}`
    if (!groups.has(key)) groups.set(key, { key, items: [], weight: 0 })
    const group = groups.get(key)
    group.items.push(mutant)
    group.weight += weightOf(mutant)
  })
  const units = []
  for (const group of groups.values()) {
    const items = [...group.items].sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : keyOf(a) > keyOf(b) ? 1 : 0))
    if (items.length > 1 && group.weight > cap) {
      for (const item of items) units.push({ key: keyOf(item), weight: weightOf(item), items: [item] })
    } else {
      units.push({ key: group.key, weight: group.weight, items })
    }
  }
  units.sort((a, b) => b.weight - a.weight || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  const buckets = Array.from({ length: count }, () => ({ load: 0, items: [] }))
  for (const unit of units) {
    let target = buckets[0]
    for (let index = 1; index < buckets.length; index += 1) {
      if (buckets[index].load < target.load) target = buckets[index]
    }
    target.load += unit.weight
    target.items.push(...unit.items)
  }
  const chosen = buckets[shard.index - 1] || { items: [] }
  return [...chosen.items].sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : keyOf(a) > keyOf(b) ? 1 : 0))
}
