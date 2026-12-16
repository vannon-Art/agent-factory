// Statische Auslieferung des Leitstands. Getrennt vom REST-Router, weil hier
// nur Dateien mit Allowlist und Cache-Header rausgehen — kein JSON, kein Trace.
//
// Es gibt genau **einen** HTML-Einstieg (`ui/l4.html`). Der fruehere zweite
// Leitstand (`app.js` + `index.html` + `theme.css`) ist entfernt; wer `/klassik`
// als Lesezeichen hat, landet per Redirect auf der Buehne statt auf einer Kopie
// derselben Oberflaeche mit anderem Verhalten.
import { readFile } from 'node:fs/promises'
import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  UI_L4, RELEASE_DOMAIN_JS, WEIGHTING_JS, SHARED_DOMAIN_JS, SHARED_EREIGNIS_SPRACHE_JS,
} from './shared.mjs'

// Eine Seite, deren Einstiegsdatei nicht ausgeliefert wird, ist keine Seite.
// Vorher kam das HTML mit 200 und der Browser zeigte eine leere Flaeche, weil
// das Bundle 404 war. Fehlende Referenzen werden deshalb vor dem Senden
// geprueft; `exists` ist injizierbar, damit die Regel ohne Dateisystem pruefbar
// bleibt.
export function missingEntryAssets(html, exists = existsSync) {
  const missing = new Set()
  for (const pattern of [/<script[^>]+src="([^"]+)"/g, /<link[^>]+href="([^"]+)"/g]) {
    for (const match of String(html || '').matchAll(pattern)) {
      const ref = match[1].split('?')[0]
      const local = ref.startsWith('/ui-dist/') ? `../ui-dist/${ref.slice('/ui-dist/'.length)}`
        : ref.startsWith('/ui/') ? `../ui/${ref.slice('/ui/'.length)}` : null
      if (local && !exists(new URL(local, import.meta.url))) missing.add(ref)
    }
  }
  return [...missing]
}

export async function serveStatic({ req, res, route }) {
  // Das Bundle ändert sich bei jedem Build, aber sein Pfad bleibt derselbe.
  // Ein Edge-Cache, der `no-store` ignoriert, liefert sonst den alten Stand aus.
  // Der Versions-Token im Query-String ändert sich mit der Datei und erzwingt
  // einen neuen Cache-Schlüssel, ohne die Dateinamen zu brechen.
  const bundleVersion = () => statSync(new URL('../ui-dist/l4-app.js', import.meta.url)).mtimeMs
  if (route === '/' || route === '/index.html') {
    const html = await readFile(UI_L4, 'utf8')
      .then((s) => s.replace('/ui/l4-boot.js', `/ui/l4-boot.js?v=${bundleVersion()}`))
      // Dasselbe Versions-Token fuer das gebaute Stylesheet: der Pfad bleibt,
      // der Cache-Schluessel wechselt mit dem Build.
      .then((s) => s.replace('/ui-dist/l4-app.css', `/ui-dist/l4-app.css?v=${bundleVersion()}`))
    const missing = missingEntryAssets(html)
    if (missing.length) {
      // 503 statt leerer Seite: der Fehler ist der fehlende Build, nicht der Nutzer.
      res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(`<!DOCTYPE html><meta charset="utf-8"><title>UI nicht gebaut</title><h1>UI nicht gebaut</h1><p>Diese Dateien fehlen: ${missing.join(', ')}.</p><p>Bauen mit <code>npm run build:ui</code>, dann neu laden.</p>`)
      return true
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(html)
    return true
  }

  if (route === '/klassik') {
    res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' })
    res.end()
    return true
  }

  // Dieselbe reine Domaenenschicht wie im Server, ohne Kopie im Browser.
  if (route === '/ui/domain.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(await readFile(SHARED_DOMAIN_JS, 'utf8'))
    return true
  }

  // Die Ereignis-Sprache steht in einer eigenen Datei, weil `domain.mjs` sie
  // relativ importiert. Der Browser fragt sie deshalb unter demselben Pfad an;
  // fehlt die Route, bricht der Boot mit 404 ab, bevor die Shell rendert.
  if (route === '/ui/ereignis-sprache.mjs') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(await readFile(SHARED_EREIGNIS_SPRACHE_JS, 'utf8'))
    return true
  }

  if (route === '/ui/release-domain.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(await readFile(RELEASE_DOMAIN_JS, 'utf8'))
    return true
  }

  // Dieselbe reine Gewichtsdefinition wie im Server, ohne Kopie im Browser.
  if (route === '/ui/weights.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(await readFile(WEIGHTING_JS, 'utf8'))
    return true
  }

  // Der Boot-Modul importiert das gebaute Bundle. Beide Pfade bekommen dieselbe
  // Versionsnummer aus der Bundle-Datei, damit ein neuer Build einen neuen
  // Cache-Schluessel bekommt statt den alten Stand auszuliefern.
  if (route === '/ui/l4-boot.js' || route === '/ui/l4-boot.js') {
    const bundleVersion = statSync(new URL('../ui-dist/l4-app.js', import.meta.url)).mtimeMs
    const source = await readFile(new URL('../ui/l4-boot.js', import.meta.url), 'utf8')
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(source.replace("'/ui-dist/l4-app.js'", `'/ui-dist/l4-app.js?v=${bundleVersion}'`))
    return true
  }

  // UI-Assets derselben Domaene: Module, Bilder, Schriften. Dieselbe
  // Flat-Allowlist wie zuvor — kein Pfad, kein Punkt im Namen, kein Ordner,
  // also kein Ausbruch aus ./ui/.
  if (route.startsWith('/ui/')) {
    const name = route.slice('/ui/'.length)
    const asset = /^([a-z0-9-]+)\.(js|css|html|jpg|jpeg|png|webp|svg|woff2)$/.exec(name)
    if (asset) {
      const type = {
        js: 'text/javascript; charset=utf-8',
        css: 'text/css; charset=utf-8',
        html: 'text/html; charset=utf-8',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        webp: 'image/webp',
        svg: 'image/svg+xml',
        woff2: 'font/woff2',
      }[asset[2]]
      try {
        const source = asset[2] === 'js' || asset[2] === 'css' || asset[2] === 'html'
          ? await readFile(new URL(`../ui/${name}`, import.meta.url), 'utf8')
          : await readFile(new URL(`../ui/${name}`, import.meta.url))
        // Bilder sind unveraenderlich und teuer; Module, Styles und Seiten bleiben
        // no-store, damit ein UI-Fix nicht am Browser-Cache haengt.
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': ['js', 'css', 'html'].includes(asset[2]) ? 'no-store' : 'public, max-age=3600' })
        res.end(source)
        return true
      // Bestand: eine fehlende Datei ist der 404-Pfad, kein Ausnahmefall.
      } catch {}
    }
  }

  // Auslieferung des gebauten React-Bundles aus ui-dist/ unter strikter
  // Flat-Allowlist (kein Verzeichniswechsel, kein Punkt ausser Dateiendung).
  if (route.startsWith('/ui-dist/') && (req.method === 'GET' || req.method === 'HEAD')) {
    const name = route.slice('/ui-dist/'.length)
    const asset = /^(l4-[a-z0-9-]+)\.(js|css)$/.exec(name)
    if (asset) {
      const type = asset[2] === 'css' ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8'
      try {
        const source = await readFile(new URL(`../ui-dist/${name}`, import.meta.url), 'utf8')
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' })
        res.end(req.method === 'HEAD' ? undefined : source)
        return true
      // Bestand: eine unlesbare Datei ist der 404-Pfad, kein Ausnahmefall.
      } catch {}
    }
  }

  return false
}
