// Dynamisches Prompt-Budget: kein fester Startdeckel. Der erste Lauf einer
// Rolle ist offen (null = unbegrenzt); aus echten Messwerten (chars aus
// promptPlan frueherer Jobs) entstehen danach Unter- und Obergrenze, die das
// Budget der naechsten Runde bestimmen. Nie aus erfundenen Zahlen.
export const PROMPT_BUDGET_MIN_ROUNDS = 3
const MAX_SAMPLES = 20

const cleanRole = (value) => String(value ?? '').trim().toLowerCase()

function validChars(value) {
  return Number.isInteger(value) && value > 0
}

export function promptBudgetSamples(jobs = [], role = '') {
  const wanted = cleanRole(role)
  if (!wanted) return []
  const samples = []
  for (const job of Array.isArray(jobs) ? jobs : []) {
    if (!job || cleanRole(job.role) !== wanted) continue
    const chars = job.result?.promptPlan?.chars
    if (validChars(chars)) samples.push(chars)
  }
  return samples.slice(-MAX_SAMPLES)
}

export function promptBudgetBounds(samples = []) {
  const values = Array.isArray(samples) ? samples.filter(validChars) : []
  if (values.length < PROMPT_BUDGET_MIN_ROUNDS) {
    return { lower: null, upper: null, rounds: values.length, open: true }
  }
  const lower = Math.min(...values)
  const upper = Math.max(...values)
  return { lower, upper, rounds: values.length, open: false }
}

export function promptBudgetForRole({ store, role = '', bonusPercent = 0 } = {}) {
  const jobs = store && typeof store.listJobs === 'function' ? store.listJobs() : []
  const bounds = promptBudgetBounds(promptBudgetSamples(jobs, role))
  if (bounds.open) {
    return { budgetChars: null, lower: null, upper: null, rounds: bounds.rounds, mode: 'open' }
  }
  const bonus = Number.isInteger(bonusPercent) && bonusPercent > 0 ? bonusPercent : 0
  const budgetChars = Math.ceil((bounds.upper * (100 + bonus)) / 100)
  return { budgetChars, lower: bounds.lower, upper: bounds.upper, rounds: bounds.rounds, mode: 'learned' }
}
