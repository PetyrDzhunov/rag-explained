import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'

/** The model runtime fetches its WebAssembly from a CDN, so the 28 MB copy Vite finds would be dead weight. */
const dropUnusedWasm: Plugin = {
  name: 'drop-unused-wasm',
  generateBundle(_, bundle) { for (const f of Object.keys(bundle)) if (f.endsWith('.wasm')) delete bundle[f] },
}

export default defineConfig({
  plugins: [react(), dropUnusedWasm],
  base: './',
  worker: { format: 'es', plugins: () => [dropUnusedWasm] },
  build: { target: 'es2023', chunkSizeWarningLimit: 1200 },
})
