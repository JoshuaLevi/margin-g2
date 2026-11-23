import { defineConfig } from 'vite'

// A stray postcss.config.mjs in ~/Downloads breaks Vite; an empty inline config stops the lookup.
export default defineConfig({
  server: { host: true, port: 5192, strictPort: true },
  build: { target: 'esnext' },
  css: { postcss: { plugins: [] } },
})
