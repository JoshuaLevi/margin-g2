# Proposals for packages/core and packages/server (from Risk)

Handled on 22 Nov 2026 (branch `feature/core-cleanup`) unless marked open; the workarounds in this app are gone.

1. Done: the core renderer paces texts to one change per second (longest waiting first, ties by a priority list); gestures, new pages and new page names are never paced. Risk passes `TEXT_PRIORITY` through `startShell({ pace })`; `src/lens/pacer.ts` is gone.
2. Done: `scripts/new-app.py` cuts the tagline to whole words within 50 characters and refuses a name over 20.
3. Done on main: `kv.sql` grants the tables to `service_role`.
4. Done: one Vercel setup for all three apps (`server/vercel-entry.ts`, `packages/server/scripts/vercel-build.mjs`); `api/index.ts` and the rewrite are gone.
5. Done: `ShellContext.startTimer`; `src/main.ts` passes it as the controller's timer.
6. Done: `sim.waitForScreen(name)` matches `screen=<name> ` exactly, and `sim.appLines(25)` gives the app's last console lines; `scripts/verify-sim.mjs` uses `appLines`.
7. Open: `src/lens/fit.ts` (pixel width estimate) stays in Risk. Work and Odds fit text their own way (character counts per box); one shared measure means changing every screen builder of three apps, too risky the day before the build week.
8. Done: `jsonError` takes 413. Risk still answers too-large audio with 400; switching is a one-line app change if wanted.
9. Open, hardware: does the first tap of "tap, then hold" (the menu) reach the app? Risk cancels listening when a menu choice comes in, and has the same menu on the listening page.
10. Done: `docs/BUILD-RULES.md` says not to edit `tsconfig.json`, `package.json` or `index.html` while a simulator check runs (Vite reloads the WebView).
11. Done on main: the root `.gitignore` ignores `**/demo/verify*/`; `apps/risk/.gitignore` is removed.
12. Open, app knowledge, not core: two official USD-M futures testnet hosts answer the same API: `https://demo-fapi.binance.com` (docs, DEMO in `@binance/common` 2.5.5) and `https://testnet.binancefuture.com` (TESTNET). Risk defaults to the docs host and allows only these two (`BINANCE_FUTURES_HOST`); `smoke:binance` says which one takes the key.
13. Open: a pixel-width estimate and right alignment in `@headsup/core/screens/text`. Text boxes only align left, so the quiet value is pushed right with leading spaces (5 px each, measured in simulator 0.9.5). `src/lens/fit.ts` (`textWidth`, `alignRight`) now has the same table as Edge's `src/screens/fit.ts` and Cue's `src/screens/kit.ts`; one copy in core would do.
