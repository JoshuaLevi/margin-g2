// GET /support: where a wearer asks for help, and answers to what comes up most. The link comes
// from MARGIN_SUPPORT_URL (the public issue tracker), shown only as a plain https link; without
// it the page says the link follows at launch. Static, like /privacy: no device, no user data.
// Keep the answers in step with SETUP.md and the lens texts in src/lens/screens.ts.
import { APP_NAME } from '../shared/brand'
import { escape, sitePage } from './site-page'

/** An https URL without quotes or spaces, else null: nothing from the environment goes into the page raw. */
export function httpsLink(url: string | null | undefined): string | null {
  const value = url?.trim() ?? ''
  return /^https:\/\/[^\s"'<>]+$/.test(value) ? value : null
}

/** The questions, also shown in part on the home page. */
export const FAQ: ReadonlyArray<readonly [string, string]> = [
  [
    'My key stopped working, or my testnet coins are back to the start.',
    `Binance resets the spot testnet about once a month, without notice. A reset removes every testnet key and puts the balances back to the start. Make a new key on testnet.binance.vision (log in with GitHub, Generate HMAC_SHA256 Key) and paste it on the phone page again. ${APP_NAME} starts the P&L count again from what you hold.`,
  ],
  [
    'The lens says "entry unknown".',
    `Coins the testnet gave you were never bought, so they have no buy price. ${APP_NAME} then shows the price and the P&L since the session started. Once your own fills explain what you hold, the lens shows your average entry.`,
  ],
  [
    `${APP_NAME} did not warn me while it was closed.`,
    `Even Hub apps run in the foreground only. ${APP_NAME} watches your position while it is open on the glasses; when you close it, or open another app, it stops. It is a trading session, not a pager. A stop you set stays on the exchange either way.`,
  ],
  [
    'The phone page refused my key.',
    `${APP_NAME} checks a key with one signed read on the Binance spot testnet before it keeps it, and keeps nothing that fails. "Binance testnet refused this key" means the key or the secret is wrong or incomplete: copy both again from testnet.binance.vision (the secret is shown only once, so you may need a new key). A key from binance.com, real money, is refused the same way. "This key cannot trade" means it was made without trading rights: make a new HMAC_SHA256 key. After several keys that did not work, wait 15 minutes.`,
  ],
  [
    'The lens says to add a key or the access code.',
    `This server lets a device in with its own testnet key or with the server's access code. Add your key on the phone page under Your Binance testnet key; type an access code only if you were given one. To look around first, Try DEMO first on the phone page shows the whole session on made-up data.`,
  ],
  [
    'The lens says "Daily voice limit reached".',
    'Spoken commands have a daily limit per device and per server, because each one is transcribed by a paid service. The menu still has Close half and Close all, and the limit starts again the next day (UTC).',
  ],
  [
    'A card said my order is over my cap.',
    'Every order is checked against your size cap when the card is made and again just before it is sent. Lower the size ("close 25 percent") or raise the cap on the phone page.',
  ],
  [
    'Can a voice command send an order by itself?',
    'No. Every order waits for a tap on Yes on the glasses or the R1 ring, and a tap in the first 0.7 seconds after the card appears does not count. Your voice never confirms.',
  ],
  [
    'How do I remove my key and my data?',
    `Remove my key on the phone page deletes your key. Forget my data deletes your key, settings, actions log, session and open cards on the ${APP_NAME} server at once.`,
  ],
]

export function supportHtml(options: { readonly supportUrl?: string | null } = {}): string {
  const link = httpsLink(options.supportUrl)
  const contact = link
    ? `<p>Ask on ${APP_NAME}'s public issue tracker. Say what the lens showed and what you did just before. Never post a key, a secret or an access code.</p>
<p class="contact-action"><a class="btn btn-primary" href="${escape(link)}">Open a support request</a></p>`
    : `<p>The support link follows at launch. Until then, the answers below cover what comes up most.</p>`
  const faq = FAQ.map(([q, a]) => `<dt>${escape(q)}</dt><dd>${escape(a)}</dd>`).join('\n')
  const main = `<div class="wrap doc"><div class="doc-col">
<h1>${APP_NAME}: support</h1>
<p class="lead">Help with ${APP_NAME} on Even Realities G2 glasses. Binance spot testnet only: virtual money, never real money.</p>
<h2>Ask for help</h2>
<div class="contact">${contact}</div>
<h2>Questions that come up</h2>
<dl class="faq">
${faq}
</dl>
<p class="back"><a href="/">Set up ${APP_NAME}</a> · <a href="/privacy">Privacy and safety</a></p>
</div></div>`
  return sitePage({ path: '/support', title: `${APP_NAME}: support`, description: `Help with ${APP_NAME}, a trading session on the Even G2 lens: testnet resets, entry unknown, keys, the daily voice limit and your data.`, main })
}

