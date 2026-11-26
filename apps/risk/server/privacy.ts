// GET /privacy: what Margin stores, for how long, where data goes, and the safety rules, in plain
// words. Served by the backend without a login, so anyone can read it before they connect. A
// static page: it never contains user data. Keep it in step with server/app.ts and README.md.
import { APP_NAME } from '../shared/brand'
import { escape, sitePage } from './site-page'

const STORED: ReadonlyArray<readonly [string, string, string]> = [
  ['A random device id and a hash of its secret', 'To know your glasses and your phone page', 'Until the server store is reset'],
  ['That this device typed the access code (a fingerprint of the code, never the code)', 'The access gate', 'Until the access code changes'],
  ['Wrong access-code tries, testnet keys that did not work, and new devices per network, under a short hash of the IP address (never the address)', 'Rate limits', '15 minutes and 1 hour'],
  ['How many spoken commands were transcribed today, per device and for the whole server (a count, no text)', 'The daily voice limits', 'Until the day ends (UTC). Forget my data does not reset it, so the limit cannot be dodged'],
  ['Your Binance testnet key and secret, if you save them on the phone page: encrypted (AES-256-GCM) under your device, after one signed read on the testnet showed they work', 'Your own positions and orders', 'Until Remove my key or Forget my data (a key that no longer opens after the server’s data key changes is dropped)'],
  ['Your settings: alert threshold, size cap, the quiet corner', 'The phone page', 'Until you change them or forget your data'],
  ['Recent actions: time, voice, menu or alert, the words heard, and the result (the last 20)', 'The log on the phone page', 'Until newer actions push them out, or you forget your data'],
  ["The price and size of each position when this session first saw it", 'P&L since the session started', 'Until the next session (each time Margin opens)'],
  ['The plan behind a confirm card', 'One card, one order', 'Until your Yes or No, or the next command after it expired (30 s)'],
  ['When you sent commands and orders in the last minute', 'Rate limits', 'One minute'],
  ["DEMO's made-up exchange", 'DEMO mode only', 'Until the next DEMO session'],
]

const NOT_STORED: readonly string[] = [
  'Audio. One command (at most 5 seconds) goes to OpenRouter for a transcript and is not kept. Silence never leaves the server.',
  'Your key in readable form. After the check it is kept only encrypted, is never sent back to the phone page or the glasses (the page shows the last four characters of the API key), and is never logged. A key that fails the check is not stored. The server’s shared testnet key, used for devices with the access code, lives in the server environment only.',
  'Balances, orders and fills. They are read from Binance on each update and kept in memory for at most a minute.',
]

const PROVIDERS: ReadonlyArray<readonly [string, string]> = [
  ['Binance spot testnet (testnet.binance.vision)', 'Signed reads and orders with your own testnet key, or with the server’s shared testnet key on a device with the access code. Virtual money only. A deployment may choose the USD-M futures testnet instead.'],
  ['OpenRouter (openrouter.ai)', 'The audio of one command for a transcript; when the rules cannot read the words, the transcript and the symbols of your positions. Sent with data_collection "deny", so only providers that do not store or train on it are used.'],
  ['Supabase (when deployed)', 'The store described above.'],
  ['Vercel (when deployed)', 'Hosts the server and keeps its own request logs. Margin logs no keys, audio or transcripts.'],
]

const SAFETY: ReadonlyArray<readonly [string, string]> = [
  ['Testnet only, in code', 'Every Binance request is checked against an allowlist of testnet hosts, and the main Binance hosts are refused by name. No setting can point Margin at real money.'],
  ['Only reduces', 'On spot Margin only sells what you hold and never buys. A partial close sets your stop again on what is left, and an order that fails after a stop was lifted puts the stop back. On futures: reduce-only closes and closePosition stops.'],
  ['Size cap', 'Every order is checked against your cap when the card is made and again just before it is sent.'],
  ['A confirm card with the destination', 'Every write shows where it goes (venue, TESTNET, your cap) and what will happen in plain words. Nothing is sent without a tap on Yes: your voice never confirms, and a tap in the first 0.7 seconds after the card appears does not count. The card counts down 20 seconds on the lens and the server keeps its plan for 30; it is used once, so a double tap, or two servers, cannot send it twice.'],
  ['Your key or the access code', 'A device needs its own testnet key, or the access code of the deployment, before Margin shows a position or sends anything. A key that is not a working Binance testnet key is refused and never stored, so a real-money key never gets in.'],
  ['Not financial advice', 'On an alert a tap prepares close half: a fixed rule, not a prediction. Margin never tells you what to buy or sell.'],
  ['A session, not a pager', 'Even Hub apps run in the foreground only: Margin watches your position while it is open on the glasses, and cannot warn you when it is closed.'],
]

/** Only on a server that runs the optional read-only Hyperliquid venue (ENABLE_HYPERLIQUID). */
const HYPERLIQUID = {
  stored: ['The Hyperliquid address you follow, if you set one', 'The optional read-only Hyperliquid venue', 'Until you change it or forget your data'] as const,
  notStored: 'Hyperliquid positions. They are read from the public info API on each update.',
  provider: ['Hyperliquid (api.hyperliquid.xyz/info)', 'The public address you follow, read-only. Margin has no code for its exchange endpoint.'] as const,
}

export function privacyHtml(options: { readonly hyperliquid?: boolean } = {}): string {
  const hl = options.hyperliquid === true
  const STORED_ROWS = hl ? [...STORED, HYPERLIQUID.stored] : STORED
  const NOT_STORED_ROWS = hl ? [...NOT_STORED, HYPERLIQUID.notStored] : NOT_STORED
  const PROVIDER_ROWS = hl ? [PROVIDERS[0]!, HYPERLIQUID.provider, ...PROVIDERS.slice(1)] : PROVIDERS
  const rows = STORED_ROWS.map(([what, why, how]) => `<tr><td>${escape(what)}</td><td data-label="Why">${escape(why)}</td><td data-label="How long">${escape(how)}</td></tr>`).join('')
  const list = (items: readonly string[]) => `<ul>${items.map((i) => `<li>${escape(i)}</li>`).join('')}</ul>`
  const pairs = (items: ReadonlyArray<readonly [string, string]>) => `<dl>${items.map(([k, v]) => `<dt>${escape(k)}</dt><dd>${escape(v)}</dd>`).join('')}</dl>`
  const main = `<div class="wrap doc"><div class="doc-col">
<h1>${APP_NAME}: privacy and safety</h1>
<p class="lead">${APP_NAME} is a trading session on the Even G2 lens. It shows one position, and sends orders only to a Binance testnet, after a Yes on the glasses. This page says what it keeps, for how long, where data goes, and the rules that keep orders safe.</p>
<h2>What is stored, and for how long</h2>
<table class="stored"><thead><tr><th scope="col">What</th><th scope="col">Why</th><th scope="col">How long</th></tr></thead><tbody>${rows}</tbody></table>
<p><strong>Forget my data</strong> on the phone page deletes your own key, settings, actions, session, open cards and DEMO state at once. <strong>Remove my key</strong> deletes only the key.</p>
<h2>What is not stored</h2>
${list(NOT_STORED_ROWS)}
<h2>Where data goes</h2>
${pairs(PROVIDER_ROWS)}
<p>No analytics, no advertising, no tracking. Nothing is sold or shared beyond the services above.</p>
<h2>Safety</h2>
${pairs(SAFETY)}
<p class="back"><a href="/">Set up ${APP_NAME}</a> · <a href="/support">Support</a></p>
</div></div>`
  return sitePage({ path: '/privacy', title: `${APP_NAME}: privacy and safety`, description: `What ${APP_NAME} stores, for how long, where data goes, and the rules that keep its testnet orders safe.`, main })
}

