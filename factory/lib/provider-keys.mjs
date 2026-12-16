// Key-Aufloesung und Key-Status: welche Schicht welchen Schluessel liefert.
// Die Werte bleiben in diesem Prozess; nach aussen geht nur Name und Anzahl.
// Die Reihenfolge ist Teil des Vertrags und steht in `keyLayers` — nicht
// umsortieren, sonst aendern sich Key-Zahlen in Tests und Anzeige.
import path from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { ROOT } from './store.mjs'
import { dataEnv, effectiveEnv, projectEnv, resolveEnv, secretEnv, ENV_NAMES } from './env.mjs'
import { keyParts, MAX_PROVIDER_KEYS } from './keys.mjs'
import { activeProviderId, modelFamily, providers } from './provider-catalog.mjs'
import { capabilityFor, normalizeBaseUrl, providerModel } from './provider-model.mjs'

// Alle Key-Namen, die die UI anbieten/testen darf (Provider plus Legacy).
export function allKeyNames() {
  return [...new Set([...ENV_NAMES, ...providers().flatMap((p) => p.keyEnv)])]
}

// Eine Quelle fuer Pool, Status und Anzeige: Key-Namen plus NVIDIAs Altdatei.
// Werte bleiben hier; nach aussen geht nur die Anzahl bzw. der Name.
// Deployment-Secrets tragen oft den Anzeigenamen des Providers (`Nvidia`,
// `Agnes`), nicht den Variablennamen aus `keyEnv`. Genau darum meldete der Router
// `no_key`, obwohl in den Projektsettings ein Key lag — "Key tot" war in Wahrheit
// "Key heisst anders". Gelesen wird der Alias NUR aus `process.env` (die
// Deployment-Schicht), nicht aus `.env`/Overlay: eine Datei mit diesem Namen ist
// ein Tippfehler und soll nicht stillschweigend als Schluessel gelten.
const DEPLOY_KEY_ALIAS = { nvidia: 'Nvidia', agnes: 'Agnes' }

// Eine Key-Liste kommt aus ALLEN Schichten, nicht nur aus der Gewinner-Schicht.
// Die UI schreibt ins Overlay; ein Prozesswert mit zwei Keys darf die vier
// zusaetzlich registrierten nicht unsichtbar machen. Eine bewusst leere
// Prozessvariable bleibt eine Sperre: dann liefert der Slot keine Keys.
// Die Secret-Schicht steht in der Doku-Kette zuletzt und wird als eigene
// Quelle gelesen statt ueber resolveEnv (Gewinner-Schicht) — sonst wuerde ein
// Overlay-Wert den Secret-Key verdecken und der Pool zaehle falsch.
function keyLayers(name, env) {
  if (Object.prototype.hasOwnProperty.call(process.env, name) && String(process.env[name] ?? '') === '') return []
  const values = []
  if (Object.prototype.hasOwnProperty.call(env, name)) values.push(env[name])
  const data = dataEnv()
  if (Object.prototype.hasOwnProperty.call(data, name)) values.push(data[name])
  const project = projectEnv()
  if (Object.prototype.hasOwnProperty.call(project, name)) values.push(project[name])
  const resolved = resolveEnv(name)
  if (resolved.set) values.push(resolved.value)
  const secret = secretEnv(name)
  if (secret[name]) values.push(secret[name])
  return values
}

export function providerKeys(p, env = effectiveEnv()) {
  if (!p) return []
  if (p.auth === 'none') return ['']
  const out = []
  for (const name of p.keyEnv) {
    for (const value of keyLayers(name, env)) out.push(...keyParts(value, 9))
  }
  // Fallback, keine Ergaenzung: hat der Provider schon einen Key unter einem
  // Namen aus `keyEnv`, gilt der Alias nicht. Sonst zoege die Umgebung des
  // Ausfuehrers zusaetzliche Keys in jeden Testlauf, und eine Suite mit
  // zwei Fixture-Keys saehe ploetzlich drei.
  const alias = DEPLOY_KEY_ALIAS[p.id]
  if (!out.length && alias && process.env[alias]) {
    out.push(...keyParts(process.env[alias], 9))
  }
  if (p.id === 'nvidia' && env.AGENT_KEYS_FILE) {
    const full = path.resolve(ROOT, env.AGENT_KEYS_FILE)
    if (full.startsWith(ROOT) && existsSync(full)) {
      for (const line of readFileSync(full, 'utf8').split(/\r?\n/)) {
        const key = line.trim()
        if (key.startsWith('nvapi') || key.startsWith('sk-')) out.push(key)
      }
    }
  }
  return [...new Set(out)].slice(0, MAX_PROVIDER_KEYS)
}

// Ein Provider ist ein Routing-Kandidat, wenn er nicht ausgemustert ist und
// entweder ohne Key auskommt (lokale Endpunkte) oder mindestens einen Key im
// Pool hat. `auth: none` ist eine gueltige Auth-Art, keine Unbrauchbarkeit:
// eine Regel fuer Discovery und Ausfuehrung, nicht zwei Meinungen.
export function routableProvider(provider) {
  if (!provider || provider.retired) return false
  if (provider.auth === 'none') return true
  return providerKeys(provider).length > 0
}

export function providerStatus() {
  return providers().map((p) => {
    const keys = p.keyEnv.map((name) => {
      const resolved = resolveEnv(name)
      const count = Math.min(MAX_PROVIDER_KEYS, keyParts(resolved.value).length)
      return { name, set: resolved.set, source: resolved.source, count }
    })
    const present = keys.filter((k) => k.set)
    const pool = providerKeys(p)
    const fileKeys = p.id === 'nvidia' && p.auth !== 'none' ? Math.max(0, pool.length - [...new Set(present.flatMap((key) => {
      const resolved = resolveEnv(key.name)
      return keyParts(resolved.value, 9)
    }))].length) : 0
    const sources = [...new Set(present.map((k) => k.source).filter(Boolean))]
    if (fileKeys > 0) sources.push('file')
    const availability = p.retired ? 'retired' : p.auth === 'none' ? 'keyless' : pool.filter(Boolean).length ? 'key' : 'missing'
    const defaultCapability = capabilityFor(p, p.defaultModel || p.models[0]?.id || '')
    return {
      id: p.id,
      name: p.name,
      free: p.free,
      retired: p.retired,
      auth: p.auth,
      docs: p.docs,
      // Direkter Link zur Key-Seite des Anbieters (Template `keyUrl`): die
      // Uebersicht zeigt ihn nur, wenn der Anbieter ihn deklariert hat —
      // kein erfundener Link fuer lokale Endpunkte ohne Key-Seite.
      keyUrl: p.keyUrl || null,
      notes: p.notes,
      // Die Anzeige nennt die URL, die der Router tatsaechlich nutzt: Overlay
      // und FACTORY_BASE_URL eingeschlossen. Die Vorlage ist nur der Fallback.
      baseUrl: normalizeBaseUrl(providerModel(p, undefined, undefined, p.id === activeProviderId()).baseUrl || p.baseUrl),
      defaultModel: p.defaultModel,
      models: p.models.map((model) => ({
        ...model,
        family: modelFamily(model.id),
        capability: capabilityFor(p, model.id),
      })),
      capability: defaultCapability,
      // Legacy-Felder bleiben fuer bestehende UI-Aufrufer da, zeigen aber den
      // aufgeloesten Default statt einen zweiten, widerspruechlichen Wert.
      contextWindow: defaultCapability.contextWindow,
      rpmLimit: defaultCapability.rpmLimit ?? (p.rpmLimit || 0),
      supportsTools: p.supportsTools,
      maxTokens: defaultCapability.maxOutputTokens,
      keyEnv: p.keyEnv,
      keys,
      available: !p.retired && (p.auth === 'none' || pool.filter(Boolean).length > 0),
      availability,
      keyCount: p.auth === 'none' ? 0 : pool.length,
      fileKeys,
      source: sources.join('+') || null,
      sources,
    }
  })
}
