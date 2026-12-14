// Test-only ESM-Loader: app.js importiert im Browser absolute /ui/*-Pfade,
// die Node sonst am Dateisystem-Root sucht. Mappt exakt die vom Daemon
// ausgelieferten Pfade auf die echten Dateien; kein Code wird kopiert.
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

const UI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'ui')
const SHARED_DOMAIN = path.resolve(UI, '..', 'shared', 'domain.mjs')
const RELEASE_DOMAIN = path.resolve(UI, '..', 'lib', 'domain', 'release.mjs')

export async function resolve(specifier, context, nextResolve) {
  if (specifier === '/ui/domain.js') {
    return { url: pathToFileURL(SHARED_DOMAIN).href, shortCircuit: true }
  }
  if (specifier === '/ui/release-domain.js') {
    return { url: pathToFileURL(RELEASE_DOMAIN).href, shortCircuit: true }
  }
  // Die Gewichtsdefinition liegt im Server-Lib, nicht unter ui/; der Server
  // liefert sie als /ui/weights.js aus. Der Loader bildet denselben Pfad ab.
  if (specifier === '/ui/weights.js') {
    return { url: pathToFileURL(path.join(UI, '..', 'lib', 'weighting.mjs')).href, shortCircuit: true }
  }
  if (specifier.startsWith('/ui/') && /^[a-z0-9-]+\.js$/.test(specifier.slice('/ui/'.length))) {
    return { url: pathToFileURL(path.join(UI, specifier.slice('/ui/'.length))).href, shortCircuit: true }
  }
  return nextResolve(specifier, context)
}
