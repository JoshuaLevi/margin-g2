// Where the backend lives. Local dev: the server on port 8792. A packaged build gets the
// deployed URL from VITE_API_URL at build time; that origin must also be in app.json.
export const API_URL: string = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8792'
export const LOG_PREFIX = '[margin]'

/** DEMO mode: ?demo=1 on the app URL. Made-up positions, no keys, DEMO on the lens. */
export function isDemo(search: string = typeof location === 'undefined' ? '' : location.search): boolean {
  return new URLSearchParams(search).get('demo') === '1'
}

/** Adds demo=1 to an API path when DEMO mode is on. */
export function withDemo(path: string, demo: boolean): string {
  if (!demo) return path
  return `${path}${path.includes('?') ? '&' : '?'}demo=1`
}
