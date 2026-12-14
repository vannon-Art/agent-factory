#!/usr/bin/env node
// Zeigt die Key-Anzahl je Provider aus den lokalen Schichten. Keine Werte.
// Beweis fuer die Overlay-Anbindung ohne Shell-Variablen:
//   env -u ZAI_API_KEY -u INPHERIO_API_KEY node factory/tools/key-pool.mjs
import { reloadKeys, keyCount } from '../lib/router.mjs'

const ids = process.argv.slice(2)
const wanted = ids.length ? ids : ['nvidia', 'openrouter', 'agnes', 'zai', 'inpherio']
for (const id of wanted) {
  reloadKeys(id)
  console.log(`${id}\t${keyCount(id)}`)
}
