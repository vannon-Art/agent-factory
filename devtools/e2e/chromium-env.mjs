// Chromium braucht in nackten Containern Systemlibs und Fontconfig. Liegen
// lokal entpackte Debian-Pakete bereit (kein root fuer install-deps), werden
// LD_LIBRARY_PATH und FONTCONFIG_FILE nur dann ergaenzt; sonst bleibt die
// Umgebung unveraendert und Playwright meldet fehlende Libs selbst.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export function configureChromiumRuntime() {
  const roots = [
    process.env.FACTORY_CHROMIUM_DEPS,
    path.join(os.homedir(), '.local', 'chromium-deps'),
    '/tmp/pw-root',
    '/tmp/apt-deps/root',
  ].filter(Boolean)
  for (const root of roots) {
    if (!fs.existsSync(root)) continue
    const libDirs = [
      path.join(root, 'usr/lib/x86_64-linux-gnu'),
      path.join(root, 'lib/x86_64-linux-gnu'),
      path.join(root, 'usr/lib/x86_64-linux-gnu/nss'),
      path.join(root, 'usr/lib/x86_64-linux-gnu/pulseaudio'),
    ].filter((dir) => fs.existsSync(dir))
    if (libDirs.length === 0) continue
    const current = String(process.env.LD_LIBRARY_PATH || '').split(':').filter(Boolean)
    process.env.LD_LIBRARY_PATH = [...new Set([...libDirs, ...current])].join(':')
    if (!process.env.FONTCONFIG_FILE && !fs.existsSync('/etc/fonts/fonts.conf')) {
      const fontsDir = path.join(root, 'usr/share/fonts')
      if (fs.existsSync(fontsDir)) {
        const conf = path.join(os.tmpdir(), `factory-browser-fonts-${process.pid}.conf`)
        if (!fs.existsSync(conf)) {
          fs.writeFileSync(conf, '<?xml version="1.0"?>\n<fontconfig>\n'
            + `  <dir>${fontsDir}</dir>\n`
            + `  <cachedir>${path.join(os.tmpdir(), 'factory-browser-fontconfig-cache')}</cachedir>\n`
            + '</fontconfig>\n')
        }
        process.env.FONTCONFIG_FILE = conf
      }
    }
    return root
  }
  return null
}
