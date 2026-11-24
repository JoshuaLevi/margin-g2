// GET /: what Margin is, for anyone who opens the server's address, with links to the privacy
// page and the Try-it steps. Static: no device, no user data, nothing from the environment except
// the README link, which is shown only when it is an https URL. Keep it in step with README.md.
import { APP_NAME } from '../shared/brand'
import { escape, PAGE_STYLE } from './privacy'

/** MARGIN_README_URL, only as a plain https link. */
function readmeLink(url: string | null | undefined): string {
  const value = url?.trim() ?? ''
  return /^https:\/\/[^\s"'<>]+$/.test(value) ? ` · <a href="${escape(value)}">README</a>` : ''
}

export function homeHtml(options: { readonly readmeUrl?: string | null } = {}): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${APP_NAME}: a trading session on the glasses</title>
<style>
${PAGE_STYLE}</style>
</head>
<body>
<main>
<h1>${APP_NAME}</h1>
<p class="lead">A trading session on Even Realities G2 glasses. Binance spot testnet only: virtual money, never real money.</p>
<p>${APP_NAME} shows one position large on the lens: the P&amp;L since the session started, how far your stop is and what it would cost if it fired now, beside the last 20 five-minute candles. You say "close half" or "stop at 1,640", a card says where the order goes and what will happen, and one tap on Yes sends it: voice never confirms, only a tap. A partial close keeps your stop on what is left.</p>
<h2>Testnet only</h2>
<p>Every Binance request passes a testnet allowlist (testnet.binance.vision), the main Binance hosts are refused by name, and no setting can point ${APP_NAME} at real money. On spot it only sells what you hold and never buys, and every order is checked against your size cap.</p>
<p>This is the ${APP_NAME} server. The app runs on the glasses through the Even Hub; a device needs this server's access code, typed once on the phone page.</p>
<p><a href="/privacy">Privacy and safety</a> · <a href="#try">Try it</a>${readmeLink(options.readmeUrl)}</p>
<h2 id="try">Try it</h2>
<p><strong>Without any key (DEMO, made-up data).</strong> In the repository root run <code>npm install</code>, then in <code>apps/risk</code> run <code>npm run verify:sim</code>. It starts the server, the dev server and the official Even Hub simulator, and walks the whole flow on an in-memory testnet; nothing leaves the server.</p>
<p><strong>With your own Binance spot testnet key (virtual money).</strong></p>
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
