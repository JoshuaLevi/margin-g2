# Margin style guide: Night desk terminal

Margin is the read-out on a trader's desk at night: a dark desk, warm white type, amber for the numbers you set and the one action that matters, and the lens's own green captures as the only pictures. Everything below serves one job: a number you can trust at a glance.

It covers the two surfaces Margin draws in a browser: the **phone page** (`src/phone.ts`, the Even app's WebView) and the **public website** (`/`, `/support`, `/privacy`, served by `server/`). The lens UI (576 x 288, green micro-LED, `src/lens/`) has its own rules and is not part of this guide.

| Phone page, new device | Phone page, DEMO | Website, desktop | Website, phone |
| --- | --- | --- | --- |
| ![The phone page as a new device sees it: header with TESTNET badge, Your Binance testnet key with three steps, the API Key and Secret Key fields, Save my key, then Access code and Unlock](style/phone-setup-390.png) | ![The phone page in DEMO: DEMO badge and notice, Connections with NOT SET badges, Settings with the alert threshold, the size cap and the quiet corner choice, Safety and privacy, Forget my data, and an empty Recent actions](style/phone-demo-390.png) | ![The website's first screen at 1440 px: the Margin wordmark, the destination line, the lead, Get it on Even Hub (beta), and the lens capture with its four steps](style/site-home-1440.png) | ![The website's first screen at 390 px: the same, stacked, with the lens in the first screen](style/site-home-390.png) |

## Where the tokens live

| File | What it holds | Used by |
| --- | --- | --- |
| `shared/style.ts` | `TOKENS_CSS`: the IBM Plex faces, every custom property below, the base (focus, numbers, reduced motion) and the shared components (buttons, badges, fields, segmented choice) | both surfaces |
| `src/phone-style.ts` | the phone page layout | `vite.config.ts` inlines tokens + layout into `index.html` at the `<!-- margin:style -->` marker, so the page is styled before any script runs |
| `server/site-style.ts` | the website layout (hero, lens loop, sections, readout, card, tables, footer) | `server/site-page.ts`, the frame every public page shares |
| `public/fonts/` | IBM Plex Sans 400/600 and Mono 400/500, latin subset, with their OFL licences | Vite serves them at `/fonts/`; the server embeds the same files (below) |

The pages allow no scripts (`default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'`), so the CSS is inlined and the lens loop is CSS only. The Vercel function has no files of its own: `npm run site:assets` embeds every file in `server/site-sources.ts` (fonts, lens captures, icons, the social card) into `server/site-assets.gen.ts`, and `test/home.test.ts` fails when that file and its sources differ.

To add a page that matches: build its `<main>` with the classes below and return `sitePage({ path, title, description, main })` through `sendPage(c, html)`.

## Colour

Dark only (`color-scheme: dark`). Ratios are WCAG 2 contrast ratios, measured on the exact hex values.

| Token | Value | Role | Contrast |
| --- | --- | --- | --- |
| `--ink-0` | `#0A0A0B` | the ground | - |
| `--ink-1` | `#141416` | fields, the confirm card, code | - |
| `--ink-2` | `#1C1C1F` | hover and the selected segment | - |
| `--rule` | `#26262A` | hairlines between sections and rows (decoration, not a boundary) | 1.31 on ink-0 |
| `--edge` | `#6A6A70` | boundaries you act on: field, outline button, badge, switch | 3.68 on ink-0, 3.42 on ink-1 (UI minimum 3) |
| `--text` | `#EDEBE6` | text, warm white | 16.61 on ink-0, 15.44 on ink-1, 14.27 on ink-2 |
| `--text-2` | `#A8A49B` | secondary text, help, captions | 7.96 on ink-0, 7.40 on ink-1, 6.84 on ink-2 |
| `--amber` | `#FFB21A` | the accent: numbers you set (stop, cap, threshold), the primary action, focus, the destination line | 10.96 on ink-0, 10.19 on ink-1, 9.42 on ink-2 |
| `--on-amber` | `#0A0A0B` | text on amber | 10.96 on amber, 12.23 on hover `#FFC14A`, 8.79 on pressed `#E89E0A` |
| `--up` | `#2BD67B` | profit only | 10.37 on ink-0, 9.64 on ink-1 |
| `--down` | `#FF4D4D` | loss and risk only (what a stop costs) | 6.05 on ink-0, 5.63 on ink-1 |

Every text pair passes AA for body text (4.5). `--text`, `--amber` and `--up` pass AAA (7) on every surface, `--text-2` on ink-0 and ink-1; `--down` (6.05) is only ever used for numbers.

- **One accent, one job.** Amber marks what you set or what needs you. Never amber for decoration, never a second accent.
- **Up and down are for money and risk.** A connection that works is not green; a broken one is not red. Status is a plain word (status words, below); only a problem is amber.
- **No glows, no gradients, no purple.** Light comes only from the lens captures, which are the hardware's own green.

## Type

| Face | Why |
| --- | --- |
| **IBM Plex Sans** 400, 600 | Drawn from IBM's engineering heritage: plain, slightly mechanical, readable at 14 px on a dark ground. Not one of the faces everyone reaches for. |
| **IBM Plex Mono** 400, 500 | The same family's terminal voice, for numbers, the destination line and the lens's own lines. Its figures are tabular by design. |

The fallback `Plex Sans Fallback` is Arial with size and line metrics matched to Plex Sans, so text does not jump when the face arrives (`font-display: swap`).

| Step | Phone page | Website | Use |
| --- | --- | --- | --- |
| label | 12 px | 12 px | badges, table heads (mono) |
| small | 14 px | 15 px | help, captions, status words, field labels on the phone |
| body | 16 px | 17 px | text and buttons; fields are 16 px so iOS does not zoom |
| number | 22 px mono | - | numbers in fields (threshold, cap) |
| lead / h3 | - | 20 px | the line under a page title, sub-heads |
| section | 22 px | 28 px, 40 px from 900 px | section titles, and the hero's one-line promise |
| h1 | 28 px | 56 px, 80 px from 900 px | the wordmark (`<h1>Margin</h1>`) |

Six steps on the site (80, 40, 20, 17, 15, 12), five on the phone; nothing in between.

**Numbers.** Every number that can change or be compared is mono with `font-variant-numeric: tabular-nums` (`.num`, `.input-num`, `.readout .val`, `.measure .n`), so digits line up and a value does not jitter when it updates. Use the real minus sign (`−`, U+2212) for negative money, a no-break space (`&nbsp;`) before `%` and units so they never wrap alone, and the lens's own formatting (`1,640`, `0.0198 ETH`, `~33.40 USDT`).

Headings are sentence case. Uppercase is for state words only (`TESTNET`, `DEMO`, badges). At most one mono label per screen, and only when it carries information (the destination line).

## Space, radius, size

- **Spacing:** 4, 8, 12, 16, 24, 32, 48, 64, 96 px (`--s-1` to `--s-9`). Inside a phone section everything is 16 px apart; sections are 32 px of padding around a hairline. Website sections have 56 px of padding on a phone and 96 px from 900 px, around one hairline.
- **Radius family:** 2 px (badges, focus), 4 px (buttons, fields, the card, the support box), 8 px (the lens frame, which stands for a screen). The phone page shot on the site is 18 px, because it stands for a phone. Nothing is a pill.
- **Targets:** every control is at least 48 px tall on the phone (`--tap`), nav and footer links at least 44 px.
- **Widths:** the site is 1200 px wide at most with 16 px gutters on a phone and 32 px from 900 px; reading columns stop at about 72 characters; the phone page is one column, at most 560 px.
- **Boxes:** group with space and hairlines. A box only for what you type into (fields), the confirm card, and screens (the lens frame, the phone shot). No shadows: nothing floats.

## Components

### Buttons

| Class | Looks | Use |
| --- | --- | --- |
| `.btn.btn-primary` | amber fill, dark text, 600 | the one action of a section: Save my key, Save, Get it on Even Hub (beta) |
| `.btn` | outline in `--edge`, text colour | everything else: Unlock, Try DEMO first, Leave DEMO, Remove my key, Forget my data |
| `.btn[data-armed="true"]` | amber outline and text | a two-tap button after the first tap ("Tap again to delete") |

48 px tall, 4 px radius, `touch-action: manipulation`. On the phone a button in a row grows to the full width. One primary per screen where possible: on a new device the order is your own key (primary), then Try DEMO first, then the access code (secondary, only for those given one).

`.linkbtn` is a text button: underlined like a link, with a 48 px hit area that does not change the line height. It is for a quiet way out inside a sentence, such as `Leave DEMO` at the end of the DEMO line.

### Status badges and status words

A **badge** names the mode the page is in, and only that: `TESTNET` (`.badge`, outline) or `DEMO` (`.badge.badge-attention`, amber). Mono, uppercase, 12 px, 2 px radius, top right of the phone page. `.badge-alarm` (amber fill) and `.badge-quiet` (dashed) exist for a future mode that needs them.

A connection's state is a **status word** (`.state`), right-aligned beside its name, 14 px: `OK` in the text colour, `Not set`, `Not checked` and `Not needed` (DEMO) in secondary grey, `Problem` in amber 600. No pills: a row of outlined pills is the dev-tool look.

### Toggles

- **Segmented choice** (`.segmented` with radio inputs inside labels, in a `fieldset.field`): two or three options, all in view, one tap. The selected segment is `--ink-2` with an amber underline. The phone page's quiet corner (P&L this session or Distance to your stop) uses it instead of a select.
- **Pause control** (`.pause`: a label around a checkbox with `appearance: none`): the checkbox itself is a 28 px square button that shows two pause bars while the loop plays and an amber play triangle when it is held, with the word `Pause` or `Play` beside it in mono. It holds the website's lens loop without a script; the focus ring sits on the square itself. In forced colours it draws in `CanvasText` and `Highlight`.

### Key-entry fields

- `.field` > `.field-label` + `.input` + `.field-help`. The label is always visible above the field; the placeholder only repeats it.
- `.input.input-secret` for keys and the access code: `type="password"`, mono with slight tracking, `autocomplete="off"`, no spellcheck or capitalisation, and no placeholder that repeats the label. After a save the fields empty and the page shows only the key ending (`.key-hint`, amber mono). A saved key is never shown again, not even here.
- `.input.input-num` inside `.input-unit` for numbers you set: amber tabular figures at 22 px with the unit (`%`, `USDT`) beside the field; a screen reader hears the unit with the label.
- Results (`.result`, `role="status"` or `role="alert"`) sit under the button in secondary text; a refusal (`.result.warn`) is amber.

### Position and risk rows

`.readout` (a `dl`): the label on the left, the value right-aligned in tabular mono, and one line under it on what the value means. Value colours: `.up` for profit, `.down` for a loss or what a stop would cost, `.stop` (amber) for the distance to your own stop. Hairlines between rows. On the website it reads the session capture row by row, and the rules section uses the same grammar (`.rules`): the rule, one true value in mono (`testnet.binance.vision`, `sell only`, `cap 10,000 USDT` in amber because you set it, `1 card, 1 order`, `last 4 shown`, `virtual money`, `fixed rule`, `foreground only`), then the plain words. Any future phone view of a position uses the same rows.

### Confirm dialogs

Margin confirms money in two ways, and neither is a modal:

- **On the lens, the confirm card.** Its anatomy is shown on the website as `.card` (a `dl`, 3 px amber top rule, `--ink-1` ground), beside the real card capture at its own 576 px: the destination line (`-> Binance spot TESTNET · cap 10,000 USDT`), the question, what happens in plain words, what is left and the stop that covers it, `> Yes   No` with Yes in amber, and the countdown. Each line in mono, with why it is there beside it in secondary text.
- **On the phone, two taps.** A destructive button (Forget my data, Remove my key) arms on the first tap: its label becomes "Tap again to ...", it turns amber (`data-armed`), and the line under it says exactly what will be deleted. The second tap acts.

### Lens frames

The real captures sit on pure black (`#000`, the lens's own ground) inside an `--edge` frame with an 8 px radius (`.lens-screen`, `.shot-screen`), so even the nearly empty quiet page reads as a screen at rest. From 900 px the hero, the session page and the card (`.shot-screen.native`) show them at their own 576 px; `image-rendering: pixelated` is used only where a capture is exactly 576 px (the card from 900 px, the rest from 1200 px), so a 2x screen doubles each lens pixel cleanly and no stroke is dropped at an odd scale. No capture is drawn under about 500 px wide on a desktop. On a phone they run edge to edge. Captions go above a pair of frames, so the frames line up. Every capture has alt text that says what is on it. Never redraw a lens screen in HTML, and never show made-up numbers as a capture.

### The website's page grammar

- **Hero:** the destination line, the wordmark (`<h1>Margin</h1>`), one line that says what Margin does for you (`.promise`, set in the section size, at most about 18 characters a line), the lead in secondary grey, `On Even Hub (beta)` as the one primary action (it links Margin's Hub page, and says beta while the listing is a private beta), a text link to the set-up, and the lens loop beside it.
- **Benefits** (`.benefit`): a heading that names what you get, one or two lines, and exactly one real capture. A wide benefit puts the capture beside its row-by-row explanation (the session page, the card); a `.duo` puts the text beside the capture, and `.flip` swaps the sides so the page alternates. Small print about a capture (a raised threshold, the order behind it) goes in `p.small` under the text, never on the image.
- **Proof:** the measured table and three facts, each number from the README (`test/home.test.ts` compares the latency rows and the refusal count with README.md).
- **Safety and privacy:** the rules as readout rows (above).
- **The way in** (`.paths`): what you need, one row each, with its one action at the right (the Hub, the testnet key site); then the five set-up steps beside the real phone page.
- **Questions** in two columns, then the developer path and the footer.

### The actions log (tape)

`.tape` on the phone page: time in tabular mono, the source in small uppercase, what was heard, and the result under it, with hairlines between entries. **Screenshots meant for the public never show this log with prices in it**: `npm run shot:phone` shoots a fresh device and fails if the log has entries.

## Motion

- The website's hero plays one spoken stop in four real frames, each on screen for as long as its moment needs: glance 4 s, listening 3 s, the card 7 s (reading it is the point), set 3 s (`DWELL` in `server/site-style.ts`, which writes the keyframes). Under the frames, the step that is on screen is lit and a 2 px amber bar fills across it over its time: the loop reads as a timer, like the card's own countdown. The lens changes pages instantly, so the frames cut, with 80 ms of black between them as the lens repaints; they never fade. In forced colours the bar draws in `Highlight`.
- It pauses on hover and with the Pause control, and under `prefers-reduced-motion: reduce` it shows the first frame with its bar full and hides the control.
- Elsewhere motion is only state: 120-160 ms colour changes on hover and press, the switch knob. Nothing moves on scroll, and all content is visible without animation.

## Do and don't

| Do | Don't |
| --- | --- |
| Show the real lens captures and the real phone page | Mock up a lens or a position with invented numbers |
| Say "Even Hub (beta)" and "private beta" | Imply a public store listing or a download count |
| Say Binance spot testnet, virtual money, wherever money appears | Imply mainnet results or returns |
| Keep claims to the README's measured tables (p50, p95, n) | Round a measurement into a marketing number |
| Use amber for what you set and the one action | Use green for "connected" or red for "error" |
| Separate with space and hairlines | Put boxes in boxes, add shadows or glows |
| Keep one label per screen, sentence-case headings | Put mono uppercase eyebrows over every section |
| Use the warm Night desk ground | Reuse Cue's light, warm Daylight desk look, its coral accent or its fonts |
| Keep body text at 16 px or more on the phone | Go under 12 px for anything someone must read |

## Phone page and website, side by side

| | Phone page | Website |
| --- | --- | --- |
| Width | 360-430 px, one column, 16 px gutters | 320 px to 1440 px and up; two columns from 900 px |
| Fonts | from the packed app (`/fonts/` in `dist`) | embedded in the server bundle, preloaded |
| CSS | inlined into `index.html` by `vite.config.ts` | inlined into each page by `sitePage()` |
| Scripts | the app itself (text via `textContent` only) | none: the policy blocks them |
| Zoom | allowed (no `user-scalable=no`) | allowed |
| Shots | `npm run shot:phone` -> `demo/verify/phone-setup-390.png`, `phone-demo-390.png` | `npm run shot:pages` -> `demo/verify/page-{home,support,privacy}-{390,1440}.png` |

After a visible change to the phone page: `npm run shot:phone`, then `npm run site:images` (it crops the phone shot for the website and re-renders the social card and touch icon), then `npm run site:assets`, then the tests.
