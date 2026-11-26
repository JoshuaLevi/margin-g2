// The public website's layout, on top of the shared tokens and components (shared/style.ts).
// One column at phone width (16 px gutters, no sideways scroll), two columns from 900 px.
// The lens loop is CSS only (the pages allow no scripts): four real captures, five seconds each,
// paused by hover, by the switch under it, and replaced by the first frame under reduced motion.
import { TOKENS_CSS } from '../shared/style'

const LAYOUT = `:root { --gutter: 16px; --section: 64px; --t-h1: 3.5rem; --t-h2-site: 1.75rem; }
@media (min-width: 900px) { :root { --gutter: 32px; --section: 112px; --t-h1: 6.25rem; --t-h2-site: 2.5rem; } }
body { font-size: 1.0625rem; }
.wrap { max-width: 1200px; margin: 0 auto; padding: 0 var(--gutter); }
.skip { position: absolute; left: var(--s-4); top: -100px; z-index: 2; padding: var(--s-3) var(--s-4); background: var(--amber); color: var(--on-amber); font-weight: 600; border-radius: var(--r-2); }
.skip:focus-visible { top: var(--s-3); }
.mark { flex: none; color: var(--text); }
.mark-stop { fill: var(--amber); }
.brand { display: inline-flex; align-items: center; gap: var(--s-2); font-weight: 600; font-size: 1.125rem; letter-spacing: -0.01em; text-decoration: none; }

.site-head { border-bottom: 1px solid var(--rule); }
.site-head-row { display: flex; align-items: center; justify-content: space-between; gap: var(--s-4); min-height: 64px; }
.site-head ul { display: flex; gap: var(--s-1); list-style: none; padding: 0; margin: 0; }
.site-head nav a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 var(--s-3); color: var(--text-2); text-decoration: none; font-size: var(--t-small); }
.site-head nav a:hover, .site-head nav a[aria-current="page"] { color: var(--text); }
.site-head .wide { display: none; }
@media (min-width: 640px) { .site-head .wide { display: block; } }

/* The hero: what it is, the action, and the lens itself. */
.hero { padding: var(--s-6) 0 var(--section); }
.hero-grid { display: grid; gap: var(--s-6); }
@media (min-width: 900px) {
  .hero { padding-top: var(--s-8); }
  .hero-grid { grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); grid-template-areas: "copy lens" "body lens"; grid-template-rows: auto 1fr; column-gap: var(--s-7); row-gap: 0; }
  .hero-copy { grid-area: copy; } .hero-grid .lens { grid-area: lens; align-self: center; } .hero-body { grid-area: body; }
}
.dest { font: 500 var(--t-small)/1.4 var(--font-mono); color: var(--amber); }
.hero h1 { margin-top: var(--s-3); font-size: var(--t-h1); line-height: 0.95; letter-spacing: -0.04em; }
.hero .lead { margin-top: var(--s-5); font-size: var(--t-lead); line-height: 1.45; max-width: 32ch; }
.hero-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-3) var(--s-5); margin-top: var(--s-6); }
.hero-note { margin-top: var(--s-3); font: 400 var(--t-small)/1.5 var(--font-mono); color: var(--text-2); }
.hero-body { color: var(--text-2); max-width: 54ch; }
@media (min-width: 900px) { .hero-body { margin-top: var(--s-6); } }
.textlink { color: var(--text); font-weight: 600; }

/* The lens: the captures at their own pixels, on the lens's own black. */
.lens, .shot { margin: 0; min-width: 0; }
.lens-screen, .shot-screen { display: grid; place-items: center; background: #000; border: 1px solid var(--rule); border-radius: var(--r-3); padding: var(--s-3); }
.lens-screen img, .shot-screen img { grid-area: 1 / 1; display: block; width: 100%; max-width: 576px; height: auto; }
@media (min-width: 900px) { .lens-screen { padding: var(--s-5); } .lens-screen img { image-rendering: pixelated; } }
.lens-screen img + img { opacity: 0; }
.lens-steps { list-style: none; padding: 0; margin: var(--s-3) 0 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s-1) var(--s-3); counter-reset: step; }
@media (min-width: 600px) { .lens-steps { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
.lens-steps li { counter-increment: step; padding-top: var(--s-2); border-top: 2px solid var(--rule); color: var(--text-2); font-size: var(--t-small); line-height: 1.35; }
.lens-steps li::before { content: counter(step) " "; font-family: var(--font-mono); }
.lens-steps li:first-child { color: var(--text); border-color: var(--amber); }
.lens-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 var(--s-4); margin-top: var(--s-2); color: var(--text-2); font-size: var(--t-small); }
.shot figcaption { color: var(--text-2); font-size: var(--t-small); }
.lens-hold { position: absolute; opacity: 0; width: 1px; height: 1px; }
.switch { position: relative; display: inline-flex; align-items: center; gap: var(--s-2); min-height: 44px; color: var(--text-2); font-size: var(--t-small); cursor: pointer; }
.switch::before { content: ""; flex: none; width: 34px; height: 20px; border: 1px solid var(--edge); border-radius: 10px; }
.switch::after { content: ""; position: absolute; left: 4px; top: 50%; width: 12px; height: 12px; margin-top: -6px; border-radius: 50%; background: var(--text-2); transition: transform 160ms var(--ease), background-color 160ms var(--ease); }
.lens-hold:checked ~ .lens-foot .switch { color: var(--text); }
.lens-hold:checked ~ .lens-foot .switch::before { border-color: var(--amber); }
.lens-hold:checked ~ .lens-foot .switch::after { transform: translateX(14px); background: var(--amber); }
.lens-hold:focus-visible ~ .lens-foot .switch { outline: var(--focus); outline-offset: 2px; border-radius: var(--r-1); }
@keyframes lens-frame { 0%, 24.9% { opacity: 1; } 25%, 100% { opacity: 0; } }
@keyframes lens-step { 0%, 24.9% { color: var(--text); border-color: var(--amber); } 25%, 100% { color: var(--text-2); border-color: var(--rule); } }
@media (prefers-reduced-motion: no-preference) {
  .lens-screen img { animation: lens-frame 20s linear infinite; }
  .lens-steps li { animation: lens-step 20s linear infinite; }
  .lens-screen img:nth-child(2), .lens-steps li:nth-child(2) { animation-delay: -15s; }
  .lens-screen img:nth-child(3), .lens-steps li:nth-child(3) { animation-delay: -10s; }
  .lens-screen img:nth-child(4), .lens-steps li:nth-child(4) { animation-delay: -5s; }
  .lens:hover .lens-screen img, .lens:hover .lens-steps li, .lens-hold:checked ~ .lens-screen img, .lens-hold:checked ~ .lens-steps li { animation-play-state: paused; }
}
@media (prefers-reduced-motion: reduce) { .lens-foot .switch { display: none; } }

/* Sections: a hairline and room, no boxes. */
.section { border-top: 1px solid var(--rule); padding: var(--section) 0; }
.section-head { max-width: 60ch; }
.section h2 { font-size: var(--t-h2-site); letter-spacing: -0.02em; }
.section-head p { margin-top: var(--s-4); color: var(--text-2); }
.split { display: grid; gap: var(--s-6); margin-top: var(--s-7); }
@media (min-width: 900px) { .split { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: var(--s-7); align-items: start; } .split.flip { grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); } }
.shot figcaption { margin-top: var(--s-3); max-width: 60ch; }
.shot figcaption strong { color: var(--text); font-weight: 600; }
.pair { display: grid; gap: var(--s-6); margin-top: var(--s-7); }
@media (min-width: 700px) { .pair { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.trio { display: grid; gap: var(--s-6); margin-top: var(--s-7); counter-reset: shot; }
@media (min-width: 900px) { .trio { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--s-5); } }
.trio .shot figcaption::before { counter-increment: shot; content: counter(shot) "  "; font-family: var(--font-mono); color: var(--amber); white-space: pre; }

/* Position and risk rows: a label, a tabular value, and what it means. */
.readout { margin: 0; }
.readout > div { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: var(--s-4); padding: var(--s-3) 0; border-top: 1px solid var(--rule); }
.readout > div:last-child { border-bottom: 1px solid var(--rule); }
.readout dt { font-weight: 600; }
.readout dd { margin: 0; }
.readout .val { grid-column: 2; grid-row: 1; text-align: right; font-family: var(--font-mono); font-variant-numeric: tabular-nums; white-space: nowrap; }
.readout .val.stop { color: var(--amber); }
.readout .why { grid-column: 1 / -1; margin-top: var(--s-1); color: var(--text-2); font-size: var(--t-small); }

/* The confirm card, line by line: what the lens says, and why it says it. */
.card { margin: 0; border: 1px solid var(--edge); border-top: 3px solid var(--amber); border-radius: var(--r-2); background: var(--ink-1); }
.card > div { display: grid; gap: var(--s-1); padding: var(--s-3) var(--s-4); border-top: 1px solid var(--rule); }
.card > div:first-child { border-top: 0; }
@media (min-width: 700px) { .card > div { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); column-gap: var(--s-5); align-items: baseline; } }
.card dt { font-family: var(--font-mono); font-size: var(--t-small); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.card dd { margin: 0; color: var(--text-2); font-size: var(--t-small); }
.card .yes { color: var(--amber); }
.card-note { margin-top: var(--s-4); color: var(--text-2); font-size: var(--t-small); }
.keeps { margin-top: var(--s-7); max-width: 64ch; }
.keeps h3 { font-size: var(--t-lead); }
.keeps p { margin-top: var(--s-3); color: var(--text-2); }

/* Measured: a plain table of real numbers, right-aligned and tabular. */
.measure { width: 100%; border-collapse: collapse; margin-top: var(--s-6); font-size: var(--t-small); }
.measure caption { text-align: left; color: var(--text-2); padding-bottom: var(--s-3); }
.measure th, .measure td { padding: var(--s-3) var(--s-2) var(--s-3) 0; border-bottom: 1px solid var(--rule); text-align: left; vertical-align: baseline; }
.measure thead th { color: var(--text-2); font-weight: 400; font-family: var(--font-mono); font-size: var(--t-label); letter-spacing: 0.04em; }
.measure .n { text-align: right; font-family: var(--font-mono); font-variant-numeric: tabular-nums; white-space: nowrap; padding-left: var(--s-3); padding-right: 0; }
.measure tbody th { font-weight: 400; }
.facts { list-style: none; padding: 0; margin: var(--s-6) 0 0; display: grid; gap: var(--s-4); }
.facts li { padding-left: var(--s-4); border-left: 2px solid var(--rule); color: var(--text-2); }
.facts strong { color: var(--text); font-weight: 600; }
.honest { margin-top: var(--s-6); color: var(--text-2); font-size: var(--t-small); max-width: 64ch; }

/* The rules: term and plain words, two columns on a wide screen. */
.rules { display: grid; gap: var(--s-5) var(--s-7); margin-top: var(--s-7); }
@media (min-width: 900px) { .rules { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.rules > div { padding-top: var(--s-4); border-top: 1px solid var(--rule); }
.rules dt { font-weight: 600; }
.rules dd { margin: var(--s-2) 0 0; color: var(--text-2); }
.rules .key dt { color: var(--amber); }
.more { margin-top: var(--s-6); }

/* Set up: five numbered steps, the video slot first. */
.slot { margin-top: var(--s-6); padding: var(--s-4) var(--s-5); border: 1px dashed var(--edge); border-radius: var(--r-2); color: var(--text-2); max-width: 64ch; }
ol.steps { list-style: none; padding: 0; margin: var(--s-6) 0 0; counter-reset: step; max-width: 72ch; }
ol.steps > li { counter-increment: step; position: relative; padding: var(--s-5) 0 var(--s-5) 3.25rem; border-top: 1px solid var(--rule); color: var(--text-2); }
ol.steps > li::before { content: counter(step); position: absolute; left: 0; top: var(--s-5); width: 2.25rem; height: 2.25rem; display: grid; place-items: center; border: 1px solid var(--edge); border-radius: var(--r-2); font: 500 var(--t-body)/1 var(--font-mono); color: var(--text); }
ol.steps strong { display: block; margin-bottom: var(--s-1); color: var(--text); font-size: 1.125rem; }
ol.steps em { font-style: normal; color: var(--text); }

.setup-grid { display: grid; gap: var(--s-7); }
@media (min-width: 900px) { .setup-grid { grid-template-columns: minmax(0, 7fr) minmax(0, 4fr); align-items: start; } .phone-shot { position: sticky; top: var(--s-6); margin-top: var(--s-6); } }
.phone-shot { margin: 0; max-width: 340px; }
.phone-shot img { display: block; width: 100%; height: auto; border: 1px solid var(--edge); border-radius: 18px; }
.phone-shot figcaption { margin-top: var(--s-3); color: var(--text-2); font-size: var(--t-small); }

/* Questions and developers. */
.faq { margin: var(--s-6) 0 0; max-width: 72ch; }
.faq dt { font-weight: 600; padding-top: var(--s-5); border-top: 1px solid var(--rule); }
.faq dt:first-child { border-top: 0; padding-top: 0; }
.faq dd { margin: var(--s-2) 0 var(--s-5); color: var(--text-2); }
.dev { max-width: 72ch; }
.dev p, .dev ol { margin-top: var(--s-4); }
.dev ol { padding-left: 1.5em; color: var(--text-2); }
.dev li + li { margin-top: var(--s-2); }
.dev code { padding: 1px 5px; border-radius: var(--r-1); background: var(--ink-1); color: var(--text); }

/* Support and privacy: a reading column. */
.doc { padding: var(--s-6) 0 var(--section); }
@media (min-width: 900px) { .doc { padding-top: var(--s-8); } }
.doc-col { max-width: 760px; }
.doc h1 { font-size: clamp(2.25rem, 1.5rem + 3vw, 3.5rem); letter-spacing: -0.03em; }
.doc .lead { margin-top: var(--s-4); font-size: var(--t-lead); line-height: 1.45; }
.doc h2 { margin-top: var(--s-8); font-size: var(--t-h2); letter-spacing: -0.015em; }
.doc h2 + * { margin-top: var(--s-4); }
.doc p + p { margin-top: var(--s-4); }
.doc ul { padding-left: 1.25em; color: var(--text-2); }
.doc ul li + li { margin-top: var(--s-3); }
.doc dl { margin: var(--s-4) 0 0; }
.doc dt { font-weight: 600; margin-top: var(--s-5); }
.doc dt:first-child { margin-top: 0; }
.doc dd { margin: var(--s-2) 0 0; color: var(--text-2); }
.doc .faq dt { margin-top: 0; }
.doc .contact { padding: var(--s-4) var(--s-5); border-left: 2px solid var(--amber); background: var(--ink-1); }
.doc .back { margin-top: var(--s-7); }
.stored { width: 100%; border-collapse: collapse; font-size: var(--t-small); }
.stored th, .stored td { text-align: left; vertical-align: top; padding: var(--s-3) var(--s-4) var(--s-3) 0; border-bottom: 1px solid var(--rule); }
.stored thead th { color: var(--text-2); font: 400 var(--t-label)/1.4 var(--font-mono); letter-spacing: 0.04em; }
.stored td:nth-child(n+2) { color: var(--text-2); }
@media (max-width: 640px) { .stored, .stored tbody, .stored tr, .stored td { display: block; } .stored thead { display: none; } .stored tr { padding: var(--s-3) 0; border-bottom: 1px solid var(--rule); } .stored td { border: 0; padding: 2px 0; } .stored td:first-child { color: var(--text); } }

.site-foot { border-top: 1px solid var(--rule); padding: var(--s-7) 0 var(--s-8); font-size: var(--t-small); }
.site-foot-grid { display: grid; gap: var(--s-5); }
@media (min-width: 900px) { .site-foot-grid { grid-template-columns: minmax(0, 1fr) auto; } .foot-small { grid-column: 1 / -1; } }
.site-foot .brand { margin-bottom: var(--s-2); }
.foot-links { list-style: none; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: var(--s-1) var(--s-5); }
.foot-links a { display: inline-flex; align-items: center; min-height: 44px; }
.foot-small { max-width: 72ch; }
`

/** Tokens, shared components and the website layout: what every public page inlines. */
export const SITE_CSS = `${TOKENS_CSS}${LAYOUT}`
