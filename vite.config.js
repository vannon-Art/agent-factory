import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const APP_ROOT = path.resolve(ROOT, 'factory/app')
// Der Dev-Host proxyt /api an den Daemon; changeOrigin bleibt aus, damit der
// Origin-Vergleich der Auth-Wand nicht gebrochen wird.
const DEV_API = String(process.env.FACTORY_DEV_API || 'http://127.0.0.1:7717').replace(/\/+$/, '')

export default defineConfig({
  root: APP_ROOT,
  plugins: [react()],
  publicDir: 'public',
  server: {
    proxy: {
      '/api': { target: DEV_API, changeOrigin: false },
    },
  },
  build: {
    outDir: path.resolve(ROOT, 'factory/ui-dist'),
    emptyOutDir: true,
    sourcemap: false,
  },
})
