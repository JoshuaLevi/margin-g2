// GET /: Margin on your G2 for wearers, in five steps from the Hub beta to the first voice command,
// with a slot for the setup video, then the developer path. Static: no device, no user data,
// nothing from the environment except the README, support and video links, each shown only as a
// plain https link. Keep it in step with README.md and the phone page (src/phone.ts).
import { APP_NAME } from '../shared/brand'
import { escape, PAGE_STYLE } from './privacy'
import { httpsLink } from './support'

export interface HomeOptions {
  /** MARGIN_README_URL */
  readonly readmeUrl?: string | null
  /** MARGIN_SUPPORT_URL: the public issue tracker; /support links it. */
  readonly supportUrl?: string | null
  /** MARGIN_SETUP_VIDEO_URL: the setup video, from a fresh install to the first command. */
  readonly videoUrl?: string | null
}

const STEPS_STYLE = `ol.steps { padding-left: 1.3em; } ol.steps > li { margin: 0 0 14px; } ol.steps strong { display: block; }
.slot { border: 1px dashed var(--line); border-radius: 10px; padding: 14px 16px; color: var(--muted); }
code { overflow-wrap: anywhere; }
`

export function homeHtml(options: HomeOptions = {}): string {
  const readme = httpsLink(options.readmeUrl)
  const video = httpsLink(options.videoUrl)
  const support = httpsLink(options.supportUrl)
  const videoSlot = video
    ? `<p class="slot"><a href="${escape(video)}">Watch the setup</a>: a fresh install, a testnet key from testnet.binance.vision, the phone page, and the lens ready, in under two minutes.</p>`
    : `<p class="slot">A short video of these five steps follows at launch.</p>`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${APP_NAME}: a trading session on the glasses</title>
<style>
${PAGE_STYLE}${STEPS_STYLE}</style>
</head>
<body>
<main>
<h1>${APP_NAME}</h1>
<p class="lead">A trading session on Even Realities G2 glasses. Binance spot testnet only: virtual money, never real money.</p>
<p>${APP_NAME} shows one position large on the lens: the P&amp;L since the session started, how far your stop is and what it would cost if it fired now, beside the last 20 five-minute candles. You say "close half" or "stop at 1,640", a card says where the order goes and what will happen, and one tap on Yes sends it: voice never confirms, only a tap. A partial close keeps your stop on what is left.</p>
<p><a href="#setup">Set it up</a> · <a href="/support">Support</a> · <a href="/privacy">Privacy and safety</a> · <a href="#developers">For developers</a>${readme ? ` · <a href="${escape(readme)}">README</a>` : ''}</p>

<h2 id="setup">${APP_NAME} on your G2</h2>
${videoSlot}
<ol class="steps">
<li><strong>Install it from the Hub beta.</strong> ${APP_NAME} is in private beta on the Even Hub. With an invitation, open the Even app, go to Me &gt; Beta tester and install ${APP_NAME}.${support ? ` No invitation yet? <a href="/support">Ask on the support page</a>.` : ''}</li>
<li><strong>Open it on the glasses.</strong> Choose ${APP_NAME} in the glasses menu. The first time, the lens says: add your Binance testnet key or the access code on the phone page.</li>
<li><strong>Open the phone page.</strong> In the Even app, open ${APP_NAME}. Its page on the phone is where you connect, set your alert and size cap, and see what ${APP_NAME} did. No key yet? <em>Try DEMO first</em> shows the whole session on made-up data, with nothing sent anywhere.</li>
<li><strong>Add your own testnet key, or the access code.</strong> Open testnet.binance.vision and choose Log In with GitHub, then Generate HMAC_SHA256 Key, and copy the API Key and the Secret Key (the secret is shown once). On the phone page, under <em>Your Binance testnet key</em>, paste both and tap <em>Save my key</em>. ${APP_NAME} checks the key with one signed read on the testnet before it keeps it, stores it encrypted for your device only, and from then on shows only its last four characters: the page says it trades your own testnet account with the key ending in abcd. The key never goes back to the phone page or the glasses. <em>Remove my key</em> or <em>Forget my data</em> deletes it. Were you given an access code instead? Type it under <em>Access code</em> and tap <em>Unlock</em>; ${APP_NAME} then uses the server's shared demo account.</li>
<li><strong>Say your first command.</strong> On the lens, tap (a temple or the R1 ring) and say "stop at" a price a little under the one shown, for example "stop at 1,640" when ETH is at 1,700. Read the card, then tap Yes. Next, try "close half".</li>
</ol>

<h2>Testnet only</h2>
<p>Every Binance request passes a testnet allowlist (testnet.binance.vision), the main Binance hosts are refused by name, and no setting can point ${APP_NAME} at real money. On spot it only sells what you hold and never buys, and every order is checked against your size cap. Even Hub apps run in the foreground only: ${APP_NAME} watches your position while it is open on the glasses.</p>

<h2 id="developers">For developers</h2>
<p>This is the ${APP_NAME} server: the app runs on the glasses through the Even Hub and talks only to it.</p>
<p><strong>Without any key (DEMO, made-up data).</strong> In the repository root run <code>npm install</code>, then in <code>apps/risk</code> run <code>npm run verify:sim</code>. It starts the server, the dev server and the official Even Hub simulator, and walks the whole flow on an in-memory testnet; nothing leaves the server.</p>
<p><strong>With your own server and a Binance spot testnet key (virtual money).</strong></p>
<ol>
<li>Open testnet.binance.vision, log in with GitHub and generate an HMAC_SHA256 key.</li>
<li>In <code>apps/risk</code>, copy <code>.env.example</code> to <code>.env</code> and fill in <code>BINANCE_TESTNET_API_KEY</code> and <code>BINANCE_TESTNET_API_SECRET</code>.</li>
<li><code>npm run smoke:binance</code> checks the key with one read-only call.</li>
<li>Set <code>BINANCE_SYMBOLS=ETHUSDT</code> and keep the default size cap of 10,000 USDT.</li>
<li>Run <code>npm run server</code>, <code>npm run dev</code> and <code>npm run simulate</code> in three terminals. On the lens, tap and say "stop at" a price a little under the ETH price, confirm with a tap, then say "close half".</li>
</ol>
<p>Voice needs <code>OPENROUTER_API_KEY</code> on the server; without it the menu still has Close half and Close all. Every step is in <code>apps/risk/SETUP.md</code>.</p>
</main>
</body>
</html>
`
}
