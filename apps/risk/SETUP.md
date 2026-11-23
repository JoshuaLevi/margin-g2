# Margin: setup, click by click

Do the steps in this order. Each one ends with a check you can run, so you know it works before you move on. Nothing here uses real money. **From the Netherlands, do step 1b (spot testnet, GitHub login) and skip step 1:** the futures testnet needs a Binance account, and Binance refuses Dutch IP addresses. Elsewhere, step 1 (futures) gives liquidation prices.

| Step | What | Needed for | Check |
| --- | --- | --- | --- |
| 0 | Install, try DEMO | everything | `npm run verify:sim` |
| 1b | Binance spot testnet key (Netherlands) | Binance holdings, stops and orders | `npm run smoke:binance` |
| 1 | Binance USD-M futures testnet key (where Binance serves you) | Binance positions, liquidation and orders | `npm run smoke:binance` |
| 2 | Hyperliquid address | Hyperliquid positions (read-only) | `npm run smoke:hyperliquid` |
| 3 | OpenRouter key | voice commands | `npm run smoke:openrouter` |
| 4 | Run it for real | the demo video | `npm run check:setup` |
| 4b | Access code (required on Vercel) | strangers stay out | `curl https://<your-app>/api/health` shows `"ready":true` |
| 5 | Deploy (later) | the glasses away from your Mac | `curl https://<your-app>/api/health` |

All commands run in `apps/risk` unless the step says otherwise.

## 0. Install and try DEMO (no keys)

1. In the repo root: `npm install`.
2. In `apps/risk`: `cp .env.example .env`. Leave it empty for now.
3. Run `npm run verify:sim`. It starts the server, the dev server and the official simulator with `?demo=1` and walks the whole session. It saves screenshots in `demo/verify/` and ends with `verify-sim passed`.
4. To click through yourself, use three terminals: `npm run server`, then `npm run dev`, then `npm run simulate:demo`.

DEMO shows two made-up positions labelled DEMO. The BTC long drifts into the 2 % liquidation alert after about 20 seconds. Orders in DEMO never leave the server.

## 1. Binance USD-M futures testnet key (the main path)

Futures are the only Binance market with positions, leverage and a liquidation price, so this is what Margin is built around. The futures testnet asks for a Binance login: on 21 Nov 2026 `https://testnet.binancefuture.com` sent us to `accounts.binance.com/login` (email or phone, passkey, Google, Apple or Telegram). Binance's docs call it Demo Trading: "Users can use the Futures Testnet to practice FUTURES trading. Currently, this is only available via the API. Please refer to the Futures Demo Trading page ... how to set up the Demo Trading API key" ([Quick start](https://developers.binance.com/docs/derivatives/quick-start)). The money is virtual.

1. Open https://testnet.binancefuture.com and log in with your Binance account. You land on the futures testnet, Demo Trading (`https://demo.binance.com/en/futures/BTCUSDT`). Binance's FAQ: [How to Test My Functions on Binance Testnet?](https://www.binance.com/en/support/faq/how-to-test-my-functions-on-binance-testnet-ab78f9a1b8824cf0a106b4229c76496d).
2. Make the key. The FAQ says: open **API Management** from the account icon at the top right (`https://demo.binance.com/en/my/settings/api-management`), choose **Create API** and give it a name such as `risk`. Pick the system-generated (HMAC) key, because Risk signs with HMAC SHA256. If your screen is the older testnet page instead, the key and secret sit in the **API Key** tab of the panel under the chart.
3. Copy the **API Key** and the **Secret Key**. The secret is shown once.
4. Check that the key may trade futures. A new Binance key starts as "Enable Reading" ([Quick start](https://developers.binance.com/docs/derivatives/quick-start)), so under **Edit restrictions** switch on **Enable Futures** if it is there. Without it, orders fail with "permissions for action" (the lens shows that sentence).
5. In `apps/risk/.env`:
   ```
   BINANCE_TESTNET_API_KEY=<API Key>
   BINANCE_TESTNET_API_SECRET=<Secret Key>
   BINANCE_MARKET=futures
   ```
   `BINANCE_MARKET=futures` is also the default. `BINANCE_FUTURES_HOST` stays empty (`demo`, which is `https://demo-fapi.binance.com`).
6. Run `npm run smoke:binance`. Expect `ok   signed call to https://demo-fapi.binance.com (USD-M futures testnet): wallet ... USDT, available ..., N open positions`.
   - Binance names two futures testnet hosts with the same API: the docs give `https://demo-fapi.binance.com` ([General Info](https://developers.binance.com/docs/derivatives/usds-margined-futures/general-info): "The REST base url for testnet is https://demo-fapi.binance.com"), and Binance's own connector also lists `https://testnet.binancefuture.com`. If the first refuses your key, the smoke test tries the second. When that one works it prints `set BINANCE_FUTURES_HOST=testnet`.
7. Open a position, because Margin only reduces positions and never opens one. On `https://demo.binance.com/en/futures/BTCUSDT`, set the leverage (for example 20x) and buy a small amount, for example 0.01 BTC. Open a short too if you want two Binance positions to swipe between. Run `npm run smoke:binance` again and it lists them.

Good to know:

- Liquidation: at 20x the liquidation price sits about 4-5 % away, so the 2 % alert does not fire on a calm market. For the alert shot, open with high leverage (50x or more puts it near 2 %) or raise the alert threshold on the phone page, for example to 5 %.
- Stops and take profits: "stop at 58,500" places a `STOP_MARKET` with `closePosition=true` and the mark price as trigger. It goes through Binance's Algo endpoint (`POST /fapi/v1/algoOrder`), where conditional orders have lived since 9 Dec 2025. A new stop replaces your old stop. "Close all" also cancels your stop and take profit. Market closes are `reduceOnly` (in hedge mode `positionSide`, which Binance requires there).
- Size cap: the server refuses any single order above `RISK_MAX_ORDER_USD`, default `10000` USDT. The phone page sets a lower cap. A stop for the whole position counts at its trigger price. Size the test position, or the cap, so close half fits and close all is refused: that shows the cap on camera.
- The server only talks to `demo-fapi.binance.com`, `testnet.binancefuture.com` and `testnet.binance.vision`, and refuses every other Binance host in code (`server/binance/guard.ts`). A real Binance key would not work here even by mistake.

## 1b. Fallback: Binance spot testnet (GitHub login)

Use this when the futures key does not work out. From the Netherlands that is always the case: the Binance login answers "restricted jurisdiction" for Dutch IP addresses (21 Nov 2026), while the spot testnet works. Spot has no leverage and no liquidation, so a holding shows as a long. The meter then shows the distance to your own stop order: say "stop at ..." to set it. PnL runs against your average entry price when your testnet trades explain the holding.

1. Open https://testnet.binance.vision/, click **Log In with GitHub** and authorise the **binance-exchange** app.
2. On the Spot Test Network page choose **Generate HMAC_SHA256 Key**, label it `risk`, and copy the API Key and the Secret Key (shown once).
3. In `.env`: the same two key variables, plus `BINANCE_MARKET=spot`.
4. Run `npm run smoke:binance`. Expect `ok   signed call to https://testnet.binance.vision (spot testnet): canTrade=true, ...` and your BTCUSDT and ETHUSDT balances.

Good to know for spot:

- Margin shows each pair in `BINANCE_SYMBOLS` (default `BTCUSDT,ETHUSDT`) that you hold. The testnet gives virtual balances of many assets. If the smoke test says "nothing held", set `BINANCE_SYMBOLS` to pairs it does list.
- Coins the testnet gave you have no trades, so their entry is unknown. Risk then shows PnL since the session started and marks it `session`. The spot testnet has no web page to trade on (API only), so this is the usual case.
- Binance "normally resets the Testnet Network once per month without prior notice". If the key stops working after a reset, generate a new one.
- On spot an open stop locks the coins it would sell. "Close all" therefore cancels it first, and the confirm card says so.

## 2. Hyperliquid address (read-only, no key)

1. Use your own wallet address (0x and 40 hex characters), the one that holds your Hyperliquid account. If it trades through an API or agent wallet, use the master account address. The agent address shows nothing.
2. Either put it in `.env` as `HYPERLIQUID_ADDRESS=0x...`, or type it on the phone page under Settings. The phone page wins.
3. Run `npm run smoke:hyperliquid` (or `npm run smoke:hyperliquid 0x...`). Expect `ok   https://api.hyperliquid.xyz/info answered: account value ...` and one line per open position with its liquidation distance.

Margin only calls the public info endpoint ([docs](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint)), with request types `clearinghouseState` and `candleSnapshot`. It has no code for orders on Hyperliquid.

## 3. OpenRouter key (voice)

1. Sign in at https://openrouter.ai and add a little credit at https://openrouter.ai/settings/credits (a few dollars is plenty: one command is about 5 seconds of audio to a flash-lite model).
2. Open https://openrouter.ai/settings/keys, click **Create Key**, name it `risk`, and optionally set a credit limit.
3. In `.env`: `OPENROUTER_API_KEY=<key>`.
4. Run `npm run smoke:openrouter`. Expect two `ok` lines: one for chat and one for audio.

The model is `FAST_MODEL` in `packages/server/src/openrouter.ts` (`google/gemini-3.1-flash-lite`). It transcribes the command. The rule parser in `shared/commands.ts` reads "close half", "close all", "stop at ..." and "take profit at ...". The model only gets the words when the rules cannot read them, and its answer still becomes a confirm card. Without this key the menu still has Close half and Close all.

## 4. Run it for real

1. `npm run check:setup` lists every variable as `ok`, `MISSING` (required) or `optional`, and never prints a value.
2. Terminal 1: `npm run server` (http://localhost:8792).
3. Terminal 2: `npm run dev` (http://localhost:5192).
4. Terminal 3: `npm run simulate` (official simulator, real path, no DEMO label). The simulator feeds your Mac's default microphone into the app as glasses audio.
5. On the lens: swipe between positions. Tap to speak, for example "stop at 58,500". Check the confirm card and tap Yes. Hold for the menu: Speak a command, Close half, Close all, Next position, Quiet corner, Refresh.
6. The phone page is the app's own web page. In the Even app it is the screen on your phone. It shows the connection status for each key, the alert threshold (default 2 %), the size cap, the Hyperliquid address, and the recent actions log. To look at it in a normal browser (no glasses, DEMO data from the running server), open http://localhost:5192/?demo=1&preview=phone at a phone width.

### 4b. Access code

With `ACCESS_CODE` set, a device must type it once on the phone page (**ACCESS CODE > Unlock**) before Margin shows positions or sends anything; until then the lens says *Access code needed*. DEMO needs no code. Make it locally and never show it (the same code for all four apps):

```bash
openssl rand -base64 18 | tr -d '\n' | pbcopy && ../../scripts/env-from-clipboard.sh all ACCESS_CODE
```

Keep it in your password manager (copy it from `.env`) to paste it on the phone page. Wrong codes: 5 tries per 15 minutes per IP and per device. On the Mac without it, `npm run server` logs one warning line and everything works as before. On Vercel the server refuses every device route (503) while `ACCESS_CODE` is missing or shorter than 12 characters.

Optional variables:

| Variable | Default | What |
| --- | --- | --- |
| `BINANCE_MARKET` | `futures` | `futures` (main path) or `spot` (fallback, step 1b) |
| `BINANCE_FUTURES_HOST` | `demo` | `demo` (`demo-fapi.binance.com`) or `testnet` (`testnet.binancefuture.com`) |
| `BINANCE_SYMBOLS` | `BTCUSDT,ETHUSDT` | Spot only: pairs to show |
| `RISK_MAX_ORDER_USD` | `10000` | Upper limit for the size cap |
| `ACCESS_CODE` | none | Access code per deployment (step 4b); required on Vercel |
| `HYPERLIQUID_ADDRESS` | none | Address to follow when the phone page has none |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | none | Store for deploys. Without them the store is a local file (`.data/kv.json`) |
| `ALLOWED_ORIGINS` | none | Extra browser origins for CORS |

## 5. Deploy to Vercel (later, not needed for the simulator)

1. Supabase: create a project and run `packages/server/sql/kv.sql` in the SQL editor. It makes one table per app with the `service_role` grant, so all three apps can share one project. Set `SUPABASE_KV_TABLE=kv_risk`. Copy the project URL and the service role key.
2. Vercel: go to https://vercel.com/new and import the repo. **Root Directory** `apps/risk`, **Framework Preset** Other. Leave Build, Output and Install settings empty: `vercel.json` installs from the repo root (`npm ci`) and runs `packages/server/scripts/vercel-build.mjs`, which bundles `server/vercel-entry.ts`, the app and the `@headsup/*` packages into one Node.js function that answers every path. Keep "Include files outside the root directory" on.
3. Environment variables in Vercel (Project, Settings, Environment Variables): `BINANCE_TESTNET_API_KEY`, `BINANCE_TESTNET_API_SECRET`, `BINANCE_FUTURES_HOST` (only if the smoke test said so), `OPENROUTER_API_KEY`, `HYPERLIQUID_ADDRESS` (optional), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_KV_TABLE=kv_risk`, `ACCESS_CODE` (step 4b, marked Sensitive; without it every device route answers 503), and `RISK_MAX_ORDER_USD` (optional).
4. Check that `https://<your-app>.vercel.app/api/health` answers `{"ok":true,"app":"risk",...,"access":{"required":true,"ready":true,"problem":null}}`; `"ready":false` names what is wrong with `ACCESS_CODE`. Then type the code on the deployed phone page. Before a deploy, `npm run vercel:check` builds the same bundle locally (`.vercel/`, git-ignored) and asks it for `/api/health`; no keys needed.
5. Glasses build: set `VITE_API_URL=https://<your-app>.vercel.app` for the build, add that origin to `app.json` under `network.whitelist`, then `npm run pack`. Risk has no OAuth sign-in, so it does not use `PUBLIC_URL`.
