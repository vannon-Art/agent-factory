// Benannte Laufzeitfehler: Code plus optionale Exit-Nummer und optionaler
// HTTP-Status. Ein Fehler ohne Code waere in der API und im Store nicht von
// einem Absturz zu unterscheiden; ein Key-Wert gehoert nie in den Fehler.
export class RuntimeError extends Error {
  constructor(code, message, { exit, status, responseKind, errors } = {}) {
    super(message || code)
    this.name = 'RuntimeError'
    this.code = code
    if (exit !== undefined) this.exit = exit
    if (Number.isInteger(status)) this.status = status
    if (responseKind) this.responseKind = responseKind
    if (Array.isArray(errors)) this.errors = errors
  }
}
