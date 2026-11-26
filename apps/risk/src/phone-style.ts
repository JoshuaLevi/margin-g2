// The phone page's own layout, on top of the shared tokens (shared/style.ts). vite.config.ts
// inlines both into index.html, so the page is styled before the script runs. Built for the
// Even app's WebView: 360-430 px wide, one column, every control at least 48 px tall.
import { TOKENS_CSS } from '../shared/style'

const PHONE = `html, body { background: var(--ink-0); }
body { font-size: var(--t-body); }
#app { max-width: 560px; margin: 0 auto; padding: var(--s-5) var(--s-4) var(--s-8); }
.top { padding-bottom: var(--s-5); }
.top-row { display: flex; align-items: center; justify-content: space-between; gap: var(--s-3); }
.top h1 { font-size: 1.75rem; letter-spacing: -0.02em; }
.top p { margin-top: var(--s-2); }
.top .notice { margin-top: var(--s-3); }
/* A text button: underlined like a link, with a hit area taller than its line. */
.linkbtn { display: inline-block; margin: -12px 0; padding: 12px 0; border: 0; background: none; color: var(--text); font-family: var(--font-sans); font-size: inherit; line-height: inherit; font-weight: 600; text-decoration: underline; text-decoration-color: var(--edge); text-underline-offset: 0.2em; cursor: pointer; touch-action: manipulation; }
.linkbtn:hover { text-decoration-color: var(--amber); }
.linkbtn:focus-visible { outline: var(--focus); outline-offset: 2px; }
.block { border-top: 1px solid var(--rule); padding: var(--s-6) 0; }
.block h2 { font-size: 1.375rem; letter-spacing: -0.01em; margin-bottom: var(--s-4); }
.block .field-label { font-size: var(--t-small); }
/* One rhythm inside a section: 16 px between paragraphs, lists, fields and button rows. */
.block :is(p, ol, div, fieldset) + :is(p, ol, div, fieldset) { margin-top: var(--s-4); }
.block ol { padding-left: 1.75em; }
.block li + li { margin-top: var(--s-2); }
.block li::marker { font-family: var(--font-mono); color: var(--text-2); }
.actions { display: flex; flex-wrap: wrap; gap: var(--s-3); }
.actions .btn { flex: 1 1 auto; }
.block .result { margin-top: var(--s-3); color: var(--text-2); }
.block .result.warn { color: var(--amber); }
.status-head { display: flex; align-items: center; justify-content: space-between; gap: var(--s-3); }
.status-label { font-weight: 600; }
.state { font-size: var(--t-small); color: var(--text-2); white-space: nowrap; }
.state-ok { color: var(--text); }
.state-error { color: var(--amber); font-weight: 600; }
.block .status-detail { margin-top: var(--s-1); color: var(--text-2); font-size: var(--t-small); overflow-wrap: anywhere; }
.block .note { color: var(--text-2); font-size: var(--t-small); }
.input-secret::placeholder { font-family: var(--font-sans); letter-spacing: 0; }
.key-hint { font-family: var(--font-mono); color: var(--amber); font-variant-numeric: tabular-nums; }
.tape { list-style: none; padding: 0; margin: 0; }
.block .tape li { margin-top: 0; display: grid; grid-template-columns: auto 1fr; column-gap: var(--s-3); row-gap: 2px; padding: var(--s-3) 0; border-top: 1px solid var(--rule); }
.block .tape li:first-child { border-top: 0; padding-top: 0; }
.tape time { font-family: var(--font-mono); font-size: var(--t-small); color: var(--text-2); font-variant-numeric: tabular-nums; }
.tape .what { overflow-wrap: anywhere; }
.tape .source { font-family: var(--font-mono); font-size: var(--t-label); color: var(--text-2); text-transform: uppercase; letter-spacing: 0.06em; }
.tape .outcome { grid-column: 2; color: var(--text-2); font-size: var(--t-small); overflow-wrap: anywhere; }
`

/** Tokens, shared components and the phone layout: everything index.html inlines. */
export const PHONE_CSS = `${TOKENS_CSS}${PHONE}`
