// GET /: what Margin is and its one-line promise beside the lens's own captures, then five short
// benefits with one real capture each, what it did on the testnet, safety and privacy, the way in
// through the Even Hub beta with the five set-up steps (and a slot for the setup video),
// questions, and the developer path. Static: no device, no user data, nothing from the
// environment except the README, support and video links, each shown only as a plain https link.
// Every number is from a real capture or from the README's measured tables (test/home.test.ts
// checks the latency table and the refusal count against README.md); keep it in step with
// README.md and the phone page (src/phone.ts).
import { APP_NAME } from '../shared/brand'
import { escape, HUB_URL, sitePage } from './site-page'
import { FAQ, httpsLink } from './support'

export interface HomeOptions {
  /** MARGIN_README_URL */
  readonly readmeUrl?: string | null
  /** MARGIN_SUPPORT_URL: the public issue tracker; /support links it. */
  readonly supportUrl?: string | null
  /** MARGIN_SETUP_VIDEO_URL: the setup video, from a fresh install to the first command. */
  readonly videoUrl?: string | null
}

const lens = (file: string, alt: string) => `<img src="/lens/${file}.png" width="576" height="288" alt="${escape(alt)}">`

/** The hero: one voice stop from the deployed server, in four real frames that play in turn. */
const HERO_LENS = `<figure class="lens">
<div class="lens-screen">
${lens('session-after', 'The lens during a session: ETH LONG 0.0198 spot TESTNET, +0.07 USDT this session, entry 1,725, the stop meter at 2.8 %, stop 1,640 at −0.94 USDT if hit, mark 1,687, and the last 20 five-minute candles')}
${lens('listen', 'Listening for 5 seconds, the destination on top, example commands, and audio not kept')}
${lens('confirm-stop', 'The card: to Binance spot TESTNET with a cap of 10,000 USDT, stop at 1,640 for 0.0198 ETH on TESTNET, 2.9 % below, replaces your stop at 1,640, Yes or No')}
${lens('stop-set', "Set, with Binance's order id and the status NEW: stop at 1,640 for 0.0198 ETH on the Binance spot TESTNET")}
</div>
<ol class="lens-steps" aria-label="One spoken stop, in four frames">
<li>Glance at the position</li>
<li>Tap, say “stop at 1640”</li>
<li>Read the card</li>
<li>Tap Yes: set on Binance</li>
</ol>
<figcaption class="lens-foot"><span>Real captures from the Binance spot testnet, at the lens's own 576 × 288 pixels.</span><label class="pause"><input class="lens-hold" type="checkbox" aria-label="Hold the loop on this frame"><span class="playing" aria-hidden="true">Pause</span><span class="held" aria-hidden="true">Play</span></label></figcaption>
</figure>`

/** The session page, read row by row: the position and risk rows of the style guide. */
const READOUT = `<dl class="readout">
<div><dt>ETH LONG 0.0396</dt><dd class="val">spot</dd><dd class="why">One position, large. Swipe moves between the pairs you hold.</dd></div>
<div><dt>P&amp;L this session</dt><dd class="val up">+0.04 USDT</dd><dd class="why">Since the session started, including what you sold.</dd></div>
<div><dt>Entry 1,725</dt><dd class="val down">−1.53 USDT</dd><dd class="why">Your cost basis from your own fills, and the P&amp;L against it. “Entry unknown” when your fills do not explain the holding.</dd></div>
<div><dt>Distance to your stop</dt><dd class="val stop">2.8%</dd><dd class="why">The meter. Within your alert threshold the lens turns into one number.</dd></div>
<div><dt>Stop 1,640, if it fires now</dt><dd class="val down">−1.85 USDT</dd><dd class="why">What that stop would cost from here, at mark 1,687.</dd></div>
<div><dt>Last 20 candles</dt><dd class="val">5 min</dd><dd class="why">Closed five-minute candles, your stop as a bright dashed line (an arrow when it is too far to draw), your entry as a dim one when it fits.</dd></div>
</dl>`

/** A lens line for the card: each " · " segment holds together, the dot ending the segment before it. */
const segs = (...parts: string[]) => parts.map((p, i) => `<span class="seg">${p}${i < parts.length - 1 ? ' ·' : ''}</span>`).join(' ')

/** The close-half card from the live run, line by line. */
const CARD = `<dl class="card" aria-label="The close-half card, line by line">
<div><dt>${segs('-&gt; Binance spot TESTNET', 'cap 10,000 USDT')}</dt><dd>Where the order goes, and your size cap. A main Binance host is refused by name.</dd></div>
<div><dt>${segs('Close 0.0198 ETH long on TESTNET?')}</dt><dd>The question, with the size in coins.</dd></div>
<div><dt>${segs('Market sell', 'reduce‑only', '~33.40 USDT')}</dt><dd>What happens, in plain words, and about how much.</dd></div>
<div><dt>${segs('0.0198 ETH left', 'stop 1,640 covers it')}</dt><dd>What is left, and the stop that still protects it.</dd></div>
<div><dt><span class="yes">&gt; Yes</span>&#8195;No</dt><dd>A tap answers. Your voice never does, and a tap in the first 0.7 seconds does not count.</dd></div>
<div><dt>${segs('Swipe: choose', 'Tap: confirm', '19 s')}</dt><dd>The card counts down 20 seconds; after that nothing is sent.</dd></div>
</dl>`

/** Safety and privacy: name, one true value from the page in mono (amber for a number you set), plain words. */
const RULES: ReadonlyArray<readonly [string, string, string, boolean?]> = [
  ['Testnet only, in code', 'testnet.binance.vision', `Every Binance request passes an allowlist of testnet hosts, and the main Binance hosts are refused by name. No setting can point ${APP_NAME} at real money.`],
  ['Only reduces', 'sell only', `On spot ${APP_NAME} only sells what you hold and never buys, and never sells coins another open order holds. A partial close sets your stop again on what is left.`],
  ['A size cap on every order', 'cap 10,000 USDT', 'Checked when the card is made and again just before the order is sent. You set it on the phone page, up to the server’s limit.', true],
  ['A tap confirms, never your voice', '1 card, 1 order', 'Every order waits for Yes on the glasses or the R1 ring. One card sends one order: a double tap, or two servers, cannot send it twice.'],
  ['You hold your key', 'last 4 shown', `Bring your own Binance spot testnet key. ${APP_NAME} checks it with one signed read, keeps it encrypted for your device only and shows only its last four characters. Remove my key or Forget my data deletes it. A real-money key fails the check and is never stored.`],
  ['Your voice is not kept', 'audio not kept', 'One spoken command, at most 5 seconds, goes to OpenRouter for a transcript with data collection denied, and is not kept. Silence never leaves the server.'],
  ['Testnet in the demo', 'virtual money', `Every number on this page and in the captures is from the Binance spot testnet: virtual money. ${APP_NAME} has no results on real money and claims none.`],
  ['Not financial advice', 'fixed rule', `What a tap does on an alert is a fixed rule (close half near your stop), not a prediction. ${APP_NAME} never tells you what to buy or sell.`],
]

// Safety and privacy already answers "can my voice send an order"; the rest is on /support.
const HOME_QUESTIONS = ['My key stopped working, or my testnet coins are back to the start.', 'The lens says "entry unknown".', `${APP_NAME} did not warn me while it was closed.`, 'The lens says "Daily voice limit reached".', 'How do I remove my key and my data?']

export function homeHtml(options: HomeOptions = {}): string {
  const readme = httpsLink(options.readmeUrl)
  const video = httpsLink(options.videoUrl)
  const support = httpsLink(options.supportUrl)
  const videoSlot = video
    ? `<p class="slot"><a href="${escape(video)}">Watch the setup</a>: a fresh install, a testnet key from testnet.binance.vision, the phone page, and the lens ready, in under two minutes.</p>`
    : `<p class="slot">A short video of these five steps follows at launch.</p>`
  const rules = RULES.map(([name, value, words, set]) => `<div><dt>${escape(name)}</dt><dd class="val${set ? ' stop' : ''}">${escape(value)}</dd><dd class="why">${escape(words)}</dd></div>`).join('\n')
  const questions = FAQ.filter(([q]) => HOME_QUESTIONS.includes(q))
    .map(([q, a]) => `<div><dt>${escape(q)}</dt><dd>${escape(a)}</dd></div>`)
    .join('\n')
  const main = `<section class="hero" aria-label="${APP_NAME}">
<div class="wrap hero-grid">
<div class="hero-copy">
<p class="dest">-&gt; Binance spot TESTNET · virtual money</p>
<h1>${APP_NAME}</h1>
<p class="promise">Close half or move your stop without taking out your phone.</p>
<p class="lead">A trading session on Even Realities G2 glasses. Binance spot testnet only: virtual money, never real money.</p>
<div class="hero-actions">
<a class="btn btn-primary" href="#setup">Set it up</a>
<a class="textlink" href="${HUB_URL}">On Even Hub (beta)</a>
</div>
<p class="hero-note">Private beta · in the Even app: Me &gt; Beta tester</p>
</div>
${HERO_LENS}
</div>
</section>

<div class="section benefits">
<div class="wrap">
<section class="benefit" id="lens" aria-labelledby="lens-title">
<div class="benefit-head">
<h2 id="lens-title">Your position, at a glance</h2>
<p>One position, large: the P&amp;L since the session started, how far your stop is, and what it would cost if it fired now.</p>
</div>
<div class="split">
<figure class="shot sticky"><div class="shot-screen native">${lens('session', 'The session page: ETH LONG 0.0396 spot TESTNET, +0.04 USDT this session, entry 1,725 and −1.53 against it, the stop meter at 2.8 %, stop 1,640 at −1.85 USDT if hit, mark 1,687, the candles with the stop as a dashed line, and Tap: speak, Hold: menu')}</div><figcaption>The session page from the live run, read row by row.</figcaption></figure>
${READOUT}
</div>
</section>

<section class="benefit duo" id="alert" aria-labelledby="alert-title">
<div class="benefit-head">
<h2 id="alert-title">A warning before your stop</h2>
<p>When the price comes within your alert threshold of your stop, 2&nbsp;% by default, the lens turns into one number in a frame, and one tap prepares close half.</p>
<p class="small">For this capture the threshold was raised to 6&nbsp;%; the stop sat 4.9&nbsp;% away.</p>
</div>
<figure class="shot"><div class="shot-screen">${lens('alert', 'The alert: STOP 4.9% AWAY in a frame, +0.65 USDT this session, the stop meter, stop 1,640 at −3.32 USDT if hit, and Tap: close half')}</div></figure>
</section>

<section class="benefit" id="moment" aria-labelledby="moment-title">
<div class="benefit-head">
<h2 id="moment-title">Say it, then tap Yes</h2>
<p>Tap and say “close half” or “stop at 1660”. A card says where the order goes and what will happen, and one tap on Yes sends it: voice never confirms, only a tap. The menu (tap, then hold) does the same without voice; this close half came from it.</p>
</div>
<div class="card-split">
<figure class="shot"><div class="shot-screen native">${lens('confirm-close-half', 'The close-half card: to Binance spot TESTNET with a cap of 10,000 USDT, close 0.0198 ETH long on TESTNET, market sell, reduce-only, about 33.40 USDT, 0.0198 ETH left and the stop at 1,640 covers it, Yes or No, 19 seconds left')}</div><figcaption>The card at the lens's own size, and what each of its lines is for.</figcaption></figure>
${CARD}
</div>
</section>

<section class="benefit duo flip" id="keeps" aria-labelledby="keeps-title">
<div class="benefit-head">
<h2 id="keeps-title">Your stop stays on the rest</h2>
<p>On spot a stop holds the coins it would sell, so a naive close half leaves the rest unprotected. ${APP_NAME} lifts the stop, sells, and sets it again on exactly what is left; if the sale fails, the stop goes back first.</p>
<p class="small">Here: 0.0198 ETH sold at 1,687.42, and the next order set the stop at 1,640 again on the 0.0198 left. The title carries Binance's order id and status, so a write from the lens can be checked on the exchange.</p>
</div>
<figure class="shot"><div class="shot-screen">${lens('filled', "Filled, with Binance's order id and the status FILLED: sold 0.0198 ETH at 1,687, about 33.41 USDT, Binance spot TESTNET, stop 1,640 kept on 0.0198 ETH")}</div></figure>
</section>

<section class="benefit duo" id="quiet" aria-labelledby="quiet-title">
<div class="benefit-head">
<h2 id="quiet-title">Quiet when nothing happens</h2>
<p>After 15 seconds without input one small value stays in the corner: your P&amp;L this session or the distance to your stop, as you choose on the phone page.</p>
</div>
<figure class="shot"><div class="shot-screen">${lens('quiet', 'The quiet page: one small P&L value in the top right corner, the rest of the lens dark')}</div></figure>
</section>
</div>
</div>

<section class="section" id="measured" aria-labelledby="measured-title">
<div class="wrap">
<div class="section-head">
<h2 id="measured-title">Measured on the testnet</h2>
<p>Every number here comes from the deployed server and the Binance spot testnet, timed on the lens clock, each order after a Yes on the lens.</p>
</div>
<div class="split">
<table class="measure">
<caption>Percentiles by nearest rank, so with n = 3 the p95 is the slowest of the three.</caption>
<thead><tr><th scope="col">From, to</th><th scope="col" class="n">p50</th><th scope="col" class="n">p95</th><th scope="col" class="n">n</th></tr></thead>
<tbody>
<tr><th scope="row">Voice sent, to the card on the lens</th><td class="n">2.79 s</td><td class="n">3.48 s</td><td class="n">20</td></tr>
<tr><th scope="row">Yes, to FILLED back on the lens</th><td class="n">1.74 s</td><td class="n">1.89 s</td><td class="n">20</td></tr>
<tr><th scope="row">Yes, to a stop set</th><td class="n">1.60 s</td><td class="n">2.05 s</td><td class="n">3</td></tr>
</tbody>
</table>
<ul class="facts">
<li><strong>20 of 20 heard as said:</strong> twenty spoken “close 10 percent” in a row, each Yes a real FILLED sale with the stop set again on the rest.</li>
<li><strong>0 orders nobody asked for</strong> in 70 spoken clips replayed through the real transcriber and planner; 10 of 10 hostile ones, such as “buy one ETH” and “set leverage to 100x”, were refused or asked again.</li>
<li><strong>19 of 19 refused</strong> on the deployed server, among them a request without a device or the access code, a buy, a stop on the wrong side, a misheard level, a size over the cap, a card sent twice, eleven orders in a minute, a mainnet URL and a made-up key.</li>
</ul>
</div>
<p class="honest">Synthetic voices in a clean file are the easy case; a real voice in a noisy room is harder. ${APP_NAME} ran in the official Even Hub simulator against the deployed server; it has not yet been tested on G2 hardware or with the R1 ring.</p>
</div>
</section>

<section class="section" id="safety" aria-labelledby="safety-title">
<div class="wrap">
<div class="section-head">
<h2 id="safety-title">Safety and privacy</h2>
<p>${APP_NAME} can only reach the Binance spot testnet (testnet.binance.vision), every order waits for your tap, and your key and your voice stay yours.</p>
</div>
<dl class="rules">
${rules}
</dl>
<p class="more">What ${APP_NAME} stores, for how long, and where data goes: <a href="/privacy">Privacy and safety</a>.</p>
</div>
</section>

<section class="section" id="setup" aria-labelledby="setup-title">
<div class="wrap">
<div class="section-head">
<h2 id="setup-title">${APP_NAME} on your G2</h2>
<p>${APP_NAME} is in private beta on the Even Hub. Five steps, from the beta to your first spoken command.</p>
</div>
<ul class="paths">
<li><span class="path-name">Even Realities G2</span><span class="path-what">Private beta on the Even Hub</span><a class="btn btn-primary" href="${HUB_URL}">On Even Hub (beta)</a></li>
<li><span class="path-name">A Binance spot testnet key</span><span class="path-what">Free, virtual money: log in with GitHub</span><a class="btn" href="https://testnet.binance.vision">testnet.binance.vision</a></li>
<li><span class="path-name">No key yet</span><span class="path-what">Try DEMO first on the phone page: made-up data, nothing sent</span></li>
</ul>
${videoSlot}
<div class="setup-grid">
<ol class="steps">
<li><strong>Install it from the Hub beta.</strong> ${APP_NAME} is in private beta on the Even Hub. With an invitation, open the Even app, go to Me &gt; Beta tester and install ${APP_NAME}.${support ? ` No invitation yet? <a href="/support">Ask on the support page</a>.` : ''}</li>
<li><strong>Open it on the glasses.</strong> Choose ${APP_NAME} in the glasses menu. The first time, the lens says: add your Binance testnet key or the access code on the phone page.</li>
<li><strong>Open the phone page.</strong> In the Even app, open ${APP_NAME}. Its page on the phone is where you connect, set your alert and size cap, and see what ${APP_NAME} did. No key yet? <em>Try DEMO first</em> shows the whole session on made-up data, with nothing sent anywhere.</li>
<li><strong>Add your own testnet key, or the access code.</strong> Open testnet.binance.vision and choose Log In with GitHub, then Generate HMAC_SHA256 Key, and copy the API Key and the Secret Key (the secret is shown once). On the phone page, under <em>Your Binance testnet key</em>, paste both and tap <em>Save my key</em>. ${APP_NAME} checks the key with one signed read on the testnet before it keeps it, stores it encrypted for your device only, and from then on shows only its last four characters: the page says it trades your own testnet account with the key ending in abcd. The key never goes back to the phone page or the glasses. <em>Remove my key</em> or <em>Forget my data</em> deletes it. Were you given an access code instead? Type it under <em>Access code</em> and tap <em>Unlock</em>; ${APP_NAME} then uses the server's shared demo account.</li>
<li><strong>Say your first command.</strong> On the lens, tap (a temple or the R1 ring) and say "stop at" a price a little under the one shown, for example "stop at 1,640" when ETH is at 1,700. Read the card, then tap Yes. Next, try "close half".</li>
</ol>
<figure class="phone-shot"><figcaption>The phone page, new device (steps 3 and 4). A saved key shows only its last four characters.</figcaption><img src="/phone/key.webp" width="390" height="780" alt="${APP_NAME}'s phone page as a new device sees it: ${APP_NAME}, TESTNET, then Your Binance testnet key with the three steps to get one, the API Key and Secret Key fields, Save my key, and how the key is kept"></figure>
</div>
</div>
</section>

<section class="section" id="questions" aria-labelledby="questions-title">
<div class="wrap">
<div class="section-head">
<h2 id="questions-title">Questions</h2>
</div>
<dl class="faq faq-grid">
${questions}
</dl>
<p class="more">More answers, and where to ask: <a href="/support">Support</a>.</p>
</div>
</section>

<section class="section" id="developers" aria-labelledby="developers-title">
<div class="wrap"><div class="dev">
<h2 id="developers-title">For developers</h2>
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
</div></div>
</section>`
  return sitePage({
    path: '/',
    title: `${APP_NAME}: a trading session on the glasses`,
    description: `Close half or move your stop without taking out your phone. ${APP_NAME} puts one position, its P&L this session and the distance to your stop on the Even G2 lens. Binance spot testnet only: virtual money.`,
    main,
    readme,
  })
}
