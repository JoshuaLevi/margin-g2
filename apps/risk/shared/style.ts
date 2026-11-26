// Margin's "Night desk terminal" tokens, written once and used by both surfaces: the phone page
// (inlined into index.html by vite.config.ts) and the public website (server/site-page.ts).
// The values and their contrast ratios are documented in docs/style-guide.md; change them there too.
// Plain CSS in a string, so the Vite config, the server bundle and the tests all read the same text.

/** The self-hosted IBM Plex files: public/fonts/, served at /fonts/ by Vite (phone) and the server (site). */
export const FONT_FILES = ['ibm-plex-sans-latin-400-normal.woff2', 'ibm-plex-sans-latin-600-normal.woff2', 'ibm-plex-mono-latin-400-normal.woff2', 'ibm-plex-mono-latin-500-normal.woff2'] as const

/** The two text faces the first screen needs; preloaded by the website. */
export const PRELOAD_FONTS: readonly string[] = [FONT_FILES[0], FONT_FILES[1]]

const face = (family: string, file: string, weight: number) =>
  `@font-face { font-family: "${family}"; src: url("/fonts/${file}") format("woff2"); font-weight: ${weight}; font-style: normal; font-display: swap; }`

// The fallback is metric-matched to Plex Sans (measured against Arial), so lines do not jump
// when the face arrives.
const FONTS = `${face('IBM Plex Sans', FONT_FILES[0], 400)}
${face('IBM Plex Sans', FONT_FILES[1], 600)}
${face('IBM Plex Mono', FONT_FILES[2], 400)}
${face('IBM Plex Mono', FONT_FILES[3], 500)}
@font-face { font-family: "Plex Sans Fallback"; src: local("Arial"), local("Liberation Sans"), local("Arimo"), local("Helvetica"); size-adjust: 99.43%; ascent-override: 102.58%; descent-override: 27.15%; line-gap-override: 0%; }
`

/** Colour, type, space, radius and motion tokens. Dark only: Margin is a night desk. */
const TOKENS = `:root {
  color-scheme: dark;
  /* Ground and surfaces: a desk at night, not pure black, so the lens captures (#000) read as a screen. */
  --ink-0: #0A0A0B;
  --ink-1: #141416;
  --ink-2: #1C1C1F;
  --rule: #26262A;
  --edge: #6A6A70;
  /* Text: warm white and one secondary grey, both well over 4.5:1 on every surface. */
  --text: #EDEBE6;
  --text-2: #A8A49B;
  /* The one accent: numbers you set (stop, cap), the primary action, focus. */
  --amber: #FFB21A;
  --on-amber: #0A0A0B;
  /* Only for profit and loss and for risk states. */
  --up: #2BD67B;
  --down: #FF4D4D;

  --font-sans: "IBM Plex Sans", "Plex Sans Fallback", system-ui, sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace;

  --t-label: 0.75rem;
  --t-small: 0.875rem;
  --t-body: 1rem;
  --t-lead: 1.25rem;
  --t-h3: 1.0625rem;
  --t-h2: 1.625rem;
  --t-number: 1.375rem;

  --s-1: 4px;
  --s-2: 8px;
  --s-3: 12px;
  --s-4: 16px;
  --s-5: 24px;
  --s-6: 32px;
  --s-7: 48px;
  --s-8: 64px;
  --s-9: 96px;

  --r-1: 2px;
  --r-2: 4px;
  --r-3: 8px;

  --tap: 48px;
  --focus: 2px solid var(--amber);
  --ease: cubic-bezier(0.2, 0, 0, 1);
}
`

/** Elements every Margin surface shares: the ground, the faces, numbers, focus and reduced motion. */
const BASE = `*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
body { margin: 0; background: var(--ink-0); color: var(--text); font: 400 var(--t-body)/1.55 var(--font-sans); font-kerning: normal; }
h1, h2, h3 { font-weight: 600; line-height: 1.15; margin: 0; text-wrap: balance; }
p, ol, ul, dl, dd, figure { margin: 0; }
a { color: var(--text); text-decoration: underline; text-decoration-color: var(--edge); text-underline-offset: 0.2em; text-decoration-thickness: 1px; }
a:hover { text-decoration-color: var(--amber); }
:focus-visible { outline: var(--focus); outline-offset: 2px; border-radius: var(--r-1); }
code, kbd, .mono { font-family: var(--font-mono); font-size: 0.9em; }
code { overflow-wrap: anywhere; }
.num { font-family: var(--font-mono); font-variant-numeric: tabular-nums lining-nums; letter-spacing: 0; }
.muted { color: var(--text-2); }
.up { color: var(--up); }
.down { color: var(--down); }
.nowrap { white-space: nowrap; }
.visually-hidden { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
::selection { background: var(--amber); color: var(--on-amber); }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; } }
`

/** Buttons, fields, badges and the segmented choice: the same on the phone page and the website. */
const COMPONENTS = `.btn { display: inline-flex; align-items: center; justify-content: center; gap: var(--s-2); min-height: var(--tap); padding: 0 var(--s-5); border: 1px solid var(--edge); border-radius: var(--r-2); background: transparent; color: var(--text); font: 600 var(--t-body)/1.2 var(--font-sans); text-decoration: none; cursor: pointer; touch-action: manipulation; transition: background-color 120ms var(--ease), border-color 120ms var(--ease); }
.btn:hover { background: var(--ink-2); border-color: var(--text-2); }
.btn:active { background: var(--ink-1); }
.btn-primary { background: var(--amber); border-color: var(--amber); color: var(--on-amber); }
.btn-primary:hover { background: #FFC14A; border-color: #FFC14A; }
.btn-primary:active { background: #E89E0A; border-color: #E89E0A; }
.btn[data-armed="true"] { border-color: var(--amber); color: var(--amber); }
.btn:disabled { opacity: 0.5; cursor: not-allowed; }
.badge { display: inline-flex; align-items: center; min-height: 22px; padding: 0 var(--s-2); border: 1px solid var(--edge); border-radius: var(--r-1); font: 500 var(--t-label)/1 var(--font-mono); letter-spacing: 0.06em; text-transform: uppercase; white-space: nowrap; color: var(--text); }
.badge-attention { border-color: var(--amber); color: var(--amber); }
.badge-alarm { border-color: var(--amber); background: var(--amber); color: var(--on-amber); }
.badge-quiet { border-style: dashed; color: var(--text-2); }
.field { display: block; }
.field-label { display: block; font-weight: 600; margin-bottom: var(--s-2); }
.field-help { display: block; margin-top: var(--s-2); color: var(--text-2); font-size: var(--t-small); }
.input { display: block; width: 100%; min-height: var(--tap); padding: var(--s-3) var(--s-4); border: 1px solid var(--edge); border-radius: var(--r-2); background: var(--ink-1); color: var(--text); font: 400 1rem/1.3 var(--font-sans); }
.input::placeholder { color: var(--text-2); opacity: 1; }
.input:hover { border-color: var(--text-2); }
.input:focus-visible { outline: var(--focus); outline-offset: 1px; border-color: var(--amber); }
.input-num { font-family: var(--font-mono); font-variant-numeric: tabular-nums; font-size: var(--t-number); color: var(--amber); }
.input-secret { font-family: var(--font-mono); letter-spacing: 0.04em; }
.input-unit { display: flex; align-items: stretch; }
.input-unit .input { border-top-right-radius: 0; border-bottom-right-radius: 0; }
.input-unit .unit { display: flex; align-items: center; padding: 0 var(--s-4); border: 1px solid var(--edge); border-left: 0; border-radius: 0 var(--r-2) var(--r-2) 0; color: var(--text-2); font: 500 var(--t-small)/1 var(--font-mono); }
fieldset.field { border: 0; padding: 0; margin: 0; min-width: 0; }
legend.field-label { padding: 0; }
.segmented { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); border: 1px solid var(--edge); border-radius: var(--r-2); padding: 3px; gap: 3px; }
.segmented label { position: relative; display: flex; align-items: center; justify-content: center; min-height: 42px; padding: var(--s-2) var(--s-3); border-radius: var(--r-1); text-align: center; font-size: var(--t-small); line-height: 1.25; color: var(--text-2); cursor: pointer; }
.segmented input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
.segmented label:has(input:checked) { background: var(--ink-2); color: var(--text); box-shadow: inset 0 -2px 0 var(--amber); }
.segmented label:has(input:focus-visible) { outline: var(--focus); outline-offset: 1px; }
`

/** Everything both surfaces share, in order: faces, tokens, base, components. */
export const TOKENS_CSS = `${FONTS}${TOKENS}${BASE}${COMPONENTS}`
