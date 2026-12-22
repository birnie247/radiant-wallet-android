**Lumen RXD Wallet 1.7.0**: see the `.rxd` names your wallet holds. This changes what the app tells the outside world. Read **Privacy** below before you update.

## New

- **Your names on Receive, a count on Home.** After unlocking, the wallet looks for the `.rxd` names it holds. Home shows how many of them pay this wallet, for example "2 names pay this wallet", and never a name. Receive lists them.
- **Two servers must agree.** A name is shown as a way to be paid only when both `rxdexplorer.com` and `radiantcore.org` agree that this wallet holds it and that it pays an address in this wallet.
- **Names that pay somewhere else.** A name your wallet holds that pays an address outside the wallet is shown on Receive, with a note saying so.
- **Expiry.** When a name is within 30 days of expiry, the app says "Lumen cannot renew names yet."
- **Old answers.** Names last confirmed more than 60 minutes ago are not shown until both servers confirm them again.

## The two switches

Both are in Settings, under Names. Both must be on for your names to be shown.

- **Show my names** (new). On by default while the wallet uses the default server, `rxdexplorer.com`. Off while it uses another operator's server, until you turn it on. Once you tap **Show my names** or **Hide my names**, that choice applies on every server.
- **Name lookups** (from 1.6). The button reads **Turn off name lookups** while they are on. Turning them off also stops Show my names.

## Privacy

With both switches on:

- **What is sent.** After unlocking, the wallet sends your used addresses and your current receive address, at most 100, to `rxdexplorer.com` in one or more request bodies, not in the web address. That server therefore sees those addresses together.
- **If you chose another server.** `rxdexplorer.com` is also the wallet's default server, which already sees the wallet's addresses. If the wallet uses another operator's server, nothing is sent unless you turn Show my names on. If you do, this is new.
- **When.** After unlocking, and again after the wallet refreshes, at most once every 10 minutes unless the wallet's addresses changed or the phone's clock was set back. A check that failed may be tried again after a minute.
- **The names.** Each name that server reports is then looked up at `rxdexplorer.com` and `radiantcore.org` by name only. For names, `radiantcore.org` is never sent an address. Both servers see which names your phone asks about. Because a name's holder and paying address are public, both can work out those addresses.
- **IP address.** Both servers see your phone's IP address, as with any request.
- **Storage.** The list of names is not stored on the phone. It is kept in memory while the wallet is unlocked and dropped when it locks. Only the switch setting is stored.

**If you are coming from 1.5.0**, these are new to you too:

- **Google's scanner.** The Scan button uses Google ML Kit, built into the app. According to Google's published disclosure, it sends Google diagnostics: the device make, model and Android version; the app's name and version; an identifier for this installation; performance figures; API configuration; event types; and error codes. Lumen cannot switch this off.
- **Typed or scanned names.** A `.rxd` name you type or scan is looked up at both `rxdexplorer.com` and `radiantcore.org`. Each sees the name and your IP address. Turning off name lookups stops this.

The 1.6.0 notes say lookups happen only when you enter a name. With Show my names on, that no longer holds.

The store listing and both copies of the privacy policy describe this too.

## Not in 1.7

- Registering, renewing, re-pointing or transferring a name.

## Known limits

- A name can be missed. If an address has never received anything except a name moved to it in a special script form, and it is not your current receive address, it is not asked about, so that name is not found.
- At most 100 addresses are asked about, and at most 20 names are confirmed, in each check.
- Anyone can send a name to your wallet, and it will then be listed as one of yours. Hand out only a name you registered yourself. A name sent to you is also counted on Home if it pays this wallet.
- A recovery phrase can be opened under two address sets (coin type 512 or 0). Only the set the wallet is using is checked for names.
- If the server you chose cannot be reached and the wallet connects to the default server by itself, Show my names is on for that session unless you had turned it off. That server has already seen the wallet's addresses by then.

## Tested, and not tested

- **Tested:** automated checks with simulated servers (unit checks, and full flow checks in a headless browser).
- **Not tested:** a real phone.
- **Not tested:** any wallet that actually holds a name.
- **Not tested:** the live servers end to end. The explorer's new route was not yet deployed when these notes were written.

## Also

What 1.6.0 added (QR scanning, paying a `.rxd` name) is described in [its own notes](https://github.com/birnie247/radiant-wallet-android/blob/main/docs/release-notes-1.6.0.md).

## Install

**Owner: fill in at release** (file names, sizes, SHA-256 and the signing key).

Requires **Android 9+** (minSdk 28).

Unaudited software handling real money. Mainnet only. Start small.
