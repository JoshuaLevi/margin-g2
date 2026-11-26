// The frame every public page shares: head (fonts, icons, social card), the header with the
// wordmark, the footer with support, privacy and the safety line, and the response headers.
// Static text only: nothing from a request or a device goes in. Styles: server/site-style.ts.
import type { Context } from 'hono'
import { APP_NAME } from '../shared/brand'
import { PRELOAD_FONTS } from '../shared/style'
import { SITE_CSS } from './site-style'

/** No scripts at all; inline styles, and the server's own fonts and images. */
export const PAGE_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'"

/** Where the social card lives: og:image needs an absolute URL (the deployed server, also in app.json). */
export const PUBLIC_ORIGIN = 'https://headsup-margin.vercel.app'

/** Margin's page on the Even Hub (docs/hub-listing.md). Labelled beta while the listing is a private beta. */
export const HUB_URL = 'https://hub.evenrealities.com/landing?package_id=ai.forgewise.margin'

export const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The three icon bars and the dashed stop of the Hub icon, inline so the header costs no request. */
const MARK = `<svg class="mark" viewBox="-2 -2 16 16" width="22" height="22" aria-hidden="true" focusable="false" shape-rendering="crispEdges"><g fill="currentColor"><rect x="1" y="5" width="1" height="5"/><rect x="0" y="6" width="3" height="3"/><rect x="5" y="3" width="1" height="6"/><rect x="4" y="4" width="3" height="4"/><rect x="9" y="1" width="1" height="6"/><rect x="8" y="2" width="3" height="4"/></g><g class="mark-stop"><rect x="0" y="11" width="2" height="1"/><rect x="3" y="11" width="2" height="1"/><rect x="6" y="11" width="2" height="1"/><rect x="9" y="11" width="2" height="1"/></g></svg>`

export interface PageOptions {
  /** The page's path, for the canonical link and the current nav item. */
  readonly path: '/' | '/support' | '/privacy'
  readonly title: string
  readonly description: string
  /** The HTML inside <main>, already escaped. */
  readonly main: string
  /** An https README link (already checked), shown in the footer. */
  readonly readme?: string | null
}

function header(path: PageOptions['path']): string {
  const home = path === '/' ? '' : '/'
  const item = (href: string, label: string, current: boolean, wide = false) => `<li${wide ? ' class="wide"' : ''}><a href="${href}"${current ? ' aria-current="page"' : ''}>${label}</a></li>`
  return `<header class="site-head">
<div class="wrap site-head-row">
<a class="brand" href="/"${path === '/' ? ' aria-current="page"' : ''}>${MARK}<span>${APP_NAME}</span></a>
<nav aria-label="Main"><ul>
${item(`${home}#moment`, 'How it works', false, true)}${item(`${home}#safety`, 'Safety', false, true)}${item(`${home}#setup`, 'Set up', false)}${item('/support', 'Support', path === '/support')}
</ul></nav>
</div>
</header>`
}

function footer(path: PageOptions['path'], readme: string | null | undefined): string {
  const home = path === '/' ? '' : '/'
  return `<footer class="site-foot">
<div class="wrap site-foot-grid">
<div>
<p class="brand">${MARK}<span>${APP_NAME}</span></p>
<p class="muted">A trading session on the Even G2 lens. Binance spot testnet only: virtual money. Not financial advice.</p>
</div>
<ul class="foot-links">
<li><a href="${HUB_URL}">On Even Hub (beta)</a></li>
<li><a href="${home}#setup">Set it up</a></li>
<li><a href="/support">Support</a></li>
<li><a href="/privacy">Privacy and safety</a></li>
<li><a href="${home}#developers">For developers</a></li>${readme ? `\n<li><a href="${escape(readme)}">README</a></li>` : ''}
</ul>
<p class="foot-small muted">${APP_NAME} is an independent app for Even G2, in private beta on the Even Hub. It is not affiliated with Even Realities or Binance. Made by Forgewise.</p>
</div>
</footer>`
}

export function sitePage(o: PageOptions): string {
  const preload = PRELOAD_FONTS.map((f) => `<link rel="preload" href="/fonts/${f}" as="font" type="font/woff2" crossorigin>`).join('\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(o.title)}</title>
<meta name="description" content="${escape(o.description)}">
<meta name="theme-color" content="#0A0A0B">
<meta name="color-scheme" content="dark">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${APP_NAME}">
<meta property="og:title" content="${escape(o.title)}">
<meta property="og:description" content="${escape(o.description)}">
<meta property="og:url" content="${PUBLIC_ORIGIN}${o.path}">
<meta property="og:image" content="${PUBLIC_ORIGIN}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${APP_NAME}: the session page on the Even G2 lens, Binance spot testnet">
<meta name="twitter:card" content="summary_large_image">
${preload}
<style>
${SITE_CSS}</style>
</head>
<body>
<a class="skip" href="#main">Skip to the content</a>
${header(o.path)}
<main id="main">
${o.main}
</main>
${footer(o.path, o.readme)}
</body>
</html>
`
}

/** Sends a page with the strict policy. */
export function sendPage(c: Context, html: string): Response {
  c.header('Content-Security-Policy', PAGE_CSP)
  c.header('X-Content-Type-Options', 'nosniff')
  return c.html(html)
}
