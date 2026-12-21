// Ergebnisvertrag aus einer Modellantwort schaelen: alle Codebloecke und der
// Rohtext werden gescannt. Ein vertragsförmiges Objekt (role oder status als
// Text) hat Vorrang vor Nebenobjekten wie einem Beispiel im ersten Codeblock;
// unter mehreren Vertraegen gilt der letzte. Ohne Vertrag bleibt das letzte
// JSON-Objekt als ehrlicher Prueffall uebrig, sonst null.
export function extractContract(text) {
  const raw = String(text ?? '').trim()
  if (!raw) return null
  const fences = [...raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((match) => match[1])
  const candidates = [...fences, raw].filter((entry) => typeof entry === 'string' && entry.trim())
  let contract = null
  let fallback = null
  for (const candidate of candidates) {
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
              if (typeof parsed.role === 'string' || typeof parsed.status === 'string') contract = parsed
              else fallback = parsed
              i = j
            }
          } catch (error) { /* naechste Klammer */ }
          break
        }
      }
    }
  }
  return contract || fallback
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
