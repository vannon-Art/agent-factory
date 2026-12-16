#!/usr/bin/env node
// Erzeugt den getrackten Seed `factory/identities.csv` aus der Cast-Quelle.
// Der CSV ist ein Spiegel, kein zweiter Zustand: `node factory/tools/cast-csv.mjs`
// schreibt ihn, `factory/test/cast-consistency.mjs` prueft ihn gegen die Quelle.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_IDENTITIES, writeIdentityCsv } from '../lib/identities.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const file = writeIdentityCsv(DEFAULT_IDENTITIES, path.join(root, 'identities.csv'))
console.log(`WRITE  ${file} (${DEFAULT_IDENTITIES.length} Rollen)`)
