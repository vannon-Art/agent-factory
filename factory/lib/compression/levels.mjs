// Grenzen, Schwellen und Spezifikation der drei Kompressionsebenen.
// Eigene Datei, weil jede der drei Kompressionsteile (Buchhaltung, Verdichtung,
// Bericht) dieselben Zahlen liest und niemand quer durch die Fassade importiert.

import { config } from '../store.mjs'

const compression = config.optimization.compression
export const COMPRESSION_LEVELS = Object.freeze(Object.fromEntries(
  Object.entries(compression.levels).map(([id,spec])=>[id,Object.freeze({...spec})]),
))
export const DEFAULT_SESSION_BUDGET = Number(config.optimization.context.sessionBudgetBytes)
export const MAX_DIGEST_CHARS = Number(compression.maxDigestChars)
