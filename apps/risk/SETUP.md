# Margin: setup, click by click

Do the steps in this order. Each one ends with a check you can run, so you know it works before you move on. Nothing here uses real money: Margin only talks to Binance testnets and refuses every other Binance host in code.

| Step | What | Needed for | Check |
| --- | --- | --- | --- |
| 0 | Install, try DEMO | everything | `npm run verify:sim` |
| 1 | Binance spot testnet key (the main path) | your holdings, stops and orders | `npm run smoke:binance` |
| 1f | Binance USD-M futures testnet key (optional, where Binance serves you) | positions with leverage and liquidation | `npm run smoke:binance` |
| 2 | Hyperliquid address | Hyperliquid positions (read-only) | `npm run smoke:hyperliquid` |
| 3 | OpenRouter key | voice commands | `npm run smoke:openrouter` |
| 4 | Run it for real | the demo video | `npm run check:setup` |
| 4b | Access code (required on Vercel) | strangers stay out | `curl https://<your-app>/api/health` shows `"ready":true` |
| 5 | Deploy | the glasses away from your Mac | `curl https://<your-app>/api/health` |

All commands run in `apps/risk` unless the step says otherwise.

## 0. Install and try DEMO (no keys)

1. In the repo root: `npm install`.
2. In `apps/risk`: `cp .env.example .env`. Leave it empty for now.
3. Run `npm run verify:sim`. It starts the server, the dev server and the official Even Hub simulator with `?demo=1` and walks the whole session: the spot position with its stop, the read-only position, the stop alert, "close half" by voice, the confirm card, the sale with the stop set again on what is left, a new stop by voice, and the quiet page. It saves screenshots in `demo/verify/` and ends with `verify-sim passed`.
4. To click through yourself, use three terminals: `npm run server`, then `npm run dev`, then `npm run simulate:demo`.

DEMO runs Margin's real spot code against a small in-memory spot testnet with made-up prices (`server/demo-exchange.ts`); nothing leaves the server, and every page says DEMO. The made-up wearer holds 0.15 BTC with a stop at 60,000; the price slides until the stop is within the 2 % alert after about 20 seconds, and never reaches it. A second position is a made-up read-only short, like Hyperliquid.

## 1. Binance spot testnet key (the main path)

The spot testnet signs you in with GitHub and works from every country, the Netherlands included. Spot has no leverage and no liquidation, so a holding shows as a long, the meter shows the distance to your own stop, the entry comes from your own fills, and the hero number is P&L since the session started.

1. Open https://testnet.binance.vision/, click **Log In with GitHub** and authorise the **binance-exchange** app.
2. On the Spot Test Network page choose **Generate HMAC_SHA256 Key**, label it `margin`, and copy the API Key and the Secret Key. The secret is shown once.
3. In `.env`:
   ```
   BINANCE_TESTNET_API_KEY=<API Key>
   BINANCE_TESTNET_API_SECRET=<Secret Key>
   ```
   `BINANCE_MARKET` can stay empty: `spot` is the default. To paste a value without it showing on screen: copy it, then `../../scripts/env-from-clipboard.sh risk BINANCE_TESTNET_API_KEY` (it reads the clipboard, clears it and prints only the length).
4. Run `npm run smoke:binance`. Expect `ok   signed call to https://testnet.binance.vision (spot testnet): canTrade=true, ...` and one line per pair in `BINANCE_SYMBOLS` with what you hold.

Good to know for spot:

- **Pairs.** Margin shows each pair in `BINANCE_SYMBOLS` (default `BTCUSDT,ETHUSDT`) that you hold. If the smoke test says "nothing held", set `BINANCE_SYMBOLS` to pairs it lists.
- **Size cap.** The testnet gives a new account test coins, for example 1 BTC. That is more than the default cap of 10,000 USDT, so close half on BTC is refused until you raise `RISK_MAX_ORDER_USD` (for example to `100000`) and the cap on the phone page. For a video, size the cap so close half fits and close all is refused: that shows the cap on camera.
- **Entry.** Coins the testnet gave you were never bought, so their entry is unknown and the lens says "entry unknown". When your own fills (`GET /api/v3/myTrades`) explain the holding, Margin shows the average entry and P&L against it. The spot testnet has no web page to trade on; it is API only.
- **P&L since the session started.** Each time Margin opens, a session starts. It remembers the price and size of each position when it first sees it, and counts from there, including the cash from what you sell, so close half keeps what the sold half earned. Coins that arrive without a fill (a deposit, the monthly testnet reset) start the count again.
- **Stops lock coins.** On spot an open stop holds the coins it would sell. "Close half" therefore lifts the stop, sells, and sets the stop again on what is left; the confirm card says so ("0.075 BTC left · stop 60,000 covers it"). "Close all" cancels the stop first. A take profit never lifts a stop: when the stop holds every coin, Margin refuses the take profit and says why.
- **Resets.** Binance "normally resets the Testnet Network once per month without prior notice". If the key stops working after a reset, generate a new one.

## 1f. Optional: Binance USD-M futures testnet key

Futures have positions with leverage and a liquidation price; then the meter shows the distance to liquidation. The futures testnet needs a Binance login, which Binance refuses in some countries ("restricted jurisdiction"), the Netherlands among them. Margin's futures venue is implemented and tested against recorded answers in Binance's official shapes, but it has not run against a live account. Binance calls this testnet Demo Trading ([Quick start](https://developers.binance.com/docs/derivatives/quick-start)); the money is virtual.

1. Open https://testnet.binancefuture.com and log in with your Binance account. You land on Demo Trading (`https://demo.binance.com/en/futures/BTCUSDT`). Binance's FAQ: [How to Test My Functions on Binance Testnet?](https://www.binance.com/en/support/faq/how-to-test-my-functions-on-binance-testnet-ab78f9a1b8824cf0a106b4229c76496d).
2. Open **API Management** from the account icon (`https://demo.binance.com/en/my/settings/api-management`), choose **Create API**, name it `margin`, and pick the system-generated (HMAC) key.
3. Copy the API Key and the Secret Key. Under **Edit restrictions** switch on **Enable Futures** if it is there; without it orders fail with "permissions for action".
4. In `.env`: the same two key variables, plus `BINANCE_MARKET=futures`. `BINANCE_FUTURES_HOST` stays empty (`demo`, which is `https://demo-fapi.binance.com`).
5. Run `npm run smoke:binance`. Expect `ok   signed call to https://demo-fapi.binance.com (USD-M futures testnet): wallet ... USDT`. Binance names two futures testnet hosts with the same API: the docs give `https://demo-fapi.binance.com` ([General Info](https://developers.binance.com/docs/derivatives/usds-margined-futures/general-info)), and Binance's own connector also lists `https://testnet.binancefuture.com`. If the first refuses your key, the smoke test tries the second and prints `set BINANCE_FUTURES_HOST=testnet` when that one works.
6. Open a small position on the Demo Trading page, because Margin only reduces positions and never opens one. Run `npm run smoke:binance` again and it lists it.

Good to know for futures: at 20x the liquidation price sits about 4-5 % away, so the 2 % alert does not fire on a calm market; use high leverage or raise the alert threshold on the phone page. "Stop at 58,500" places a `STOP_MARKET` with `closePosition=true` and the mark price as trigger through Binance's Algo endpoint (`POST /fapi/v1/algoOrder`); a closePosition stop covers whatever is left after a partial close. A new stop replaces your old stop, and "close all" also cancels your stop and take profit. Market closes are `reduceOnly` (in hedge mode the closing `positionSide`).

## 2. Hyperliquid address (read-only, no key)

1. Use a public wallet address (0x and 40 hex characters) that holds a Hyperliquid account. If it trades through an API or agent wallet, use the master account address; the agent address shows nothing. Never paste a private key or seed phrase: the phone page refuses anything that is not an address.
2. Either put it in `.env` as `HYPERLIQUID_ADDRESS=0x...`, or type it on the phone page under Settings. The phone page wins.
3. Run `npm run smoke:hyperliquid` (or `npm run smoke:hyperliquid 0x...`). Expect `ok   https://api.hyperliquid.xyz/info answered: account value ...` and one line per open position with its liquidation distance.

Margin only calls the public info endpoint ([docs](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint)) with the request types `clearinghouseState` and `candleSnapshot`. It has no code for orders on Hyperliquid.

## 3. OpenRouter key (voice)

1. Sign in at https://openrouter.ai and add a little credit at https://openrouter.ai/settings/credits. One command is about 5 seconds of audio to a flash-lite model.
2. Open https://openrouter.ai/settings/keys, click **Create Key**, name it `margin`, and set a credit limit.
3. In `.env`: `OPENROUTER_API_KEY=<key>`.
4. Run `npm run smoke:openrouter`. Expect two `ok` lines: one for chat and one for audio.

The model is `FAST_MODEL` in `packages/server/src/openrouter.ts` (`google/gemini-3.1-flash-lite`). It transcribes the command, with `provider.data_collection: deny` on every request, so OpenRouter only uses providers that do not store or train on it. The rule parser in `shared/commands.ts` reads "close half", "close all", "close 25 percent", "stop at ..." and "take profit at ...". The model only gets the words when the rules cannot read them, and its answer still becomes a confirm card. Silence never reaches the model. Without this key the menu still has Close half and Close all.

## 4. Run it for real

1. `npm run check:setup` lists every variable as `ok`, `MISSING` (required) or `optional`, and never prints a value.
2. Terminal 1: `npm run server` (http://localhost:8792).
3. Terminal 2: `npm run dev` (http://localhost:5192).
4. Terminal 3: `npm run simulate` (official simulator, real path, no DEMO label). The simulator feeds your Mac's default microphone into the app as glasses audio.
5. On the lens: swipe between positions. Tap to speak, for example "stop at 58,500", check the confirm card and tap Yes. Hold for the menu: Speak a command, Close half, Close all, Next position, Quiet: PnL or LIQ, Refresh now.
6. The phone page is the app's own web page; in the Even app it is the screen on your phone. It shows the connection status for each key, the alert threshold (default 2 %), the size cap, the Hyperliquid address, the recent actions log, the safety rules, a link to the privacy page and **Forget my data**. To look at it in a normal browser with DEMO data from the running server, open http://localhost:5192/?demo=1&preview=phone at a phone width.

### 4b. Access code

With `ACCESS_CODE` set, a device must type it once on the phone page (**ACCESS CODE > Unlock**) before Margin shows positions or sends anything; until then the lens says *Access code needed*. DEMO needs no code. Make it locally and never show it:

```bash
openssl rand -base64 18 | tr -d '\n' | pbcopy && ../../scripts/env-from-clipboard.sh risk ACCESS_CODE
```

Keep it in your password manager to paste it on the phone page. Wrong codes: 5 tries per 15 minutes per IP and per device; the server stores only a fingerprint of the code. On the Mac without it, `npm run server` logs one warning line and every device may use the server. On Vercel the server refuses every device route (503) while `ACCESS_CODE` is missing or shorter than 12 characters.

Optional variables:

| Variable | Default | What |
| --- | --- | --- |
| `BINANCE_MARKET` | `spot` | `spot` (main path, step 1) or `futures` (step 1f) |
| `BINANCE_SYMBOLS` | `BTCUSDT,ETHUSDT` | Spot only: the pairs to show |
| `BINANCE_FUTURES_HOST` | `demo` | Futures only: `demo` (`demo-fapi.binance.com`) or `testnet` (`testnet.binancefuture.com`) |
| `RISK_MAX_ORDER_USD` | `10000` | Upper limit for the size cap |
| `ACCESS_CODE` | none | Access code per deployment (step 4b); required on Vercel |
| `HYPERLIQUID_ADDRESS` | none | Address to follow when the phone page has none |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | none | Store for deploys. Without them the store is a local file (`.data/kv.json`) |
| `SUPABASE_KV_TABLE` | `kv` | The store's table; Margin uses `kv_risk` |
| `ALLOWED_ORIGINS` | none | Extra browser origins for CORS |

## 5. Deploy to Vercel

1. **Supabase.** Create a project and run `packages/server/sql/kv.sql` in the SQL editor. It makes one table per app with row level security and the `service_role` grant. Set `SUPABASE_KV_TABLE=kv_risk`, and copy the project URL and the service role key. Margin claims a confirm card's plan with one `DELETE ... RETURNING` on this table, so a plan is used once even across function instances.
2. **Vercel.** Go to https://vercel.com/new and import the repo. **Root Directory** `apps/risk`, **Framework Preset** Other. Leave Build, Output and Install settings empty: `vercel.json` installs from the repo root (`npm ci`) and runs `packages/server/scripts/vercel-build.mjs`, which bundles `server/vercel-entry.ts`, the app and the `@headsup/*` packages into one Node.js function that answers every path. Keep "Include files outside the root directory" on.
3. **Region.** Settings > Functions: choose a European region such as Paris (`cdg1`). Binance, the spot testnet included, answers "Service unavailable from a restricted location" from US regions, which are Vercel's default.
4. **Environment variables** (Project > Settings > Environment Variables, on Preview and Production): `BINANCE_TESTNET_API_KEY`, `BINANCE_TESTNET_API_SECRET`, `OPENROUTER_API_KEY`, `HYPERLIQUID_ADDRESS` (optional), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_KV_TABLE=kv_risk`, `ACCESS_CODE` (marked Sensitive) and `RISK_MAX_ORDER_USD` (optional). The first deploy of a new project goes to Production; later ones go to Preview.
5. **Check.** `https://<your-app>.vercel.app/api/health` answers `{"ok":true,"app":"margin","name":"Margin",...,"access":{"required":true,"ready":true,"problem":null}}`; `"ready":false` names what is wrong with `ACCESS_CODE`. `https://<your-app>.vercel.app/privacy` shows the privacy page. Before a deploy, `npm run vercel:check` builds the same bundle locally (`.vercel/`, git-ignored) and asks it for `/api/health`; no keys needed.
6. **Glasses build.** Add the origin to `app.json` under `permissions[0].whitelist`, then `VITE_API_URL=https://<your-app>.vercel.app npm run pack`. It writes `margin.ehpk`. Margin has no OAuth sign-in, so it does not use `PUBLIC_URL`.
