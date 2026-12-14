// Der Orchestrator-Zustand kommt als Referenz herein. Er liegt hier, damit die
// API-Untermodule ihn lesen koennen, ohne die Fassade zu importieren (Zyklus).
let state = {}

export function configureApi(next) {
  state = next
}

export function apiState() {
  return state
}
