// Benannte Laufzeitfehler: Code plus optionale Exit-Nummer. Ein Fehler ohne
// Code waere in der API und im Store nicht von einem Absturz zu unterscheiden.
export class RuntimeError extends Error {
  constructor(code, message, { exit } = {}) {
    super(message || code)
    this.name = 'RuntimeError'
    this.code = code
    if (exit !== undefined) this.exit = exit
  }
}
