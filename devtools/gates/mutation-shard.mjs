// Shard-Helfer des Mutations-Gates: stabile Round-Robin-Verteilung und
// CRLF-toleranter Textvergleich, getrennt gehalten damit das Gate klein bleibt.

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

// Stabile Round-Robin-Verteilung: dieselbe Mutanten-ID landet auf Windows und
// Linux im selben Shard, auch wenn Manifest-Reihenfolgen sich unterscheiden.
export function partitionMutants(mutants, shard) {
  if (!shard || !shard.total) return mutants
  const sorted = [...mutants].sort((a, b) => {
    const left = `${a.manifest || ''}\u0000${a.id || ''}`
    const right = `${b.manifest || ''}\u0000${b.id || ''}`
    return left < right ? -1 : left > right ? 1 : 0
  })
  return sorted.filter((_, position) => position % shard.total === shard.index - 1)
}
