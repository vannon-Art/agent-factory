import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
// Der Entwicklungshost hat dieselbe API wie der Daemon, nur unter einem anderen
// Port. Ohne diesen Weg antwortet Vite auf `/api/...` mit HTML, und jede
// Klickprobe gegen den Dev-Server misst eine tote Seite.
const DEV_API = String(process.env.FACTORY_DEV_API || 'http://127.0.0.1:7717').replace(/\/+$/, '')

export default defineConfig(({ command }) => {
  if (command === 'build') {
    process.env.NODE_ENV = 'production'
  }
  return {
    plugins: [react()],
    publicDir: false,
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
    oxc: {
      jsx: {
        development: false,
      },
    },
    resolve: {
      alias: [
        { find: '/ui/domain.js', replacement: path.resolve(ROOT, 'factory/shared/domain.mjs') },
        { find: '/ui/release-domain.js', replacement: path.resolve(ROOT, 'factory/lib/domain/release.mjs') },
        // Nur die reine Haelfte: `weighting.mjs` importiert den Store und damit
        // `node:url`/`node:fs`. Im Bundle blieb davon ein leeres Objekt uebrig,
        // und L4 starb beim Start mit `fileURLToPath is not a function`.
        { find: '/ui/weights.js', replacement: path.resolve(ROOT, 'factory/lib/weighting-core.mjs') },
        { find: '/ui/guild-icons.js', replacement: path.resolve(ROOT, 'factory/shared/guild-icons.mjs') },
        // Nur im Dev-Host: der Boot laedt sonst das gebaute Bundle. Hier laedt
        // er die Quellen, damit ein Klick die Datei prueft, die geaendert wird.
        ...(command === 'serve'
          ? [{ find: '/ui-dist/l4-app.js', replacement: path.resolve(ROOT, 'factory/web/main.jsx') }]
          : []),
        { find: /^\/ui\/(.+)$/, replacement: path.resolve(ROOT, 'factory/ui') + '/$1' },
      ],
    },
    server: {
      // Host und Origin bleiben die des Dev-Hosts. Der Daemon prueft beide
      // gegen dieselbe Allowlist; `changeOrigin` braeche den Origin-Vergleich
      // und jede Schreibroute antwortet mit 403. Den Dev-Port traegt der
      // Daemon in `FACTORY_EXTRA_ORIGINS` ein.
      proxy: {
        '/api': { target: DEV_API, changeOrigin: false },
        '/ui': { target: DEV_API, changeOrigin: false },
      },
    },
    build: {
      outDir: path.resolve(ROOT, 'factory/ui-dist'),
      emptyOutDir: true,
      cssCodeSplit: false,
      // Kein Base64 im Stylesheet: das Bühnenbild ist 1,2 MB und gehört als
      // eigene, cachebare Datei ausgeliefert, nicht in 1,6 MB CSS gepackt.
      assetsInlineLimit: 0,
      minify: true,
      sourcemap: false,
      lib: {
        entry: path.resolve(ROOT, 'factory/web/main.jsx'),
        formats: ['es'],
        fileName: () => 'l4-app.js',
      },
      rollupOptions: {
        output: {
          entryFileNames: 'l4-app.js',
          chunkFileNames: 'l4-chunk-[hash].js',
          assetFileNames: (assetInfo) =>
            assetInfo.name && assetInfo.name.endsWith('.css')
              ? 'l4-app.css'
              : 'l4-asset-[name][extname]',
        },
      },
    },
  }
})
