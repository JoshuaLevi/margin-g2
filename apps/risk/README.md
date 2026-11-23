# Margin

A trading session on the Even G2 lens. You see one position: its P&L since the session started, how far your stop is, and what the stop would cost if it fired now. You say "close half", a card tells you in plain words what will happen and where it goes, and one tap sends it. Orders go only to the Binance spot testnet, and a partial close keeps your stop on what is left.

Built for the Heads Up hackathon (Even Realities x TVM Ventures x Daos Hub), Track **3 Exchanges & Stocks** (Binance). Even's own brief for this moment: "Follow PnL, positions and price alerts during a trading session; confirm quick actions."

Code folder: `apps/risk`. Privacy and safety in full: [`/privacy`](server/privacy.ts), served by the Margin server.

## Verified on the Binance spot testnet

How it ran: the real Margin server, the glasses app in the Even Hub simulator, both commands by voice (played into the Mac microphone the simulator listens to), each order after a Yes on the lens, Binance spot testnet only, size cap 10,000 USDT. "stop at 1660" set a stop on all 0.5955 ETH; "close half" then lifted that stop, sold half and set the stop again on the rest:

| Order | Side | Type | Quantity (ETH) | Average price (USDT) | Status |
| --- | --- | --- | --- | --- | --- |
| #11893246 | SELL | STOP_LOSS, stop 1,660 | 0.5955 | - | CANCELED (lifted by close half) |
| #11893332 | SELL | MARKET | 0.2977 | 1,740.90 | FILLED |
| #11893333 | SELL | STOP_LOSS, stop 1,660 | 0.2978 | - | NEW (open: covers the remaining 0.2978 ETH) |

| Session | Listening | Stop card | Set |
| --- | --- | --- | --- |
| ![Session: ETH LONG 0.5955 spot TESTNET, P&L this session, entry unknown, the stop meter, a stop from an earlier test on 0.0955 of 0.5955](docs/screens/live-01-session.png) | ![Listening after a tap, with the destination on top](docs/screens/live-02-listen.png) | ![Card: Stop at 1,660 for 0.5955 ETH on TESTNET, replaces your stop at 1,670](docs/screens/live-03-confirm-stop.png) | ![Set: stop at 1,660 on 0.5955 ETH, Binance spot TESTNET](docs/screens/live-04-stop-set.png) |

| Session with the stop | Close-half card | Filled | Session after |
| --- | --- | --- | --- |
| ![Session: stop 1,660, -49 USDT if hit](docs/screens/live-05-session-with-stop.png) | ![Card: Close 0.2977 ETH long on TESTNET, 0.2978 ETH left, stop 1,660 covers it](docs/screens/live-06-confirm-close-half.png) | ![Filled: sold 0.2977 ETH at 1,741, stop 1,660 kept on 0.2978 ETH](docs/screens/live-07-filled.png) | ![Session after: ETH LONG 0.2978, stop 1,660, -24 USDT if hit](docs/screens/live-08-session-after.png) |

| Quiet | Alert |
| --- | --- |
| ![Quiet page: one small P&L value in the corner](docs/screens/live-09-quiet.png) | ![Alert: STOP 4.7% AWAY, the session P&L under it, tap to close half](docs/screens/live-10-alert.png) |

Real captures, not DEMO: the glasses app in the Even Hub simulator against the Margin server, on a Binance spot testnet account. The first session still shows a stop from an earlier test (1,670 on 0.0955 ETH), which "stop at 1660" replaces. For the alert shot the alert threshold was raised to 5 % (the stop sat 4.7 % away; the default is 2 %).

## The moment

You are in a trading session with one position open. Your phone is in your pocket and your hands are busy.

The quoted lens texts below are from the live run above.

1. **Glance.** The lens shows the position large: P&L since this session started, your entry from your own fills (or "entry unknown" when your fills do not explain the holding), a meter of the distance to your stop, and what that stop would cost from here (`Stop 1,660 · -49 USDT if hit`). After 15 seconds without input only one small corner value stays.
2. **Alert.** When the price comes within your alert threshold of your stop (2 % by default, set on the phone page), the lens turns into one number, `STOP 4.7% AWAY` (with the threshold at 5 %), and one action under a tap: close half.
3. **Say it.** Tap and say "close half", "close all", "close 25 percent", "stop at 1660" or "take profit at 1850". The server transcribes it and a rule parser reads it; anything unclear asks again.
4. **Confirm.** A card says where the order goes and what happens, Trust Wallet style: `-> Binance spot TESTNET · cap 10,000 USDT`, `Close 0.2977 ETH long on TESTNET?`, `0.2978 ETH left · stop 1,660 covers it`, `> Yes   No`.
5. **Done.** Yes sends a reduce-only order and the lens shows `Filled`, `Sold 0.2977 ETH at 1,741`, and `Stop 1,660 kept on 0.2978 ETH`.

Swipe moves between the pairs you hold. The menu (tap, then hold) has Close half and Close all without voice.

## What sets it apart

- **It writes, safely.** Real orders on the Binance spot testnet, not paper trades, each one behind a plain-language confirm card on the lens.
- **Voice plus one tap.** You speak the action and confirm it with a tap; the card shows the destination and the size cap first. Voice never confirms, only a tap.
- **Your stop survives a partial close.** On spot a stop holds the coins it would sell, so a naive "close half" cancels it and leaves the rest unprotected. Margin lifts the stop, sells, and sets it again on exactly what is left; if the sale fails, the stop goes back first.
- **One card, one order.** The plan behind a card is claimed atomically in the store, so a double tap, or two server instances, cannot send it twice. A lost answer from Binance is looked up by the order's client id instead of guessed.
- **A session that means something on spot.** No liquidation on spot, so Margin shows what does exist: P&L since the session started (including what you sold), your cost basis from your own fills, and the money between the price and your stop.

## Try it in 2 minutes

**Without any key (DEMO, made-up data).** In the repo root `npm install`, then in `apps/risk`:

```bash
npm run verify:sim     # starts the server, the dev server and the official Even Hub simulator, walks the whole flow
```

It ends with `verify-sim passed` and leaves a screenshot of every key page in `demo/verify/`. To click through yourself: `npm run server`, `npm run dev` and `npm run simulate:demo` in three terminals. DEMO runs the real spot code against an in-memory testnet; nothing leaves the server.

**With your own Binance spot testnet key (virtual money).**

1. Open https://testnet.binance.vision, choose **Log In with GitHub**, then **Generate HMAC_SHA256 Key**. Copy the API key and the secret (shown once).
2. In `apps/risk`: `cp .env.example .env`, then fill in `BINANCE_TESTNET_API_KEY` and `BINANCE_TESTNET_API_SECRET`. Leave `BINANCE_MARKET` empty (spot is the default).
3. `npm run smoke:binance` should print `ok   signed call to https://testnet.binance.vision (spot testnet)` and your BTC and ETH balances.
4. Add `BINANCE_SYMBOLS=ETHUSDT` to `.env` and keep the default size cap of 10,000 USDT. The testnet's starting coins include 1 BTC, worth more than the cap, so on BTC Margin refuses close half: that is the cap working. The ETH you hold fits under it.
5. `npm run server`, `npm run dev` and `npm run simulate` in three terminals. On the lens: tap and say "stop at" a price a little under the ETH price (the listen page suggests one), confirm with a tap, then say "close half".

Voice needs `OPENROUTER_API_KEY` (the simulator feeds your Mac's microphone to the app). Without it the menu still has Close half and Close all. Every step, with the official pages: [SETUP.md](SETUP.md).

## How it works

```mermaid
flowchart LR
  subgraph Glasses["Even G2 and the Even app"]
    Lens["Lens app (src/)<br/>session state machine, pages"]
    Phone["Phone page (src/phone.ts)<br/>access code, settings, actions log"]
  end
  subgraph Server["Margin server (server/, Hono on Node or Vercel)"]
    Routes["/api/me/* routes"]
    Planner["Planner<br/>plain words, size cap, keep the stop"]
    Venues["Venues<br/>spot (default), futures (optional), DEMO"]
    Guard{"Testnet guard<br/>allowlist in code"}
    Store[("Store<br/>Supabase or a local file")]
  end
  Lens -- "positions every 4 s, voice WAV, Yes" --> Routes
  Phone --> Routes
  Routes --> Planner --> Store
  Routes --> Venues --> Guard --> Binance["Binance spot testnet<br/>signed REST"]
  Routes --> OR["OpenRouter<br/>transcript, data_collection deny"]
```

A spoken close half, end to end (the live run's orders):

```mermaid
sequenceDiagram
  participant W as Wearer
  participant L as Lens
  participant S as Margin server
  participant B as Binance spot testnet
  W->>L: tap, "close half"
  L->>S: POST /api/me/voice (WAV)
  S->>S: transcribe (OpenRouter), rule parser, planner
  S-->>L: confirm card: destination, cap, "0.2978 ETH left · stop 1,660 covers it"
  W->>L: tap Yes
  L->>S: POST /api/me/orders (plan id)
  S->>S: claim the plan atomically, check position, orders and cap again
  S->>B: cancel the stop that holds the coins (order 11893246)
  S->>B: MARKET SELL 0.2977 (order 11893332, client order id from the plan)
  S->>B: STOP_LOSS 1,660 on the 0.2978 left (order 11893333)
  S-->>L: Filled, stop kept
```

- `shared/`: types, risk math, number formatting and the rule-based command parser, shared by the server and the lens.
- `server/binance/`: HMAC SHA256 signing, the testnet guard, the spot venue (the main path) and the USD-M futures venue (optional). `server/demo-exchange.ts`: the in-memory spot testnet behind DEMO.
- `server/planner.ts`: intent plus position gives a plan in plain words, or a reason not to. `server/plan-claim.ts`: one card, one order. `server/session.ts`: P&L since the session started. `server/app.ts`: the routes. `server/privacy.ts`: the privacy page.
- `src/session/machine.ts`: the lens as a pure state machine (data and gestures in, effects out). `src/lens/screens.ts`: every page. `src/controller.ts`: polling, the microphone, orders and the Filled frames.
- The server polls REST with short caches (exchange rules, fills, candles), because a Vercel function cannot hold a websocket.

## Safety

- **Testnet only, in code.** Every Binance request passes `assertTestnetUrl` (`server/binance/guard.ts`): an allowlist of testnet origins, with the main Binance hosts refused by name. No setting can point Margin at real money. Tested.
- **Only reduces.** On spot Margin only sells what you hold and never buys; it never sells coins another open order holds. On futures, closes are `reduceOnly` (hedge mode: the closing `positionSide`) and stops are `closePosition`.
- **Your stop stays.** A partial close sets every stop it had to lift again on what is left. A take profit never lifts a stop. When an order fails after a stop was lifted, the stop is put back before the error reaches the lens, and the lens says so.
- **Size cap.** Every order is checked against your cap (phone page, at most `RISK_MAX_ORDER_USD`) when the card is made and again just before it is sent.
- **Confirm card with the destination.** Nothing is written without a tap on Yes: voice never confirms, only a tap, and a tap in the first 0.7 seconds after the card appears does not count (a tap meant for a slow "Working it out" cannot land on Yes). The card names the venue, TESTNET and your cap, and says what happens in plain words. It counts down 20 seconds on the lens; the server keeps the plan 30 seconds and uses it once. If the position, its orders or the price changed so that the order no longer fits, nothing is sent.
- **Access code.** A device must type the deployment's access code once on the phone page before Margin shows a position, sends an order or spends voice credit. On Vercel the server refuses every device route while the code is missing.
- **Not financial advice.** What a tap does on an alert is a fixed rule (close half near your stop), not a prediction. Margin never tells you what to buy or sell.

## Privacy

Keys stay on the server, in environment variables; the glasses and the phone page never see them and no log prints them (tested). One spoken command, at most 5 seconds of audio, goes to OpenRouter for a transcript with `data_collection: deny` and is not kept; silence never leaves the server. The store keeps your settings, the last 20 actions, the session's starting prices and a confirm card's plan until it is used or expires. **Forget my data** on the phone page deletes all of it. The full list, with how long each item stays and every service involved, is on the server's `/privacy` page.

## Honest limits

- **A session, not a pager.** Even Hub apps run in the foreground only: Margin watches your position while it is open on the glasses and cannot warn you when it is closed.
- **Spot, so no liquidation on Binance.** The Binance futures testnet needs a Binance account, which Binance refuses from the Netherlands, where Margin was built. The spot testnet works everywhere, so it is the main path: the meter is the distance to your own stop. The futures venue (leverage and the liquidation price as the meter) is implemented and tested against recorded answers in Binance's official shapes, but has not run against a live account.
- **Testnet money, one testnet key per server.** The demo deliberately runs one testnet account per server: everyone admitted with the access code sees and trades the same account. Per-user keys (trade-only, withdrawals off, encrypted at rest) are the production path; Margin does not have them yet.
- **Gifted coins have no entry.** The testnet's starting coins were never bought, so Margin says "entry unknown" until your own fills explain the holding. P&L since the session started always works.
- **Simulator first.** Margin runs in the official Even Hub simulator; it has not yet been tested on G2 hardware or with the R1 ring. The microphone path is unit-tested, and the simulator feeds the Mac's microphone.
- **On spot a stop and a take profit cannot hold the same coins** (Binance would need an OCO order list). Margin keeps the stop.
- **DEMO stops never fire**, and DEMO's prices are made up.
- **Not in this submission:** a read-only Hyperliquid venue exists in the code behind a flag (`ENABLE_HYPERLIQUID`, off by default).

## Path to product

Margin trades on the Binance spot testnet only, with virtual money. The way from here to real traders:

- **Wedge: active traders who already set stops.** They trade in sessions, trim positions and move stops. Margin shows the money between the price and their stop, and keeps that stop on what is left when they trim, with a spoken command and one tap.
- **Distribution: an exchange partnership and the Even Hub.** The exchange keeps execution, custody and compliance; Margin is the glance-and-confirm surface on the glasses, listed on the Even Hub.
- **Safety: per-user keys that can only trade.** Each trader connects a key of their own with withdrawals off, encrypted at rest and revocable. The confirm rules stay as they are: the destination on the card, a tap to confirm, the size cap.
- **Then futures, with the liquidation price as the meter.** The USD-M futures venue is already in the code, tested against answers in Binance's official shapes; it waits for a market where Binance serves the trader.

## Feature requests (up to five)

For Even Realities:

1. **A wake-up for Hub apps in the background.** A risk warning only helps while the app is in front. One high-priority wake-up per session would let a risk tool warn a wearer who switched apps.
2. **Faster text updates.** About one text change per second keeps the bridge stable. A live P&L next to a meter and a countdown needs more.
3. **A confirm gesture for money actions.** A tap confirms and a double tap is the system exit. A long press or a ring press that apps can claim for "confirm" would make an accidental order less likely.
4. **Platform speech-to-text with confidence.** Short commands such as "close half" would gain from an Even transcript with a confidence score, so an app can refuse an unclear number instead of guessing.
5. **Documented R1 ring events.** A documented ring press and swipe, so the same confirm works from the ring.

## Built with

- TypeScript, Vite, Vitest, Hono and `@hono/node-server`, tsx and esbuild.
- Even Hub SDK, Even Hub CLI and the Even Hub simulator.
- `packages/core`, our shared G2 library: the renderer with text pacing, gestures, frames, the rasterizer and PNG, the microphone and WAV, storage, the shell, and the simulator scripts.
- `packages/server`, our shared backend kit: environment checks, the OpenRouter client with a silence gate, the key-value store (file or Supabase), device pairing, the access code gate, CORS and the Vercel build.
- Services: Binance spot testnet REST (and the USD-M futures testnet, optional), OpenRouter (`google/gemini-3.1-flash-lite` for transcripts), Supabase (store, when deployed) and Vercel (hosting).

## Run and verify

```bash
npm install                 # in the repo root
cp .env.example .env        # fill in, see SETUP.md
npm run check:setup         # lists every variable as ok, MISSING or optional, never a value
npm run server              # http://localhost:8792 (privacy page: /privacy)
npm run dev                 # http://localhost:5192
npm run simulate            # official Even Hub simulator, real path
npm run simulate:demo       # the same with DEMO data
npm test && npm run typecheck && npm run build && npm run verify:sim
```
