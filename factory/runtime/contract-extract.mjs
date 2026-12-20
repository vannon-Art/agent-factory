// Ergebnisvertrag aus einer Modellantwort schaelen: Codebloecke zuerst, dann
// der letzte JSON-Block mit role oder status. Findet keinen Vertrag, gibt die
// Funktion null zurueck; die Runtime wertet das als Anbieterfehler.
export function extractContract(text) {
  const raw = String(text ?? '').trim()
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidates = [fenced?.[1], raw].filter((entry) => typeof entry === 'string' && entry.trim())
  for (const candidate of candidates) {
    const found = []
    for (let i = candidate.indexOf('{'); i >= 0; i = candidate.indexOf('{', i + 1)) {
      let depth = 0, inString = false, escape = false
      for (let j = i; j < candidate.length; j += 1) {
        const ch = candidate[j]
        if (inString) {
          if (escape) escape = false
          else if (ch === '\\') escape = true
          else if (ch === '"') inString = false
          continue
        }
        if (ch === '"') inString = true
        else if (ch === '{') depth += 1
        else if (ch === '}' && --depth === 0) {
          try {
            const parsed = JSON.parse(candidate.slice(i, j + 1))
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              found.push(parsed)
              i = j
            }
          } catch (error) { /* naechste Klammer */ }
          break
        }
      }
    }
    const contract = found.filter((entry) => typeof entry.role === 'string' || typeof entry.status === 'string').at(-1)
    if (contract) return contract
    if (found.length > 0) return found.at(-1)
  }
  return null
}


// Mechanische Normalisierung des Vertrags: Textwerte verlieren doppelte
// Leerzeichen und Zeilenumbrueche. Das spart Kontext, ohne eine Aussage zu
// aendern; Zahlen, Wahrheitswerte und Struktur bleiben unangetastet.
export function compactText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : value
}

export function compactContractValue(value) {
  if (typeof value === 'string') return compactText(value)
  if (Array.isArray(value)) return value.map(compactContractValue)
  if (value && typeof value === 'object') {
    const out = {}
    for (const [key, entry] of Object.entries(value)) out[key] = compactContractValue(entry)
    return out
  }
  return value
}
