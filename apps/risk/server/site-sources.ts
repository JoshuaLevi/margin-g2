// Every file the public website serves besides its HTML, by public path, and the file in apps/risk
// it comes from. npm run site:assets (scripts/site-assets.ts) embeds them in site-assets.gen.ts,
// because the Vercel function is one bundle without a file system of its own.
// The lens captures are the real ones in docs/screens (README, Hub listing); the fonts are the
// phone page's own (public/fonts, served by Vite at the same paths).

export const SITE_SOURCES = {
  '/favicon.svg': 'site/favicon.svg',
  '/apple-touch-icon.png': 'site/apple-touch-icon.png',
  '/og.png': 'site/og.png',
  '/phone/key.webp': 'site/phone-key.webp',
  '/fonts/ibm-plex-sans-latin-400-normal.woff2': 'public/fonts/ibm-plex-sans-latin-400-normal.woff2',
  '/fonts/ibm-plex-sans-latin-600-normal.woff2': 'public/fonts/ibm-plex-sans-latin-600-normal.woff2',
  '/fonts/ibm-plex-mono-latin-400-normal.woff2': 'public/fonts/ibm-plex-mono-latin-400-normal.woff2',
  '/fonts/ibm-plex-mono-latin-500-normal.woff2': 'public/fonts/ibm-plex-mono-latin-500-normal.woff2',
  '/fonts/LICENSE-ibm-plex-sans.txt': 'public/fonts/LICENSE-ibm-plex-sans.txt',
  '/fonts/LICENSE-ibm-plex-mono.txt': 'public/fonts/LICENSE-ibm-plex-mono.txt',
  '/lens/session.png': 'docs/screens/live-01-session.png',
  '/lens/menu.png': 'docs/screens/live-02-menu.png',
  '/lens/confirm-close-half.png': 'docs/screens/live-03-confirm-close-half.png',
  '/lens/filled.png': 'docs/screens/live-04-filled.png',
  '/lens/session-after.png': 'docs/screens/live-05-session-after.png',
  '/lens/listen.png': 'docs/screens/live-06-listen.png',
  '/lens/confirm-stop.png': 'docs/screens/live-07-confirm-stop.png',
  '/lens/stop-set.png': 'docs/screens/live-08-stop-set.png',
  '/lens/quiet.png': 'docs/screens/live-09-quiet.png',
  '/lens/alert.png': 'docs/screens/live-10-alert.png',
} as const

export type SitePath = keyof typeof SITE_SOURCES

const TYPES: Readonly<Record<string, string>> = { svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8' }

/** The Content-Type for a source file, by its extension. */
export function contentType(file: string): string {
  const type = TYPES[file.slice(file.lastIndexOf('.') + 1)]
  if (!type) throw new Error(`no content type for ${file}`)
  return type
}
