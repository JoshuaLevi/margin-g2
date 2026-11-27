# Margin: Even Hub listing kit

Everything the Hub portal asks for, ready to paste or upload. `npm run check:listing` checks the kit: every text against its limit, the seven shots, the icon, and the privacy and support pages on the production host. It must pass before you submit. `LISTING_BASE=http://localhost:8792 npm run check:listing` checks the two pages on a local server before a deploy.

## Submit checklist

**Status: ready.** Every field below has its final value or file. Two things happen outside the portal first:

1. **Support link.** Set `MARGIN_SUPPORT_URL` (the public issue tracker, once the repo is public) on production and redeploy. Until then `npm run check:listing` fails on the support page, which still says the link follows at launch.
2. **The build.** The 0.1.2 build is current while nothing under `apps/risk` changed after the commit that set it. Otherwise raise `version` in `app.json` (a version uploads once), pack as for the betas (`VITE_API_URL=https://headsup-margin.vercel.app npm run pack`, localhost left out of the packed whitelist) and run `npx evenhub upload margin.ehpk -m "$(cat docs/hub/release-notes.txt)"`.

Even's reviewer needs no code: Margin takes their own Binance spot testnet key (testnet.binance.vision, GitHub login), and Try DEMO first on the phone page shows the whole session on made-up data.

In the portal, in the order it asks (the store listing as seen on 22 Nov):

| # | Portal field | Value or file |
| --- | --- | --- |
| 1 | Name, tagline, icon (set when the app was made: check them) | `app.json` `name` and `tagline`; `docs/hub/icon.png`. While the app is unpublished, `npx evenhub update` sets them from the terminal |
| 2 | Cover and screenshots | the seven files in `docs/hub/shots/`, selected in name order; `01-session.png` becomes the cover |
| 3 | Environment | City (second choice Office) |
| 4 | Category | Finance if the list has it; it had none on 22 Nov, so Productivity |
| 5 | Description | `docs/hub/description.txt`, pasted as it is |
| 6 | Tags | trading, binance, testnet, voice, risk |
| 7 | Privacy and terms: contact | Developer name Forgewise; contact email, telephone and address are the publisher's own (the email is shown on the app page) |
| 8 | Privacy and terms: permissions | network and g2-microphone, with the texts under [Permissions](#permissions-from-appjson) |
| 9 | Privacy and terms: data collection | the rows under [Privacy and terms wizard](#privacy-and-terms-wizard), except Shared with |
| 10 | Privacy and terms: third-party services | the Shared with row under [Privacy and terms wizard](#privacy-and-terms-wizard) |
| 11 | Privacy and support links, if asked | under [Links](#links) |
| 12 | Select build | the newest build from step 2 (its release notes: `docs/hub/release-notes.txt`) |
| 13 | Submit for review | |

## Texts

| Field | Value | Where it comes from |
| --- | --- | --- |
| Package id | `ai.forgewise.margin` | `app.json` (fixed since the first upload) |
| Name | Margin | `app.json` `name` (at most 20 characters, no "Even") |
| Tagline | A trading session on the lens, testnet | `app.json` `tagline` (at most 50) |
| Store description | [`hub/description.txt`](hub/description.txt) | at most 1024, the limit `evenhub pack` sets for app.json's description (the portal would take more) |
| Release notes | [`hub/release-notes.txt`](hub/release-notes.txt) | the upload changelog, at most 500: what the app does, as Even asks of a first version |
| Developer | Forgewise | `app.json` `author` |
| Languages | English | `app.json` `supported_languages` |

## Category, tags and environment

| Field | Choice | Why |
| --- | --- | --- |
| Category | Finance; the portal's list (seen on 22 Nov) had none, so Productivity | A trading session. That list: AI, Lifestyle, Productivity, Health, Entertainment, Education, Music, Travel, Utilities. |
| Tags | trading, binance, testnet, voice, risk | What it is, where it trades, how you use it (the portal takes up to 5) |
| Environment | City; second choice Office | The Hub lays the lens shots over its own stock photo. Margin's moment is away from the desk, with the stop in view. |

## Screenshots

Seven real lens frames, in upload order. The official simulator ran Margin against the production server, on ETHUSDT on the Binance spot testnet with the default size cap. Frames 1 to 4 come from one session (close half on 0.0396 ETH, order 12046658), 5 and 6 from the final testnet session (the spoken "stop at 1650", order 12391818), 7 from another session on the same account. Each file is the simulator's own screenshot: 576 x 288 RGBA, transparent where the lens is dark, so the Hub can lay it over its stock photo (on a light page they look faint; the README shows the same session on black). No DEMO data, no year.

| # | Screen | File |
| --- | --- | --- |
| 1 | cover: the live session, one position, P&L this session, the stop meter, the cost if hit, the last 20 five-minute candles | ![Session: ETH LONG 0.0396 spot TESTNET, P&L this session, stop meter 2.8%, Stop 1,640, candles](hub/shots/01-session.png) |
| 2 | Listening, with the destination on top and "audio not kept" | ![Listening: ETH LONG 0.0396, Binance spot TESTNET, audio not kept](hub/shots/02-listen.png) |
| 3 | The close-half card: what will happen, where it goes, the stop that keeps the rest | ![Close 0.0198 ETH long on TESTNET? Market sell, reduce-only, stop 1,640 for what is left](hub/shots/03-confirm-close-half.png) |
| 4 | Filled, with Binance's own order id and status | ![Filled, order 12046658 FILLED: sold 0.0198 ETH at 1,687, stop 1,640 kept](hub/shots/04-filled.png) |
| 5 | The stop card for a spoken "stop at 1650" | ![Stop at 1,650 for 0.5 ETH on TESTNET? 3.3% below, replaces your stop at 1,610](hub/shots/05-confirm-stop.png) |
| 6 | Set, with Binance's order id | ![Set, order 12391818 NEW: stop at 1,650, 0.5 ETH, Binance spot TESTNET](hub/shots/06-stop-set.png) |
| 7 | The alert: the stop is close, one tap prepares close half | ![ALERT: STOP 4.9% AWAY, tap: close half](hub/shots/07-alert.png) |

Frame 7 was taken with the wearer's alert threshold set to 6 % on the phone page (the default is 2 %), so the alert showed while the stop was 4.9 % away. Cover choice: the session page, because it is what a wearer sees most. Other real frames, if one should swap in: the menu (tap, then hold) and the quiet corner.

## Icon

![Margin icon: three rising candles over a dashed stop line](hub/icon.png)

`hub/icon.png`: 24 x 24, drawn on a 12 x 12 grid of 2 x 2 blocks, every visible pixel opaque `#F4F4F4`, the rest transparent (the rule of `evenhub create --icon`). Three rising candles over a dashed stop line. `npx evenhub update --icon docs/hub/icon.png` sets it.

## Links

- Privacy: https://headsup-margin.vercel.app/privacy
- Support: https://headsup-margin.vercel.app/support (links the public issue tracker from `MARGIN_SUPPORT_URL`; until that is set it says the link follows at launch)
- Store page, once public: https://hub.evenrealities.com/landing?package_id=ai.forgewise.margin

## Permissions (from app.json)

| Permission | What the wearer reads |
| --- | --- |
| network | Talks only to the Margin server, which reads your Binance testnet account and transcribes your voice command. |
| g2-microphone | Records one short spoken command (at most 5 seconds) after you tap or choose Speak a command. The audio is transcribed on the Margin server and not stored. |

## Privacy and terms wizard

The portal's wizard generates the privacy and terms PDF. The publisher fills in the contact fields: the wizard asks for a telephone number and shows the contact email publicly. The answers below follow the server's [`/privacy`](../server/privacy.ts) page.

| Question | Answer |
| --- | --- |
| Personal data collected | None that names you. A random device id; your settings (alert threshold, size cap, quiet corner); the last 20 actions (time, source, the words heard, the result); the session's starting prices; a daily count of transcribed commands (no text); if you save one, your Binance testnet key, stored encrypted and shown only by its last four characters; if you type the access code, a fingerprint of it (never the code). For rate limits, a short hash of the IP address (never the address itself). |
| Audio | One spoken command (at most 5 seconds) goes to OpenRouter for a transcript and is not kept. |
| Shared with | Binance spot testnet (signed reads and orders), OpenRouter (transcripts, with data collection denied), Supabase (storage) and Vercel (hosting). Nothing is sold; no analytics, ads or tracking. |
| Deletion | Forget my data on the phone page deletes all of it at once, except the daily voice count, which ends with the day. Remove my key deletes only the key. |
| Payments | None. |
| Children | Not directed at children. |
| Financial advice | None. Testnet only, virtual money; Margin only sells what you hold, after a tap on Yes. |
