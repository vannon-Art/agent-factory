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
// Auch Schluessel, die nur im Projekt-.env stehen, muessen im Testprozess
// explizit leer sein: effectiveEnv mischt das Projekt-.env sonst in den Daemon
// und ein Stub-Test rutscht auf einen echten Provider (Netz statt Exit 90).
const KNOWN_SECRETS = [
  'NVIDIA_API_KEY', 'NVIDIA_API_KEYS', 'NVIDIA_NIM_API_KEY',
  'AGNES_API_KEY', 'AGNES_API_KEY_2', 'OPENROUTER_API_KEY',
  'ZAI_API_KEY', 'INPHERIO_API_KEY', 'FACTORY_API_KEY',
  'AGENT_KEYS', 'AGENT_KEYS_FILE',
]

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
  for (const name of KNOWN_SECRETS) out[name] = ''
  return out
}
