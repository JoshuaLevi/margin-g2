# Margin: Even Hub listing kit

Everything the Hub portal asks for, ready to paste. `node scripts/check-listing.mjs` checks it: the text lengths, every screenshot and the icon, and that the privacy and support pages answer. Before a deploy, `LISTING_BASE=http://localhost:8792 node scripts/check-listing.mjs` checks the two pages on a local server.

The listing stays a private beta until the publisher gives a new go to submit it publicly.

## Texts

| Field | Value | Where it comes from |
| --- | --- | --- |
| Package id | `ai.forgewise.margin` | `app.json` (fixed since the first upload) |
| Name | Margin | `app.json` `name` (at most 20 characters, no "Even") |
| Tagline | A trading session on the lens, testnet | `app.json` `tagline` (at most 50) |
| Store description | [`hub/description.txt`](hub/description.txt) | at most 1024; `npx evenhub update --description-file docs/hub/description.txt` sets it without the portal |
| Developer | Forgewise | `app.json` `author` |
| Languages | English | `app.json` `supported_languages` |

## Category, tags and environment

| Field | Choice | Why |
| --- | --- | --- |
| Category | Finance; if the portal has no Finance, Productivity | A trading session. The portal's category list was not read for this kit: pick the closest. |
| Tags | trading, binance, testnet, voice, risk | What it is, where it trades, how you use it |
| Environment | City; second choice Office | The Hub puts the lens shots on its own stock photos. Margin's moment is away from the desk, with the stop in view. |

## Screenshots

Six real lens captures from the deployed server on the Binance spot testnet (576 x 288, the only image the Hub takes). In this order:

| # | Screen | File |
| --- | --- | --- |
| 1 | cover: one position, P&L this session, the stop meter, cost if hit, the candles | ![Session: ETH LONG, P&L this session, the stop meter, cost if hit, candles](screens/live-01-session.png) |
| 2 | Listening, with the destination and "audio not kept" | ![Listening](screens/live-06-listen.png) |
| 3 | The close-half card: what will happen, where it goes, the stop that covers the rest | ![Close-half card](screens/live-03-confirm-close-half.png) |
| 4 | Filled, with Binance's order id, stop kept | ![Filled with the order id](screens/live-04-filled.png) |
| 5 | The stop card | ![Stop card](screens/live-07-confirm-stop.png) |
| 6 | The alert: STOP x% AWAY, one tap prepares close half | ![Alert](screens/live-10-alert.png) |

Cover choice (for the publisher): the session page above is the proposal, because it is what a wearer sees most. Alternatives: the Filled page (proof of a real order) or the alert (the moment the app exists for). The shots from the hardware day, taken against production in its final state, replace these files under the same names; run the check again after.

## Icon

![Margin icon: three rising candles over a dashed stop line](hub/icon.png)

`hub/icon.png`: 24 x 24, drawn on a 12 x 12 grid of 2 x 2 blocks, every visible pixel opaque `#F4F4F4`, the rest transparent (the rule of `evenhub create --icon`). Three rising candles over a dashed stop line. `npx evenhub update --icon docs/hub/icon.png` sets it.

## Links

- Privacy: https://headsup-margin.vercel.app/privacy
- Support: https://headsup-margin.vercel.app/support (the page links the public issue tracker from `MARGIN_SUPPORT_URL`; until that is set it says the link follows at launch)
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
| Personal data collected | None that names you. A random device id; your settings (alert threshold, size cap, quiet corner); the last 20 actions (time, source, the words heard, the result); the session's starting prices; a daily count of transcribed commands (no text); and, if you save one, your Binance testnet key, stored encrypted and shown only by its last four characters. |
| Audio | One spoken command (at most 5 seconds) goes to OpenRouter for a transcript and is not kept. |
| Shared with | Binance spot testnet (signed reads and orders), OpenRouter (transcripts, with data collection denied), Supabase (storage) and Vercel (hosting). Nothing is sold; no analytics, ads or tracking. |
| Deletion | Forget my data on the phone page deletes all of it at once, except the daily voice count, which ends with the day. Remove my key deletes only the key. |
| Payments | None. |
| Children | Not directed at children. |
