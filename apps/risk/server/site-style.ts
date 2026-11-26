// The public website's layout, on top of the shared tokens and components (shared/style.ts).
// One column at phone width (16 px gutters, no sideways scroll), two columns from 900 px.
// The lens loop is CSS only (the pages allow no scripts): four real captures, each on screen for
// as long as its moment needs (DWELL), a timer bar under the lit step, paused by hover or the
// Pause control, and replaced by the first frame under reduced motion.
import { TOKENS_CSS } from '../shared/style'

/** Seconds each hero frame stays: glance, listening, the card (reading it is the point), set. */
const DWELL = [4, 3, 7, 3] as const
/** The black between two frames, the way the lens repaints a page; at a frame's end, so the page opens on a frame. */
const BLANK = 0.08

/**
 * The hero loop: per frame its image, its step's text and its step's timer bar, each with its own
 * keyframes on one shared cycle. Linear keyframes 0.01 % apart make the cuts instant.
 */
function loopCss(): string {
  const total = DWELL.reduce((a, b) => a + b, 0)
  const at = (s: number) => `${Math.max(0, Math.min(100, (s / total) * 100)).toFixed(2)}%`
  const just = (s: number) => at(s + total / 10_000)
  const shown = (name: string, on: string, off: string, from: number, to: number) =>
    from === 0 ? `@keyframes ${name} { 0%, ${at(to)} { ${on} } ${just(to)}, 100% { ${off} } }` : to >= total ? `@keyframes ${name} { 0%, ${at(from - total / 10_000)} { ${off} } ${at(from)}, 100% { ${on} } }` : `@keyframes ${name} { 0%, ${at(from - total / 10_000)} { ${off} } ${at(from)}, ${at(to)} { ${on} } ${just(to)}, 100% { ${off} } }`
  const fill = (name: string, from: number, to: number) =>
    to >= total ? `@keyframes ${name} { 0%, ${at(from)} { transform: scaleX(0); } 100% { transform: scaleX(1); } }` : `@keyframes ${name} { 0%${from === 0 ? '' : `, ${at(from)}`} { transform: scaleX(0); } ${at(to)} { transform: scaleX(1); } ${just(to)}, 100% { transform: scaleX(0); } }`
  const keyframes: string[] = []
  const rules: string[] = []
  let from = 0
  DWELL.forEach((dwell, i) => {
    const n = i + 1
    const to = from + dwell
    keyframes.push(shown(`lens-frame-${n}`, 'opacity: 1;', 'opacity: 0;', from, to - BLANK))
    keyframes.push(shown(`lens-step-${n}`, 'color: var(--text);', 'color: var(--text-2);', from, to))
    keyframes.push(fill(`lens-timer-${n}`, from, to))
    rules.push(`  .lens-screen img:nth-child(${n}) { animation-name: lens-frame-${n}; } .lens-steps li:nth-child(${n}) { animation-name: lens-step-${n}; } .lens-steps li:nth-child(${n})::after { animation-name: lens-timer-${n}; }`)
    from = to
  })
  return `${keyframes.join('\n')}
@media (prefers-reduced-motion: no-preference) {
  .lens-screen img, .lens-steps li, .lens-steps li::after { animation-duration: ${total}s; animation-timing-function: linear; animation-iteration-count: infinite; }
${rules.join('\n')}
  .lens:hover .lens-screen img, .lens:hover .lens-steps li, .lens:hover .lens-steps li::after,
  .lens:has(.lens-hold:checked) .lens-screen img, .lens:has(.lens-hold:checked) .lens-steps li, .lens:has(.lens-hold:checked) .lens-steps li::after { animation-play-state: paused; }
}`
}

const LOOP = loopCss()

// Type scale on the site: 80 display, 40 h2, 20 lead and h3, 17 body, 15 caption, 12 table heads.
const LAYOUT = `:root { --gutter: 16px; --section: 56px; --t-h1: 3.5rem; --t-h2-site: 1.75rem; --t-body: 1.0625rem; --t-small: 0.9375rem; }
@media (min-width: 900px) { :root { --gutter: 32px; --section: 96px; --t-h1: 5rem; --t-h2-site: 2.5rem; } }
.wrap { max-width: 1200px; margin: 0 auto; padding: 0 var(--gutter); }
.skip { position: absolute; left: var(--s-4); top: -100px; z-index: 2; padding: var(--s-3) var(--s-4); background: var(--amber); color: var(--on-amber); font-weight: 600; border-radius: var(--r-2); }
.skip:focus-visible { top: var(--s-3); }
.mark { flex: none; color: var(--text); }
.mark-stop { fill: var(--amber); }
.brand { display: inline-flex; align-items: center; gap: var(--s-2); font-weight: 600; letter-spacing: -0.01em; text-decoration: none; }
code { font-size: var(--t-small); }

.site-head { border-bottom: 1px solid var(--rule); }
.site-head-row { display: flex; align-items: center; justify-content: space-between; gap: var(--s-4); min-height: 64px; }
.site-head ul { display: flex; gap: var(--s-1); list-style: none; padding: 0; margin: 0; }
.site-head nav a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 var(--s-3); color: var(--text-2); text-decoration: none; font-size: var(--t-small); }
.site-head nav a:hover, .site-head nav a[aria-current="page"] { color: var(--text); }
.site-head .wide { display: none; }
@media (min-width: 640px) { .site-head .wide { display: block; } }

/* The hero: what it is, the action, and the lens itself, which takes the larger column. */
.hero { padding: var(--s-6) 0 var(--section); }
.hero-grid { display: grid; gap: var(--s-6); }
@media (min-width: 900px) { .hero { padding-top: var(--s-8); } .hero-grid { grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); column-gap: var(--s-7); align-items: start; } }
.dest { font: 500 var(--t-small)/1.4 var(--font-mono); color: var(--amber); }
.hero h1 { margin-top: var(--s-3); font-size: var(--t-h1); line-height: 0.95; letter-spacing: -0.04em; }
/* The promise: one line, the second thing you read after the name. */
.promise { margin-top: var(--s-5); font-size: var(--t-h2-site); font-weight: 600; line-height: 1.12; letter-spacing: -0.02em; max-width: 18ch; text-wrap: balance; }
.hero .lead { margin-top: var(--s-4); color: var(--text-2); max-width: 40ch; }
.hero-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-3) var(--s-5); margin-top: var(--s-6); }
.hero-note { margin-top: var(--s-3); font: 400 var(--t-small)/1.5 var(--font-mono); color: var(--text-2); }
.textlink { color: var(--text); font-weight: 600; }

/* The lens: the captures at their own pixels, on the lens's own black, in a frame you can see. */
.lens, .shot { margin: 0; min-width: 0; }
.lens-screen, .shot-screen { display: grid; place-items: center; background: #000; border: 1px solid var(--edge); border-radius: var(--r-3); padding: var(--s-2); }
.lens-screen img, .shot-screen img { grid-area: 1 / 1; display: block; width: 100%; max-width: 576px; height: auto; }
@media (min-width: 900px) { .lens-screen, .shot-screen.native { padding: var(--s-5); } .card-split .shot-screen.native img { image-rendering: pixelated; } }
/* Nearest-neighbour only where a capture is drawn at exactly 576 px (1x, or 2x on a retina screen). */
@media (min-width: 1200px) { .lens-screen img, .shot-screen.native img { image-rendering: pixelated; } }
/* On a phone the captures run edge to edge: every lens pixel counts at 390 px. */
@media (max-width: 599px) {
  .lens-screen, .shot-screen { margin-inline: calc(var(--gutter) * -1); border-radius: 0; border-inline: 0; padding: var(--s-2); }
  /* The benefits end on the quiet capture: its bottom edge is the next section's rule. */
  .benefits { padding-bottom: 0; } .benefits .benefit:last-child .shot-screen { border-bottom: 0; }
}
.lens-screen img + img { opacity: 0; }
.lens-steps { list-style: none; padding: 0; margin: var(--s-3) 0 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s-2) var(--s-3); counter-reset: step; }
@media (min-width: 600px) { .lens-steps { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
.lens-steps li { position: relative; counter-increment: step; padding-top: var(--s-3); border-top: 2px solid var(--rule); color: var(--text-2); font-size: var(--t-small); line-height: 1.35; text-wrap: balance; }
.lens-steps li::before { content: counter(step) " "; font-family: var(--font-mono); }
/* The timer: an amber bar that fills over the step's time on screen, on the hairline track. */
.lens-steps li::after { content: ""; position: absolute; left: 0; right: 0; top: -2px; height: 2px; background: var(--amber); transform: scaleX(0); transform-origin: left; }
.lens-steps li:first-child { color: var(--text); }
.lens-steps li:first-child::after { transform: scaleX(1); }
.lens-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 var(--s-4); margin-top: var(--s-2); color: var(--text-2); font-size: var(--t-small); }
/* Pause: the checkbox is the button, drawn as pause bars while playing and a play triangle when held. */
.pause { display: inline-flex; align-items: center; gap: var(--s-2); min-height: 44px; font: 400 var(--t-small)/1 var(--font-mono); color: var(--text-2); cursor: pointer; }
.pause input { appearance: none; -webkit-appearance: none; flex: none; width: 28px; height: 28px; margin: 0; border: 1px solid var(--edge); border-radius: var(--r-2); cursor: pointer;
  background: linear-gradient(var(--text-2), var(--text-2)) 9px 8px / 3px 10px no-repeat, linear-gradient(var(--text-2), var(--text-2)) 14px 8px / 3px 10px no-repeat; }
.pause input:checked { border-color: var(--amber);
  background: linear-gradient(to top right, var(--amber) 50%, transparent 50%) 10px 8px / 9px 5px no-repeat, linear-gradient(to bottom right, var(--amber) 50%, transparent 50%) 10px 13px / 9px 5px no-repeat; }
.pause input:focus-visible { outline: var(--focus); outline-offset: 2px; }
.pause .held { display: none; }
.pause:has(input:checked) { color: var(--text); }
.pause:has(input:checked) .held { display: inline; }
.pause:has(input:checked) .playing { display: none; }
@media (forced-colors: active) {
  .pause input { forced-color-adjust: none; border-color: CanvasText; background: linear-gradient(CanvasText, CanvasText) 9px 8px / 3px 10px no-repeat, linear-gradient(CanvasText, CanvasText) 14px 8px / 3px 10px no-repeat; }
  .lens-steps li::after { forced-color-adjust: none; background: Highlight; }
  .pause input:checked { border-color: Highlight; background: linear-gradient(to top right, Highlight 50%, transparent 50%) 10px 8px / 9px 5px no-repeat, linear-gradient(to bottom right, Highlight 50%, transparent 50%) 10px 13px / 9px 5px no-repeat; }
}
${LOOP}
@media (prefers-reduced-motion: reduce) { .lens-foot .pause { display: none; } }

/* Sections: a hairline and room, no boxes. */
.section { border-top: 1px solid var(--rule); padding: var(--section) 0; }
.section-head { max-width: 60ch; }
.section h2 { font-size: var(--t-h2-site); letter-spacing: -0.02em; }
.section-head p { margin-top: var(--s-4); color: var(--text-2); }
.split { display: grid; gap: var(--s-6); margin-top: var(--s-7); }
@media (min-width: 900px) { .split { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: var(--s-7); align-items: start; } .split > .sticky { position: sticky; top: var(--s-9); } }
.shot figcaption { margin-top: var(--s-3); max-width: 60ch; color: var(--text-2); font-size: var(--t-small); }
.shot figcaption:first-child { margin: 0 0 var(--s-3); }
.shot figcaption strong { color: var(--text); font-weight: 600; }
/* Benefits: a heading, one or two lines, and one real capture. Wide ones put the capture and its
   explanation side by side under the text; a duo sets text and capture side by side, and flip
   swaps the sides, so the page alternates. */
.benefit + .benefit { margin-top: var(--s-9); }
.benefit-head { max-width: 52ch; }
.benefit-head p { margin-top: var(--s-4); color: var(--text-2); }
.benefit-head p.small { margin-top: var(--s-3); font-size: var(--t-small); }
.benefit.duo { display: grid; gap: var(--s-5); }
@media (min-width: 900px) {
  .benefit.duo { grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); column-gap: var(--s-7); align-items: center; }
  .benefit.duo.flip { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); }
  .benefit.duo.flip > .benefit-head { order: 2; }
  .benefit.duo .shot-screen { padding: var(--s-5); }
}

/* Position and risk rows: a label, a tabular value, and what it means. */
.readout { margin: 0; }
.readout > div { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: var(--s-4); padding: var(--s-3) 0; border-top: 1px solid var(--rule); }
.readout > div:last-child { border-bottom: 1px solid var(--rule); }
.readout dt { font-weight: 600; }
.readout dd { margin: 0; }
.readout .val { grid-column: 2; grid-row: 1; text-align: right; font-family: var(--font-mono); font-variant-numeric: tabular-nums; white-space: nowrap; }
.readout .val.stop { color: var(--amber); }
.readout .why { grid-column: 1 / -1; margin-top: var(--s-1); color: var(--text-2); font-size: var(--t-small); }

/* The confirm card at the lens's own size, and beside it what each of its lines is for. */
.card-split { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-6); margin-top: var(--s-7); }
@media (min-width: 900px) { .card-split { grid-template-columns: 626px minmax(0, 1fr); gap: var(--s-6); align-items: start; } }
.card { margin: 0; border: 1px solid var(--edge); border-top: 3px solid var(--amber); border-radius: var(--r-2); background: var(--ink-1); }
.card > div { display: grid; gap: var(--s-1); padding: var(--s-3) var(--s-4); border-top: 1px solid var(--rule); }
.card > div:first-child { border-top: 0; }
.card dt { font-family: var(--font-mono); font-size: 0.875rem; font-variant-numeric: tabular-nums; }
/* Each " · " segment of a lens line holds together, with the dot at the end of the segment before
   it; a segment breaks inside itself only when it cannot fit (a narrow phone, a long translation). */
.card dt .seg { display: inline-block; max-width: 100%; }
.card dd { margin: 0; color: var(--text-2); font-size: var(--t-small); }
.card .yes { color: var(--amber); }

/* Measured: a plain table of real numbers, right-aligned and tabular. */
.measure { width: 100%; border-collapse: collapse; margin-top: var(--s-6); font-size: var(--t-small); }
.measure caption { text-align: left; color: var(--text-2); padding-bottom: var(--s-3); }
.measure th, .measure td { padding: var(--s-3) var(--s-2) var(--s-3) 0; border-bottom: 1px solid var(--rule); text-align: left; vertical-align: baseline; }
.measure thead th { color: var(--text-2); font-weight: 400; font-family: var(--font-mono); font-size: var(--t-label); letter-spacing: 0.04em; }
.measure .n { text-align: right; font-family: var(--font-mono); font-variant-numeric: tabular-nums; white-space: nowrap; padding-left: var(--s-3); padding-right: 0; }
.measure tbody th { font-weight: 400; }
@media (max-width: 479px) { .measure .n { padding-left: var(--s-4); } }
.facts { list-style: none; padding: 0; margin: var(--s-6) 0 0; display: grid; gap: var(--s-4); }
.facts li { padding-left: var(--s-4); border-left: 2px solid var(--rule); color: var(--text-2); }
.facts strong { color: var(--text); font-weight: 600; }
.honest { margin-top: var(--s-6); color: var(--text-2); font-size: var(--t-small); max-width: 64ch; }

/* The rules: term and plain words, two columns on a wide screen. */
.rules { display: grid; gap: var(--s-5) var(--s-7); margin-top: var(--s-7); }
@media (min-width: 900px) { .rules { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.rules > div { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-content: start; column-gap: var(--s-4); padding-top: var(--s-4); border-top: 1px solid var(--rule); }
.rules dt { font-weight: 600; }
.rules dd { margin: 0; }
.rules .val { grid-column: 2; grid-row: 1; text-align: right; font: 400 var(--t-small)/1.55 var(--font-mono); font-variant-numeric: tabular-nums; color: var(--text); }
.rules .val.stop { color: var(--amber); }
.rules .why { grid-column: 1 / -1; margin-top: var(--s-2); color: var(--text-2); }
.more { margin-top: var(--s-6); }

/* The way in: what you need, in rows, each with its one action. */
.paths { list-style: none; padding: 0; margin: var(--s-6) 0 0; max-width: 960px; }
.paths li { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-1) var(--s-5); align-items: center; padding: var(--s-4) 0; border-top: 1px solid var(--rule); }
.paths li:last-child { border-bottom: 1px solid var(--rule); }
.path-name { font-weight: 600; }
.path-what { color: var(--text-2); }
.paths .btn { justify-self: start; margin-top: var(--s-2); }
/* From 700 px the rows share one grid (subgrid), so the actions line up however long their labels are. */
@media (min-width: 700px) {
  .paths { display: grid; grid-template-columns: minmax(0, 4fr) minmax(0, 6fr) minmax(200px, auto); }
  .paths li { grid-column: 1 / -1; grid-template-columns: subgrid; min-height: 72px; }
  .paths .btn { justify-self: stretch; margin-top: 0; white-space: nowrap; }
}

/* Set up: five numbered steps beside the real phone page. */
.slot { margin-top: var(--s-4); color: var(--text-2); max-width: 64ch; }
ol.steps { list-style: none; padding: 0; margin: var(--s-6) 0 0; counter-reset: step; max-width: 72ch; }
ol.steps > li { counter-increment: step; position: relative; padding: var(--s-5) 0 var(--s-5) 3.25rem; border-top: 1px solid var(--rule); color: var(--text-2); }
ol.steps > li::before { content: counter(step); position: absolute; left: 0; top: var(--s-5); width: 2.25rem; height: 2.25rem; display: grid; place-items: center; border: 1px solid var(--edge); border-radius: var(--r-2); font: 500 var(--t-body)/1 var(--font-mono); color: var(--text); }
ol.steps strong { display: block; margin-bottom: var(--s-1); color: var(--text); }
ol.steps em { font-style: normal; color: var(--text); }
.setup-grid { display: grid; gap: var(--s-6); }
@media (min-width: 900px) { .setup-grid { grid-template-columns: minmax(0, 7fr) minmax(0, 4fr); column-gap: var(--s-7); align-items: start; } .phone-shot { position: sticky; top: var(--s-9); margin-top: var(--s-6); } }
.phone-shot { margin: 0; max-width: 260px; }
@media (min-width: 900px) { .phone-shot { max-width: 340px; } }
.phone-shot figcaption { margin-bottom: var(--s-3); color: var(--text-2); font-size: var(--t-small); }
.phone-shot img { display: block; width: 100%; height: auto; border: 1px solid var(--edge); border-radius: 18px; }

/* Questions and developers. */
.faq { margin: var(--s-6) 0 0; max-width: 72ch; }
.faq dt { font-weight: 600; padding-top: var(--s-5); border-top: 1px solid var(--rule); }
.faq dt:first-child { border-top: 0; padding-top: 0; }
.faq dd { margin: var(--s-2) 0 0; padding-bottom: var(--s-5); color: var(--text-2); }
/* On the home page the questions sit in two columns, each in its own group. */
.faq-grid { max-width: none; display: grid; gap: 0 var(--s-7); }
@media (min-width: 900px) { .faq-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.faq-grid > div { border-top: 1px solid var(--rule); padding-top: var(--s-5); }
.faq-grid dt { border-top: 0; padding-top: 0; }
.dev { max-width: 72ch; }
.dev p, .dev ol { margin-top: var(--s-4); }
.dev ol { padding-left: 1.5em; }
.dev li + li { margin-top: var(--s-2); }
.dev code { padding: 1px 5px; border-radius: var(--r-1); background: var(--ink-1); color: var(--text); }

/* Support and privacy: a reading column. */
.doc { padding-block: var(--s-6) var(--section); }
@media (min-width: 900px) { .doc { padding-block-start: var(--s-8); } }
.doc-col { max-width: 760px; }
.doc h1 { font-size: clamp(2.25rem, 1.5rem + 3vw, 3.5rem); letter-spacing: -0.03em; }
.doc .lead { margin-top: var(--s-4); font-size: var(--t-lead); line-height: 1.45; }
.doc h2 { margin-top: var(--s-8); font-size: var(--t-h2); letter-spacing: -0.015em; }
.doc h2 + * { margin-top: var(--s-4); }
.doc p + p, .doc table + p, .doc dl + p { margin-top: var(--s-5); }
.doc ul { padding-left: 1.25em; color: var(--text-2); }
.doc ul li + li { margin-top: var(--s-3); }
.doc dl { margin: var(--s-4) 0 0; }
.doc dt { font-weight: 600; margin-top: var(--s-5); }
.doc dt:first-child { margin-top: 0; }
.doc dd { margin: var(--s-2) 0 0; color: var(--text-2); }
.doc .faq dt { margin-top: 0; }
.doc .faq dd { padding-bottom: var(--s-5); }
.doc .contact { padding: var(--s-5); border-radius: var(--r-2); background: var(--ink-1); }
.doc .contact-action { margin-top: var(--s-4); }
.doc .back { margin-top: var(--s-7); }
.stored { width: 100%; border-collapse: collapse; font-size: var(--t-small); }
.stored th, .stored td { text-align: left; vertical-align: top; padding: var(--s-3) var(--s-4) var(--s-3) 0; border-bottom: 1px solid var(--rule); }
.stored th:nth-child(1) { width: 44%; } .stored th:nth-child(2) { width: 22%; } .stored th:nth-child(3) { width: 34%; }
.stored thead th { color: var(--text-2); font: 400 var(--t-label)/1.4 var(--font-mono); letter-spacing: 0.04em; }
.stored td:nth-child(n+2) { color: var(--text-2); }
@media (max-width: 640px) {
  .stored, .stored tbody, .stored tr, .stored td { display: block; } .stored thead { display: none; }
  .stored tr { padding: var(--s-4) 0; border-bottom: 1px solid var(--rule); } .stored td { border: 0; padding: 0; }
  .stored td:first-child { font-weight: 600; } .stored td + td { margin-top: var(--s-2); }
  .stored td:nth-child(n+2) { color: var(--text); }
  .stored td[data-label]::before { content: attr(data-label); display: block; color: var(--text-2); }
}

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
