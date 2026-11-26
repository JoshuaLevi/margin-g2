import { defineConfig, type Plugin } from 'vite'
import { PHONE_CSS } from './src/phone-style'

const STYLE_MARK = '<!-- margin:style -->'

/** Inlines the phone page's CSS (tokens from shared/style.ts) into index.html, so it is styled before any script runs. */
function phoneStyle(): Plugin {
  return {
    name: 'margin-phone-style',
    transformIndexHtml(html) {
      if (!html.includes(STYLE_MARK)) throw new Error(`index.html lost its ${STYLE_MARK} marker`)
      return html.replace(STYLE_MARK, `<style>\n${PHONE_CSS}</style>`)
    },
  }
}

// A stray postcss.config.mjs in ~/Downloads breaks Vite; an empty inline config stops the lookup.
export default defineConfig({
  plugins: [phoneStyle()],
  server: { host: true, port: 5192, strictPort: true },
  build: { target: 'esnext' },
  css: { postcss: { plugins: [] } },
})
