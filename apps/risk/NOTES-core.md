# Proposals for packages/core and packages/server (from Margin)

Margin does not change the shared packages. What it needs from them, and what could move there.

## Open

1. **An atomic `take(key)` on the store.** Margin claims a confirm card's plan with `server/plan-claim.ts`: on Supabase a PostgREST `DELETE` with `Prefer: return=representation` (one `DELETE ... RETURNING`), locally a per-key lock around get-then-delete. As `Store.take(key)` in `packages/server/src/store.ts` every app could use it for one-use tokens (pairing codes, OAuth states). `claimFromEnv` mirrors `storeFromEnv`'s table rule so both agree.
2. **`jsonError` with 504.** `@headsup/server/http` allows 400-503. Margin answers 504 when Binance gave no answer and the order may have gone through, with the same body shape through `c.json`.
3. **Private OpenRouter by default.** Margin and Cue both pass `{ provider: { data_collection: 'deny' } }` (`server/ai.ts` here). It could be the default of `createOpenRouter`.
4. **A pixel-width measure in `@headsup/core/screens/text`.** `src/lens/fit.ts` (`textWidth`, `fits`, `alignRight`) has the same table as the fit helpers in our other apps. Text boxes only align left, so the quiet value is pushed right with leading spaces (5 px each, measured in simulator 0.9.5). One shared copy would do.
5. **Hardware: does the first tap of "tap, then hold" reach the app?** Margin uses a tap to speak. It cancels listening when a menu choice comes in, and has the same menu on the listening page.
6. **The lens font draws the decimal point like a comma.** Seen in the simulator ("+0,00 USDT"). Margin drops cents from 100 up on the lens; check on hardware, and a note in the platform facts would help every app.

## Done in the shared packages

- The core renderer paces texts to one change per second (longest waiting first, ties by a priority list); gestures and new pages are never paced. Margin passes `TEXT_PRIORITY` through `startShell({ pace })`.
- `ShellContext.startTimer`; `src/main.ts` passes it as the controller's timer.
- `sim.waitForScreen(name)` matches `screen=<name> ` exactly, and `sim.appLines(25)` gives the app's last console lines for a failed walk.
- One Vercel setup for every app (`server/vercel-entry.ts`, `packages/server/scripts/vercel-build.mjs`).
- `kv.sql` grants the tables to `service_role`.
- The root `.gitignore` ignores `**/demo/verify*/`.
