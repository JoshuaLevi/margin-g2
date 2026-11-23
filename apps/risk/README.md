# Margin

Code name and folder: `apps/risk`.

A trading session on the Even G2 lens. You see one position, how far it is from liquidation, and a voice command you confirm with one tap. Orders go only to a Binance testnet: the spot testnet (GitHub login; the path that works from the Netherlands, tested end to end on 22 Nov 2026) or the USD-M futures testnet where Binance serves your country. Hyperliquid is read-only.

Part of the Heads Up hackathon (Even Realities x TVM Ventures x Daos Hub, 23-29 Nov 2026). Tracks: **3 Exchanges & Stocks** (Binance) and **2 Crypto & DeFi** (Hyperliquid). Even's own brief for this moment: "Follow PnL, positions and price alerts during a trading session; confirm quick actions."

## What it does

- **Session page.** One position, large: symbol, side, size, and PnL with ▲ or ▼. Below it, the distance to liquidation as a meter of 20 glyphs (`█` for what is left, `━` for what is used, half a percent per glyph). Then margin, a sparkline tile that redraws only when a new candle closes, and freshness ("now", or "15 s ago" when an answer is late, in 5 s steps so the lens stays still between polls). The page says when data is stale or a venue fails.
- **Alert.** When liquidation (in the spot fallback, your stop) comes within the threshold, 2 % by default as in Cielo's Hyperliquid alerts, the lens turns into the alert. One number shows at full brightness ("LIQ 1.8% AWAY") with one suggested action: tap to close half.
- **Swipe** to move between positions on Binance and Hyperliquid.
- **Quiet page.** After 15 s without input only one small corner value stays: PnL or the liquidation distance. Any input brings the full page back, and an alert wakes it.
- **Write by voice.** Tap and say "close half", "close all", "stop at 58,500" or "take profit at 64,000". The server transcribes and reads the command. A confirm card then says in plain words what will happen, Trust Wallet style: "Close 0.125 BTC long on TESTNET?", the destination and the cap, `> Yes   No`. Yes places a reduce-only order on the futures testnet and shows a "Filled" frame with the fill price. A stop or take profit is set through Binance's Algo endpoint as a `closePosition` order, and the lens says "Set". Anything unclear asks again. The menu (tap, then hold) has Close half and Close all without voice.
- **Phone page.** Shows the status of each key, the alert threshold, the size cap, the Hyperliquid address, and the recent actions log.

## Safety (visible in the demo)

- **Testnet only, in code.** The Binance client asserts a testnet host on every request (`demo-fapi.binance.com`, `testnet.binancefuture.com`, or `testnet.binance.vision` for the spot fallback) and refuses every mainnet host by name (`server/binance/guard.ts`, tested). No setting can point it elsewhere.
- **Reduce-only.** Futures: market closes carry `reduceOnly=true` (in hedge mode only the closing `positionSide` is accepted), and stops and take profits are `closePosition` orders, which can never add to a position. Spot fallback: Margin only sells what you hold. The planner rounds down to the exchange step. Stops sit below a long's price and above a short's, and never past liquidation.
- **Size cap.** Every order is checked against a cap shown on the confirm card (phone page, upper limit `RISK_MAX_ORDER_USD`, default 10,000 USDT). It is checked again just before sending.
- **Every write is confirmed on the lens.** The plan is stored on the server, used once, and expires after 30 s. A double tap cannot send it twice. If the position shrank in the meantime, nothing is sent.
- **Hyperliquid is read-only.** Margin only uses the public info endpoint with `clearinghouseState` and `candleSnapshot`. It has no code for `/exchange`.
- **Strangers get nothing.** A device must type the deployment's access code (`ACCESS_CODE`) once on the phone page before Margin shows a position, sends an order, or spends OpenRouter credit for it. Constant-time compare, 5 wrong tries per 15 minutes per IP and per device, only a fingerprint stored, and a new code locks every device out. On Vercel without a code of at least 12 characters every device route answers 503 and `/api/health` says why. DEMO (`?demo=1`) works without the code, on the made-up venue only: such a request never reaches Binance, Hyperliquid or OpenRouter.
- **TESTNET badge** on every position, **DEMO** on every page in DEMO mode, **READ-ONLY** on Hyperliquid.
- Not financial advice. The suggested action is a rule (close half near liquidation), not a prediction.

## How it works

```
G2 lens (WebView app, src/)          Risk server (server/, Hono)                  Services
  session machine, screens  --poll-->  /api/me/positions  -- signed REST -->       Binance futures testnet
  mic PCM -> WAV            --POST-->  /api/me/voice      -- info POST -->         Hyperliquid (public)
  confirm card -> Yes       --POST-->  /api/me/orders     -- transcribe/parse -->  OpenRouter
```

Binance has two testnet venues. From the Netherlands only the spot testnet works (`BINANCE_MARKET=spot`): Binance refuses Dutch IP addresses for the account that the futures testnet needs. On 22 Nov 2026, against the real spot testnet, close half on ETH filled, a stop was set, close all on BTC was refused over the cap, and Hyperliquid refused as read-only, both locally and from Vercel (region Paris; Binance blocks US regions). The USD-M futures venue (`BINANCE_MARKET=futures`, the code default: `/fapi/v3/positionRisk`, `/fapi/v1/symbolConfig` for leverage, `/fapi/v1/openAlgoOrders`, `/fapi/v1/order`, `/fapi/v1/algoOrder`). `BINANCE_MARKET=spot` switches to the spot testnet fallback, where the risk line is your stop and PnL runs against your average entry.

- `shared/`: types, risk math, formatting and the rule-based command parser. The server and the lens share them.
- `server/binance/`: HMAC SHA256 signing, the testnet guard, the futures venue (main) and the spot venue (fallback). `server/hyperliquid.ts`: the read-only venue. `server/demo.ts`: made-up positions for `?demo=1`. `server/planner.ts`: intent plus position gives a plan in plain words, or a reason not to. `server/app.ts`: the routes.
- `src/session/machine.ts`: the lens as a pure state machine (data and gestures in, effects out). `src/lens/screens.ts`: every page. `src/lens/pacer.ts`: at most one text container changes per beat. `src/controller.ts`: polling, the microphone, orders and frames.
- The server polls REST, with caches for exchange rules, trades and candles, because Vercel functions cannot hold a websocket. The websocket hosts are listed in the guard for a later long-running server.
- Run, test and verify: see [SETUP.md](SETUP.md). `npm test`, `npm run typecheck`, `npm run build`, `npm run verify:sim`.

## Privacy

- Keys stay on the server, in environment variables. The glasses and the phone page never see them, and no error or log prints them (tested).
- Voice: up to 5 seconds of audio per command goes to OpenRouter for transcription and is not stored. The transcript and the action go into a short log of the last 20 entries for the phone page.
- Hyperliquid: only the address you enter. Answers are not stored; candles are cached in memory for 15 s.
- The store (local file, or Supabase when deployed) holds device secrets as hashes, settings, the session baseline, plans for 30 s, the actions log, and which devices typed the access code (a fingerprint of the code, never the code; wrong tries for 15 minutes under a hash of the IP, never the IP itself).

## What existed before 23 Nov 2026

The build week starts on 23 Nov 2026. All of this was written before it:

- `packages/core` (renderer, gestures, frames, rasterizer, PNG, mic, WAV, storage, heartbeat, shell): extracted from our earlier Even Hub app Next.
- `packages/server` (env, OpenRouter, store, pairing, CORS) and this app's skeleton: written 21-22 Nov 2026.
- This app as described above (Binance futures and spot testnet venues, Hyperliquid venue, DEMO, planner, voice flow, lens pages, phone page, tests, verify:sim): written 21-22 Nov 2026 in the prep round, on branch `feature/risk`. Everything committed after 22 Nov 2026 is build-week work.

## Feature requests (up to 5)

<!-- What the APIs we used were missing. Fill in during the build week. -->

## Run

```bash
npm install                 # in the repo root
cp .env.example .env        # fill in, see SETUP.md
npm run check:setup
npm run server              # http://localhost:8792
npm run dev                 # http://localhost:5192
npm run simulate            # official Even Hub simulator (real path)
npm run simulate:demo       # same, with made-up DEMO positions
npm test && npm run typecheck && npm run build && npm run verify:sim
```
