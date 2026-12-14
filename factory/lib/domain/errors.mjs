// Kleine, gemeinsame Fehlerklassifikation fuer den HTTP-Rand. Die Services
// setzen Codes; server.mjs mappt sie auf Statuscodes, statt Nachrichten zu
// erraten.
export const domainError = (code, message) => Object.assign(new Error(message), { code })
export const badRequest = (message) => domainError('bad_request', message)
export const notFound = (message) => domainError('not_found', message)
export const conflict = (message) => domainError('conflict', message)