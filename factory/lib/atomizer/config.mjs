// Konstanten des Atomizers. Eigene Datei, weil mechanische und semantische
// Schicht beide dieselben Grenzen lesen — und weil ein Import quer durch die
// Fassade einen statischen Zyklus baute.

import { config } from '../store.mjs'

const atomizer = config.optimization.atomizer
export const ATOMIZER_VERSION = 1
export const ATOMIZER_MAX_STEPS = Number(atomizer.maxSteps)
export const ATOMIZER_MIN_BUDGET = Number(atomizer.minBudget)
export const ATOMIZER_MAX_GOAL_CHARS = Number(atomizer.maxGoalChars)

// Muss zu den Stufen in mission/stages.mjs passen. Lokal gehalten, damit diese
// Runtime ohne DB und ohne Missionsmodul geladen und getestet werden kann.
export const ATOMIZER_STAGE_IDS = Object.freeze([
  'plan', 'plan-review', 'implement', 'adversarial-review',
  'harden', 'final-gate', 'push',
])
