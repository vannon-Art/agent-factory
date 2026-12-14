// Provider-Zugaenge aus der Ambient-Umgebung entfernen.
//
// Die Shell des Entwicklers hat echte Keys (`NVIDIA_NIM_API_KEY`,
// `OPENROUTER_API_KEY`, ...). Ein Daemon-Test, der "kein Schluessel" oder
// "nur dieser Stub" behauptet, muss das erzwingen: sonst routet der Router auf
// einen echten Provider. Dann haengt der Job am Netzwerk statt mit Exit 3 zu
// enden, oder der Test misst eine fremde Route und nennt sie "die einzige".
//
// Der Filter ist absichtlich musterbasiert, nicht eine Liste: ein neuer
// Provider mit `*_API_KEY` soll nicht still durchfallen. `FACTORY_*` bleibt
// stehen — das ist Testkonfiguration, mit einer Ausnahme: `FACTORY_API_KEY`
// ist in `nvidia.keyEnv` ein echter Key-Name und wuerde sonst weiterlecken.
//
// Benutzt von `verify.mjs` (jede Suite startet mit gefilterter Umgebung),
// `daemon-fixture.mjs` (jeder Fixture-Daemon) und den Suiten, die selbst
// "kein Schluessel" behaupten (routing-exhausted, route-provenance,
// provider-outage, external-providers). Der Aufrufer gewinnt: ein Stub-Key,
// den die Suite explizit setzt, bleibt stehen.
const CREDENTIAL = /(_API_KEYS?|_ACCESS_TOKEN|_AUTH_TOKEN|_TOKEN|_SECRET)$/i

export function stripProviderKeys(env = process.env) {
  const out = {}
  for (const [name, value] of Object.entries(env)) {
    if (name === 'FACTORY_API_KEY') {
      out[name] = ''
      continue
    }
    if (name.startsWith('FACTORY_')) {
      out[name] = value
      continue
    }
    if (name === 'AGENT_KEYS' || name === 'AGENT_KEYS_FILE') {
      out[name] = ''
      continue
    }
    out[name] = CREDENTIAL.test(name) ? '' : value
  }
  return out
}
