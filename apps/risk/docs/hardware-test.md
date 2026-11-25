# Margin on real G2 glasses: hardware test

Twelve checks on a real G2 with an R1 ring, the Margin beta installed from the Even Hub and the deployed server. Four of them (3, 4, 5 and 11) are what Even's reviewers try on every app, from the Hub's Beta Testing and App Submission pages. Two (7 and 8) answer open questions in [`NOTES-core.md`](../NOTES-core.md) (#5 and #6).

Fill in **Result** with `pass` or `fail` for each row, and a few words in **Notes** for anything surprising. The sheet is done when every row says pass: `grep -cE '\| pass \|' docs/hardware-test.md` prints 12. A fail gets an issue and a fix before the row is run again.

## Before you start

- G2 and R1 paired with the phone; the Even app signed in with the account that has the Margin beta invitation.
- Margin installed from the beta (row 1 does this), the phone charged, Wi-Fi or mobile data on.
- A Binance spot testnet key at hand (testnet.binance.vision, GitHub login), and ETH on that testnet account.
- The deployed server's health is fine: `curl -s https://headsup-margin.vercel.app/api/health` shows `"ok":true`.
- Nobody else's voice in the room for rows 1-11; row 12 wants a normal room on purpose.
- Orders: row 6 places one real testnet stop (virtual money). Every other card gets No.

## Checks

| # | Check | How | Pass when | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | Install from the beta | Even app: Me > Beta tester > Margin > Install. Then open the glasses menu. | Margin is in the glasses menu and opens to a Margin page within 10 s. | not run | |
| 2 | First run, fresh | Forget my data on the phone page first (or a phone that never had Margin). Open Margin, then on the phone page paste the key under Your Binance testnet key and tap Save my key. | The lens first says to add your Binance testnet key or the access code on the phone page; after saving, the phone page says it trades your own account "with the key ending in" the key's last four characters, and the lens shows your ETH position within 10 s without reopening Margin. | not run | |
| 3 | Five minutes locked (review) | Session page on the lens. Lock the phone, wait 5 full minutes, unlock. | Margin is still open on the same position, and its values update within 10 s of unlocking without reopening it. | not run | |
| 4 | Double tap: exit dialog (review) | On the session page, double tap a temple. Choose Cancel; double tap again and choose Exit. | The system's exit dialog appears; Cancel returns to the same page; Exit closes Margin. | not run | |
| 5 | Microphone refused (review) | Refuse the microphone when the Even app asks the first time (or switch the microphone off for Margin), then tap to speak. | The lens says the glasses microphone did not start; the menu's Close half and Close all still work; nothing is sent without a Yes. | not run | |
| 6 | Yes on the R1 ring | Say "stop at" a price about 3 % under ETH. On the card, tap the R1 ring. | The Set page shows Binance's order id and "Yes · via R1 ring"; the phone page's recent actions show the same stop. | not run | |
| 7 | Tap, then hold | On the session page, tap and then hold (the gesture that opens the menu). | The menu opens; a listen page that the first tap started is cancelled by the menu choice and sends nothing. Write down exactly what the lens showed. | not run | |
| 8 | Decimal point | Read a value with a decimal point: P&L right after the session starts (`+0.00 USDT`) or the size `0.0198 ETH`. | Two people read the point as a point. If it looks like a comma, write that down: fail, and it goes into the platform notes. | not run | |
| 9 | Text pacing | Watch the session page for a minute, then row 6's Set page. | No flicker or half-drawn page; text changes at most about once a second; the page after a Yes is readable at once. | not run | |
| 10 | Two minutes idle | Leave the glasses untouched on the session page for 2 minutes, then tap once. | The quiet page comes after 15 s; the tap brings the session page back within 2 s, with "Updated" under 10 s. | not run | |
| 11 | Conversate after exit (review) | Exit Margin through the exit dialog. Start Conversate and speak a sentence; then start Navigate. | Both start and work without restarting the glasses or the Even app; Conversate transcribes the sentence (Margin let go of the microphone). | not run | |
| 12 | Voice in a real room | 20 commands in a normal room: 10 by the wearer, 10 by a second voice. Mostly No, plus stop moves. Write each command in `said.txt` first and run `npm run voice:log -- said.txt` during the series. | No card whose Yes would send another kind of order or another size than was said; at least 9 of 10 heard as said for each voice. `docs/measured/voice-room.json` written. | not run | |

## After

- Copy the Notes that matter into `NOTES-core.md` (#5, #6) and the README.
- Row 12's file and the latency run (`MEASURE_MODE=live npm run measure:latency`) feed the README's Measured table.
- Put the phone back: Forget my data on a test device, or delete the testnet key from the phone page.
