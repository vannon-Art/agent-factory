// Grenzen, Schwellen und Spezifikation der drei Kompressionsebenen.
// Eigene Datei, weil jede der drei Kompressionsteile (Buchhaltung, Verdichtung,
// Bericht) dieselben Zahlen liest und niemand quer durch die Fassade importiert.

export const COMPRESSION_LEVELS = Object.freeze({
  agent: { ratio: 0.82, keepRecent: 4, minBytes: 1200, method: 'evidence-sieve', label: 'Agent (mid-turn)' },
  turn: { ratio: 0.62, keepRecent: 6, minBytes: 800, method: 'tail-window', label: 'Turn (vor Runde)' },
  session: { ratio: 0.45, keepRecent: 3, minBytes: 512, method: 'insight-report', label: 'Session (nach Lauf)' },
})

export const DEFAULT_SESSION_BUDGET = 64000
export const MAX_DIGEST_CHARS = 9000
