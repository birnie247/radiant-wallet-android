# Lumen RXD Wallet — non-custodial RXD for Android

A self-custody wallet for the [Radiant](https://radiantblockchain.org) (RXD)
blockchain. The recovery phrase is generated, encrypted and used to sign
entirely on the device; no server ever sees a private key.

Built with **React + TypeScript + Capacitor**, signing through
[`@radiant-core/sdk`](https://www.npmjs.com/package/@radiant-core/sdk) — the same
library that powers Photonic Wallet — so Radiant's consensus behaviour is the
ecosystem's own proven code rather than a re-implementation.

|  |  |
| --- | --- |
| Version | 2.0.0 |
| Licence | MIT, with Apache-2.0 artwork |
| Android | minSdk 28 · targetSdk 36 |
| Chain access | ElectrumX over WebSocket |
| Distribution | signed APK from Releases; Play Store once accepted |

**Contents:** [Status](#status) · [Quick start](#quick-start) ·
[Install and update](#install-and-update) · [How it works](#how-it-works) ·
[Radiant specifics](#radiant-specifics) · [Architecture](#architecture) ·
[Testing](#testing) · [Security](#security) · [Releasing](#releasing) ·
[Known issues and roadmap](#known-issues-and-roadmap) · [Licence](#licence)

> **Just want the app?** Download
> the latest APK from
> [Releases](https://github.com/birnie247/radiant-wallet-android/releases/latest) and tap it. Read [Before you trust it](#limitations) first — this is
> unaudited software handling real money.

---


## Status

The distinction this repo keeps coming back to is **verified** versus **assumed**.

| Area | Status |
| --- | --- |
| Create wallet (BIP39 12-word) and restore 12–24 words | ✅ verified |
| Restore a **pre-512 seed** (`m/44'/0'`) | ✅ auto-detected on restore by probing both chains; switchable in Settings → Wallet → Switch address set |
| Seed encrypted at rest (AES-256-GCM, PBKDF2-SHA256 600k, 12-char minimum) | ✅ implemented |
| BIP44 discovery, gap limit 20, receive + change chains | ✅ verified |
| Balance, UTXOs and history over ElectrumX | ✅ verified against mainnet |
| Ref-safe send with review, confirmed by passphrase or biometric | ✅ signing verified offline; passphrase path device-tested |
| Broadcast | ✅ **first real mainnet send succeeded** (owner-verified) |
| Live balance updates (server push + backstop poll) | ✅ push accepted by the live server |
| Transaction history with confirmation counts | ✅ verified against synthetic transactions |
| SPV: headers, chain linkage, merkle proofs | ✅ verified against live mainnet |
| Tap a transaction to open it in a block explorer | ✅ live link returns HTTP 200 |
| The latest three transactions on Home, the newest 25 in the Activity tab | ✅ implemented (2.0) |
| Tap an address under *Funds by address* (on Receive) to copy it | ✅ implemented |
| Bottom bar, Android's Back button, Send in three steps, Settings as pages (2.0) | ✅ implemented. On an emulator, not a physical phone; no payment was sent |
| Theme choice (System, Dark, Light) and hiding the balance | ✅ implemented (2.0) |
| When a payment arrives while the wallet is open, the phone vibrates once, and on Home the line pulses once | ✅ implemented (2.0). Automated checks only: not tried on a device |
| Biometric unlock (AndroidKeyStore + BiometricPrompt) | ✅ verified on device, enrol and unlock |
| Screenshots and recording blocked for the seed | ✅ verified on device (`SECURE` window flag) |
| Auto-lock when the app leaves the foreground | ✅ tested on an emulator (API 37): leaving on *immediately* and on 15 s, and the camera permission prompt, which does not lock. Fingerprint paths by flow checks only |
| USD value of the balance | ✅ live API verified, opt-out |
| Mainnet only | ✅ testnet removed — every testnet endpoint is dead |
| Add / remove your own ElectrumX server | ✅ implemented; live add + handshake test verified on device |
| Default server independent of this project | ❌ the default (`rxdexplorer.com`) is the maintainer's own box — tap Use on another server for full independence, and leave payment notifications off |
| Glyph tokens — view + send (whole/partial) | ✅ implemented; send live-tested on mainnet (1.4.0). In-app mint UI pending |
| Scan a QR code into the Send form (Google ML Kit, reads on the phone) | ✅ implemented. On an emulator: the permission prompt, camera picture, scanner screen, Close, Back, Home and auto-lock. Reading a real code through a camera is not tested yet. Sends Google diagnostics, see [Scanning and names](#scanning-and-names) |
| Pay a `.rxd` name (two servers must agree) | ✅ implemented; switchable off in Settings → Names. Registration and subdomains: ❌ not implemented |
| Show the `.rxd` names your wallet holds: a count on Home, the names on Receive | ✅ implemented (1.7). On by default with the default server, off until you turn it on with another operator's; switch in Settings → Names. Sends addresses to `rxdexplorer.com`, see [Scanning and names](#scanning-and-names). Checked with simulated servers only: not on a phone, not with a wallet that holds a name |
| Payment notifications | ✅ implemented (1.8). Off until you turn them on in Settings → Notifications. Registers with `rxdexplorer.com` and uses Google's push service, see [Payment notifications](#payment-notifications). Tested live with the servers on an emulator, not on a physical phone, see the [1.8.0 notes](docs/release-notes-1.8.0.md) |

> **On broadcast:** the first funded transaction was sent with this build and
> broadcast to mainnet successfully, which is the one thing the test suite could not
> prove on its own (it needs money). That is real evidence from a real send — but one
> send is not a track record, so still treat a new balance size as a test: start
> small.

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173
```

The app runs in an ordinary browser, so the whole UI is developable without an
emulator — Web Crypto and WebSocket both work over `localhost`.

## Install and update

**Easiest:** grab the APK from
[**Releases**](https://github.com/birnie247/radiant-wallet-android/releases/latest),
copy it to the phone, tap it, and allow "install unknown apps" for whichever app opens
it (Files, Chrome, Drive). Android 9+ (minSdk 28), package `com.rxdexplorer.lumen`.
Each release lists the size and SHA-256 of the exact bytes, so a download can be
checked before installing.

From 1.6 there are two APKs. Almost every phone wants the ARM one,
`lumen-rxd-wallet-<version>-arm.apk`. The Intel one,
`lumen-rxd-wallet-<version>-intel.apk`, is for Chromebooks and other devices with an
Intel or AMD processor, and for emulators.

**Channel policy.** Releases here are the primary channel until the Play listing is
accepted; after that, Play becomes the primary and these APKs stop. The two cannot
be mixed on one device anyway — Play re-signs the app with a Google-held key, so
Android treats the Play build and this APK as different signers of one package.
Pick a channel and stay on it.

**Build it yourself —**

```powershell
npm run release      # web build → cap sync → two signed APKs → signatures verified
# → dist-android/lumen-rxd-wallet-<version>-arm.apk and -intel.apk

C:\Android\Sdk\platform-tools\adb.exe install -r "dist-android\lumen-rxd-wallet-<version>-arm.apk"
```


**Updating keeps your wallet, as long as the signing key does not change.**
Android identifies an app by package name *plus* signing certificate:

| Situation | Result |
| --- | --- |
| Same keystore, higher `versionCode` | Updates in place; wallet data survives |
| Different or new keystore | Must uninstall first → **local vault erased** |

So back up `android/rxd-release.jks` and `android/keystore.properties` together,
offline. Both are gitignored and must never be committed. The real backup is the
recovery phrase, not the APK. [Releasing](#releasing) covers the keytool command
and versioning. A second local copy may sit in `.signing-backup/` (also
gitignored, whole directory) so a re-clone or `git clean` does not take the only
one — but note that `git clean -xdf` deletes ignored files too, which is why an
off-repository copy is the one that actually counts.

> **The signing key has changed before:** in 1.0.13, in 1.3.0, and back to the
> 1.0.13 key in 1.4.0. Each change forced an uninstall, which erases the local vault.
> [docs/PUBLISHING.md](docs/PUBLISHING.md#1-signing-key) lists every fingerprint and
> which one is current, and explains the key rotation that lets 1.3.x installs
> update. `npm run release` refuses an APK signed with any other key.

## How it works

### Chain access

Radiant is read over **ElectrumX WebSocket** endpoints (`wss://`). `connect()`
tries the user's chosen server first, then the curated verified ones, then any
servers the user added themselves, and the sequence is budgeted: 7 s per
connection, 4 s per handshake, **20 s total**, with no attempt started while
under 3 s of budget remains. A refused connection fails in milliseconds; a
blackholed one in about 2 s.

Failures are phrased for a human — *"Couldn't reach a Radiant mainnet server. Your
connection may be down, or a firewall/VPN may be blocking it."* — and when
`navigator.onLine` is false it says *offline* instead of blaming the servers.

### Live balance updates

Only one part of this is a timer.

1. **Server push (primary).** After each scan the app subscribes
   (`blockchain.scripthash.subscribe`) to every address with history plus the next
   3 unused ones, and to each one's token script hashes, so a payment or a token
   sent to a fresh address also appears without a tap. The SDK's client keeps one
   notification handler per method, so the app installs a single handler that
   dispatches by script hash; it negotiates protocol 1.4.2, where unsubscribing
   exists.
2. **Debounce and settle window.** One payment touches several addresses (payment
   plus change), so a burst produces a single re-scan. Notifications in the first
   second after subscribing are ignored — some servers echo the current status on
   subscribe, and treating that as news would create a
   scan→resubscribe→scan loop.
3. **Backstop poll.** A 60 s scan, only while the app is visible, for a server that
   does not push or a socket that died silently.
4. **Manual.** The Refresh button, and once after sending.

Background scans are silent — no "Refreshing…" overlay — so an incoming payment
never interrupts what you were doing. Subscriptions are torn down on lock, on
server switch and on unmount, before the socket closes.

### History and confirmations

`src/lib/history.ts` builds the confirmation-annotated history using standard
ElectrumX calls only (`scripthash.get_history`, `transaction.get`,
`block.header`). Each transaction is resolved against its prevouts to get the
signed net effect — so a send is never displayed as a receive — and
`confirmations = tip − height + 1`, with 0 meaning pending. Block times are read
from the 80-byte header.

Two details here were confirmed empirically: `prevTxId` is **already in display
byte order** (reversing it, the reflex from Bitcoin work, makes every one of your
own spends look like a foreign input), and amounts are `BigInt` photons end to end.

### Explorer links

Tapping a row opens `https://radiantexplorer.com/tx/<txid>` in the system browser.
The URL is built only from a well-formed 64-hex txid, and the native `OpenUrl`
plugin accepts **https on an allowlist of explorer hosts only** — a wallet should
not be a general-purpose intent launcher.

A native plugin, rather than a plain link, because the WebView hardening described
in [Security](#security) disables scripted popups: `window.open()` would silently
do nothing, a bug that only shows up on a phone.

### USD price

The balance card shows an approximate USD value, with a *Show USD value* toggle
and the current unit price in Settings → Display.

- Source: CoinGecko `ids=radiant`, falling back to CoinPaprika. They disagree by
  ~15% because they aggregate different venues, which is exactly why the UI names
  the source instead of implying one authoritative number.
- Cached for 2 minutes; if both providers fail the cached value is shown marked
  `cached`. `fetchRxdUsd()` returns null rather than throwing — a price API being
  down must never affect the wallet.
- RXD trades in fractions of a cent, so anything below 1¢ reads `< $0.01` rather
  than a meaningless `$0.003`.
- **Privacy:** this is a request to a third party that is not an Electrum
  server. It is opt-out, sends nothing but the coin id, and is disclosed in
  `docs/privacy-policy.html`. The name lookups and the QR scanner also reach
  third parties; see [Scanning and names](#scanning-and-names). So do
  [payment notifications](#payment-notifications), once turned on.

### Scanning and names

- **Scan.** Scan in the bottom bar, and the scan button beside To in Send and token
  Send, open a full-screen scanner. An address, a `.rxd` name or a `radiant:` link fills the Send form,
  and a link's amount fills Amount. On a token's own page, Scan in the bar opens that token's
  Send, unless the link asks for an amount, which is in RXD. Other codes (a Bitcoin address, a web link)
  are refused with a reason and scanning goes on. Nothing is sent without the
  usual review step and confirmation. The camera permission is asked the first
  time you tap Scan; pasting an address works without it.
- **Google's reader.** The scanner is Google ML Kit, bundled in the app, and it
  reads the code on the phone. By Google's published disclosure (14 May 2025) the
  library sends Google the device make, model and Android version, the app's name
  and version, a per-installation identifier, performance figures, API
  configuration, event types and error codes. That page does not list camera
  images or scanned contents, and documents no way to turn this off. Lumen cannot
  switch it off. In a test with the scanner open, the library tried to upload
  usage events to `firebaselogging.googleapis.com` (host names, times and sizes
  were all that was captured). We did not measure what it does if the scanner is
  never opened. In the 1.6 pre-release build the ARM APK is about 12.8 MB, up from 2.2 MB.
- **Names.** Entering or scanning a name ending `.rxd` asks `rxdexplorer.com` and
  `radiantcore.org` which address it points to. Each sees the name and the phone's
  IP address, and nothing else. If both agree, the name is paid like an address.
  If only one answers, the app warns and asks you to confirm the address. If they
  disagree, it refuses. The address is always shown in full, and the name is
  looked up again when you tap Review. Lookups can be switched off in Settings →
  Names; then you paste an address. This is a check against a second operator,
  not a proof on the chain.
- **Your own names.** "Show my names" (Settings → Names) is on by default while the
  wallet uses the default server, and off until you turn it on while it uses
  another operator's. Once you choose, your choice applies on every server. If the server
  you chose cannot be reached and the wallet connects to the default server by itself,
  "Show my names" is on for that session unless you had turned it off; that server has
  already seen the wallet's addresses by then. It works only
  while name lookups are also on (Settings → Names, button "Turn off name
  lookups"). With both on, after unlocking, the wallet sends its used addresses and
  its current receive address, at most 100, to `rxdexplorer.com` in one or more
  request bodies, not in the web address, so that server sees those addresses
  together. It is also the default server, which already sees them; if you use a
  different server and turn this on, this is new. The wallet checks again after it refreshes, at
  most once every 10 minutes unless its addresses changed or the phone's clock was set back (a failed check may be
  tried again after a minute). Each name that server reports is then looked up at
  `rxdexplorer.com` and `radiantcore.org` by name only; for names,
  `radiantcore.org` is never sent an address. Both servers see which names your
  phone asks about. Because a name's holder and paying address are public, both can
  work out those addresses. Both see the phone's IP address. A
  name is shown as a way to be paid only when both agree that this wallet holds it
  and that it pays an address in this wallet. A name the wallet holds that pays an
  address outside it is shown on Receive with a note saying so. Home shows only how
  many names pay the wallet, never a name, because anyone can send a name to it.
  Names last confirmed more than 60 minutes ago are not shown. The list is kept in
  memory while the wallet is unlocked, dropped on lock and not stored; only the
  setting is. To turn it off, tap "Hide my names" in Settings → Names. Lumen
  cannot register, renew, re-point or transfer names.

### Payment notifications

A switch in Settings → Notifications, off until you tap "Turn on payment
notifications". With it on, the phone shows "New activity in your wallet" when a
payment arrives while the app is closed or locked. No amount, address or name.

- **What is sent.** The phone gets a push address from Google and sends it to
  `rxdexplorer.com`, with the wallet's addresses in hashed form: every used one and
  the next few unused, at most 600 hashes. Never a key, the phrase, the passphrase
  or an address. A hash is not a secret: anyone can compute it from an address. While
  unlocked, the app sends them again when the push address or the list changes, or
  after 7 days. If you use another operator's ElectrumX server, turning this on newly
  sends your addresses to `rxdexplorer.com`.
- **What the server keeps.** The push address, the hashes, when the phone last sent
  them and, for 30 days, which transactions it has already dealt with for that phone.
  The push address and hashes stay until you turn the switch off. They are also removed
  after 45 days without the phone sending them again (it does so only while unlocked),
  or when Google reports the push address gone.
- **Google.** Firebase Cloud Messaging is in the app and gives the phone a push
  address only when the switch is turned on. Google can see that this phone runs
  Lumen with notifications on, and the time of every notification. Because the chain
  is public, the time alone can hint at which payment was yours.
- **Turning it off.** Tap "Turn off payment notifications". If the server cannot be
  reached, the app keeps trying while it is open and at later starts, and until then
  a notification can still arrive. Deleting the wallet, or blocking Lumen's
  notifications in Android's settings, for the app or for its Payments channel
  (noticed at the next unlock), turns it off too.
- **Limits.** A missing notification does not mean no payment: open the wallet to be
  sure. Phones without Google Play Services get none. An app you have force-stopped
  gets none until you open it again. At most one a minute. A wallet with more than
  about 200 used addresses is not watched on its oldest ones, and a payment it sends
  from those may notify as if it were incoming. After Google changes the push address,
  notifications pause until the next unlock. If you do not unlock Lumen for about six
  weeks, notifications stop until you do.
- **Building.** A build without `android/app/google-services.json`, from your own
  Firebase project, cannot receive notifications.

## Security

### What protects the seed

- **At rest.** AES-256-GCM under PBKDF2-SHA256 (600,000 iterations, 16-byte salt,
  12-byte IV); only ciphertext is stored. Minimum passphrase 12 characters with a
  trivially-weak check. Vaults written under the older 310k policy still open and
  are transparently re-encrypted on the next unlock, and stored KDF parameters are
  range-checked rather than trusted. After three wrong passphrases every try
  waits, from 30 s doubling to 15 min; the count is stored, so restarting the app
  does not clear it. **Settings → Security → Change passphrase** re-encrypts the vault
  under a new one.
- **Biometric unlock.** The whole secret blob is *also* encrypted by an
  AES-256-GCM key in the **AndroidKeyStore**, created with
  `setUserAuthenticationRequired(true)`,
  `setInvalidatedByBiometricEnrollment(true)` and `AUTH_BIOMETRIC_STRONG` only. The
  cipher is bound to the prompt through `CryptoObject`, so authenticating and
  decrypting cannot be separated; key material never leaves the TEE, and enrolling
  a new fingerprint invalidates it. The passphrase vault stays the source of truth
  — biometrics are an additional door, never the only one. Turning it on asks for
  the passphrase and enrols what the vault holds; deleting the wallet (in Settings
  or on the Unlock screen) or setting up a new one removes the biometric copy, and
  so does switching the address set, since the copy holds the wallet's settings too.
- **Leaving the app.** Auto-lock drops the entire session — socket closed, derived
  wallet and UTXOs released — so returning always lands on Unlock. A re-scan still
  running at that moment is dropped too, and cannot reopen the wallet. Default is
  *immediately*, which is about a third of a second after Android pauses the app;
  Settings allows a 15 s to 15 min grace period. Detection is
  redundant (Android's pause, `visibilitychange`, `pagehide`/`pageshow`, and a
  frozen-timer heartbeat) because a lock that silently stops working is a security
  failure. A lock falling due while a biometric prompt is open is deferred, never dropped.
- **Every payment.** Re-authenticated with the passphrase or a biometric, and the
  secret returned must belong to the wallet on screen, so a stale enrolment or a
  swapped vault cannot sign for a different seed. The payment's transaction ID is
  written to the app's private storage on Android, and is on disk before the payment
  is sent. Without a good answer it stays, through a lock or a restart, and the next
  review asks the server about it before anything new is built (`src/lib/unsettled.ts`).
  If the phone cannot save it, the payment still goes out, and the ID is known only
  until the app closes.
- **Screen capture.** `FLAG_SECURE` is raised app-wide by default, with a Settings
  opt-out for QR sharing; the seed screens are always protected by a ref-counted
  holder. The phrase is not shown if the flag cannot be set, leaves the screen
  before the flag drops, and cannot be selected. On Android 9 to 11, touches
  through another app's overlay are dropped while a payment or the phrase is on
  screen.
- **WebView.** Remote debugging off in the config *and* in `MainActivity` (the
  config alone is not sufficient — Capacitor applies it only at bridge creation);
  geolocation, scripted popups, multiple windows and form-data retention disabled;
  `allowBackup=false`, `usesCleartextTraffic=false`, and data-extraction rules
  that keep the vault out of device-to-device transfers. Builds carry a
  Content-Security-Policy (`vite.config.ts`): scripts, styles and fonts from the
  app only, connections to `wss:` servers and the two price APIs, no `eval`.
  Navigation away from the app is refused instead of opened as an Android intent.
- **Deleting the wallet** wipes everything the app stored: vault, biometric copy,
  preferences, server lists and the price and token caches. One exception: if
  the server has not yet been told to forget this phone and cannot be reached, the push
  address is kept until it has been told.

### Static-analysis remediation

| Finding | Status |
| --- | --- |
| HIGH-1 debuggable + WebView debugging | **Fixed** — debugging forced off natively; release builds are `debuggable=false` |
| HIGH-2 debug signing key | **Fixed** — release keystore, R8 + resource shrinking, APK Signature v2 + v3 (`CN=Birnie`). No keystore ⇒ an *unsigned* APK, never a debug-signed one |
| MEDIUM-1 weak passphrase / KDF | **Fixed** — 12-char minimum, PBKDF2 600k, vault schema v2 with transparent upgrade |
| MEDIUM-2 untrusted Electrum server | **Fixed** — header proof of work, checkpointed chain linkage and merkle proofs (`src/lib/spv.ts`), plus the bare-IP endpoint removed and `verified` gating connect order. The per-block difficulty rule is not validated; see [SPV](#spv-proving-transactions-instead-of-trusting-the-server) |
| LOW/MED-3 seed resident in heap | **Improved** — per-payment re-auth, session dropped on backgrounding |
| L1 FLAG_SECURE scope | **Fixed** — app-wide by default |
| L2 WebView surface | **Fixed** |
| L3 dev metadata in bundle | **Mitigated** — R8 strips the bytecode; the vendored `package.json` still ships (no secrets) |
| L4 trusted KDF parameters | **Fixed** — range-checked and versioned |

### SPV: proving transactions instead of trusting the server

`src/lib/spv.ts` implements the verification that MEDIUM-2 was really about:

1. **Header proof of work** — every block hash must meet the target its own `bits`
   encodes.
2. **Chain linkage from a pinned checkpoint** — `CHECKPOINT` names one block (hash
   and height) this build trusts; the server's header at that height is re-hashed and
   compared before anything else is believed, then every header up to the tip must
   name its predecessor. The tip the check runs to must be within two blocks of an
   independent operator's tip, so the server cannot stop the check early, and
   confirmations count from that checked tip. A claimed tip beyond what the time
   since the checkpoint allows is refused before a header is downloaded, headers
   are checked batch by batch as they arrive, and a later check starts from the
   tip the last one verified.
3. **Merkle inclusion** — each confirmed transaction's branch is folded and compared
   with that block's merkle root.
4. **Transaction binding** — the transaction id must equal the hash of the body the
   server returned, for the row's own transaction and for every previous transaction
   it reads. A row whose bodies do not all check out is never shown as proven.

Three constants were measured against mainnet rather than assumed, and each would
have produced a verifier that silently never fails if guessed:

| Fact | Reality |
| --- | --- |
| Block hash / proof of work | double **SHA-512/256** — double SHA-256 does *not* satisfy the target |
| Transaction id | double **SHA-256** |
| Merkle tree | double **SHA-256**, a different hash from proof of work |

Proven rows carry a **✓ proven** badge in the activity list. On Home, the words under
the line of light read `Chain verified to block N`; tapping them shows
`Chain verified to block N — 3 of 3 confirmed transactions proven`. When the chain
cannot be verified, Home and Activity say **Not verified** and why. The count distinguishes what was *checked* from what was
*proven* (the work is bounded to the newest few rows), so it never overstates. Either
way that sentence says the balance itself is not proven: it is what the server reports.
The result belongs to one session on one server, so a lock or a switch clears it.

`crossCheckTip` is the independent operator behind the tip check above, as well as a
cheap disagreement check of its own.

**What this does not do.** Radiant retargets difficulty on *every* block (398 of 400
consecutive mainnet headers carry a different `bits`), so validating the adjustment
rule needs the consensus formula, which is not implemented. Instead each header's
target must stay within `MAX_TARGET_FACTOR` (2×) of the checkpoint's. Forging blocks
from the checkpoint then costs at least half the real work over that span — not
feasible on Radiant — but it is a bound, not a proof. The trade-off runs the other
way too: a genuine hash-rate collapse could make the wallet refuse to sync until a
new checkpoint ships. That is a loud, recoverable failure rather than a silent one,
and it is why the checkpoint sits near the tip and should be refreshed each release.
Blocks older than the pinned checkpoint are not verified, and their transactions are
left unchecked rather than counted as failed proofs.

### Limitations

1. **One real send is not a track record.** Broadcast now has a genuine mainnet
   success behind it (see [Status](#status)), but a single send proves the happy path,
   not every path.
2. **SPV is bounded, not complete** — see the section above. Headers, linkage and
   merkle proofs are verified; the difficulty rule is not.
3. **Keys live in JS memory** while unlocked. The same class of exposure as any
   JavaScript wallet.
4. **Screenshot blocking is framework-enforced only**: it defeats Android captures
   and MediaProjection recordings and blanks the Recents thumbnail, but not a rooted
   device or someone photographing the screen.
5. **Change consolidates** to the first unused change-chain address rather than a
   fresh one per transaction. It is watched, so funds never strand, but it is weaker
   privacy.
6. **Gap limit 20** (`GAP_LIMIT` in `src/lib/wallet.ts`). The scan carries on while
   addresses show activity, RXD or token history, and stops with an error at 2,000
   addresses on one chain (`HARD_ADDRESS_CAP`) rather than hand out an address it
   never read. A failed request fails the scan: the last good balance stays on
   screen with the reason, instead of an empty wallet.
7. **History is capped** at the 25 most recent transactions, each costing an extra
   request per foreign input.
8. **Not audited.** Standard primitives used carefully, but no third-party review.

## Radiant specifics

Checked against the live chain, Radiant Core's constants and Photonic's production
config. Getting any of these wrong yields a wallet that derives the wrong addresses
or burns tokens.

| Parameter | Value |
| --- | --- |
| Address format | Base58 only — P2PKH `0x00` (`1…`), P2SH `0x05` (`3…`). **No SegWit, no bech32**. The wallet sends to P2PKH only and refuses `3…` addresses |
| HD path | `m/44'/512'/account'/change/index` — SLIP-0044 coin type **512** |
| Base unit | 1 RXD = **100,000,000 photons** |
| Signing | `SIGHASH_ALL \| FORKID` = `0x41` |
| Node P2P port | 7333 |

### Coin type: why the same phrase can show two wallets

A coin type is part of the derivation path, so the *same* BIP39 phrase produces a
completely different address set under `m/44'/0'` than under `m/44'/512'`. Seeds
made before Radiant's coin type existed were derived with **0**, and the SDK's
`HDWalletOptions.coinType` documents exactly that switch: *"Pass 0 only to
recover legacy wallets created before the coin-type-512 default."*

Nothing inside a phrase says which set it belongs to, so **restore asks the
chain**: it derives the first 20 addresses of *both* chains for coin type 512 and
for coin type 0 — 80 `getHistory` calls in total — and keeps whichever set has
activity. Change addresses are included deliberately: a wallet that has only ever
*sent* keeps its remaining funds on `…/1/i`, so probing only `…/0/i` would call a
funded seed empty. If neither set shows activity, or the server does not answer
every request within 15 s, restore stays on `m/44'/512'` and says so instead of
guessing silently.

Restore also takes a **BIP39 passphrase** (the "25th word") and an **account**
other than 0, for phrases set up that way elsewhere. Both are stored in the
vault, used by the probe and every later unlock, and shown with the phrase in
Settings → Security → Show recovery phrase.

A restore can still land on the wrong set — offline, or a wallet funded after the
restore — so **Settings → Wallet → Switch address set** re-derives the same
phrase under the other coin type. It asks for the passphrase (the vault is
re-encrypted with the new value) and rescans; it signs, sends and moves nothing.
Funds on the other set stay exactly where they are and reappear when you switch
back.

The chosen coin type is stored in the vault as `coinType` (`0` only for the old
scheme; absent means 512), so every later unlock derives identically. Re-detecting
on each launch would silently empty the wallet whenever a probe failed.

### Refs: where a naive wallet burns tokens

A UTXO holding a Glyph FT/NFT carries an `OP_PUSHINPUTREF`-family opcode
(`0xD0–0xD8`) *inside its output script*. It looks like ordinary spendable value, so
a value-based coin selector will spend it as fee funding and **destroy the token**.
Every funding path here goes through the SDK's `selectRxdFunding`, which screens
candidates by both indexer-reported refs and a local opcode scan, and throws
`TokenBurnGuardError` rather than risk it. Note that a ref is not a trailing
output — a plain P2PKH payment has none.

### Signing order

`buildTx` selects the signing key by **input index**, not by matching the address.
Spending inputs from several addresses therefore requires the WIF array to stay
exactly parallel to the inputs array, or you produce valid-looking transactions with
invalid signatures. `buildPayment` builds both in one pass so they cannot drift, and
`scripts/check-multisign.mjs` proves it against the real signer.

### Servers

Last live probe **2026-11-08** (`npm run probe`):

| Endpoint | Status |
| --- | --- |
| `rxdexplorer.com:443` | ✅ live, 315 ms — **the default a fresh install connects to** |
| `electrumx.radiant4people.com:50022` | ❌ 2026-12-20: its certificate names `electrumx2.radiant4people.com` only, so it cannot be reached; unverified, not tried automatically |
| `electrumx2.radiant4people.com:50022` | ✅ live, 751 ms |
| `electrumx.radiantcore.org:443` | ✅ live, 401 ms |

Three are verified and in the automatic connect order, and three distinct
operators (`rxdexplorer.com`, `radiant4people.com`, `radiantcore.org`) keep the tip
cross-check meaningful. `npm run probe` checks certificates, as the app does. `rxdexplorer.com` sits first in
`SERVERS.mainnet` because it is the default: 315 ms as `ElectrumX 1.4.1`, tip
480,110, a valid Let's Encrypt certificate whose `genesis_hash` matched the
pinned one exactly.

**The default is the maintainer's own server.** `rxdexplorer.com` is run by the
author of this wallet, which is a deliberate choice (it is the fastest endpoint
here and it is ours to keep honest) but it is worth stating plainly: a fresh
install hands its address cluster, and its IP, to the project's own box. The tip
cross-check compares it against `radiant4people.com` and `radiantcore.org`, two
operators the maintainer has no part in, so quorum still means something. If you
would rather trust nothing connected to this project, tap **Use** on either of
those in Settings → Network; the choice is remembered, and the tip
cross-check then asks only the other operator, never `rxdexplorer.com`. The
cross-check keeps one connection open per peer while the wallet is unlocked.
While the wallet uses another operator's server, "Show my names" is off until you
turn it on; once on, it sends addresses to `rxdexplorer.com` whichever server the
wallet uses. See [Scanning and names](#scanning-and-names). The same holds for
[payment notifications](#payment-notifications), which send hashed addresses there
once you turn them on.

**Removed 2026-11-06.** The three `radiant2/radiantus/radiant4.bladenet.online:50022`
hosts (all timed out on 50022) and the old `wss://radiantcore.org:50004` entry.
That host serves WebSocket on **:443** only; `:50004` has no listener at all.

**Ports are not interchangeable.** These servers expose two unrelated services.
`:50022` and `:443` are ElectrumX-over-WebSocket, which is what the SDK speaks.
`:50001`, `:50002` and `:50012` are the raw TCP line protocol, and a browser or
Capacitor WebSocket cannot speak it — the HTTP upgrade simply fails. Concretely, on
2026-11-06 `electrumx.radiantcore.org:50012` did answer `server.version` over TLS
while `:50022` was closed, and the endpoint that actually works in the app is
`wss://electrumx.radiantcore.org:443`. Never add a host just because `:50012`
answers. `rxdexplorer.com` is the same story: `:443` answers WebSocket, `:50022`
times out.

**Your own servers.** Settings → Network lets you add an endpoint and
remove any entry, built-in or your own. The rules, and why:

- Addresses are validated and normalised: `wss://` only (plain `ws://` is blocked
  as mixed content, so it could never connect), no path, no credentials, and a
  bare `host:port` is treated as `wss://host:port`. `wss://host:443` collapses to
  `wss://host`, so pasting the default port does not create a duplicate.
- **Test** runs a real `server.version` handshake against that one host and shows
  the banner and latency. A server that passed is recorded `verified` and becomes
  active immediately; one that was not tested is listed but left inactive, so a
  typo cannot silently take over the connection.
- Adding a server does not promote it above the built-in ones in the automatic
  connect order — it is a fallback until you tap **Use** on it.
- Removing a built-in server **hides** it (`rxd.wallet.hiddenServers.v1`);
  *Restore built-in* brings it back. Removing your own server deletes it.
- The last remaining server cannot be removed: a wallet with no server could never
  connect again.
- Both lists live in `localStorage`, not in the encrypted vault — a server
  address is not a secret, and switching must never ask for the passphrase.
  Everything read back is re-validated, so a hand-edited `ws://` entry cannot
  sneak in.
- A user-added host's domain counts as its operator for the tip cross-check
  (`a.example.org` and `b.example.org` are one), but the app cannot know who
  really runs it — two servers behind one administrator still prove nothing about
  each other.
- Bare IP addresses are refused: a certificate cannot prove one.

**Testnet was removed.** Every testnet endpoint is gone — `ECONNREFUSED`, or no
longer resolving — so offering the network only produced a confusing failure. The
wallet, and its address validation, are mainnet-only. The historical
`electrum.radiant.ovh` and `electrum.radiantblockchain.org` hosts no longer exist in
DNS, and `electrumx.radiant.ovh` / `electrumx.radiantexplorer.com` /
`electrumx2.radiantexplorer.com` serve no WebSocket port (refused, filtered, or a
plain HTTP 200 that never upgrades). Do not reintroduce any of them.

## Architecture

```
src/
  App.tsx           session state, routing, refresh + re-auth orchestration
  lib/
    wallet.ts       connect, BIP44 scan, UTXO fetch, send build/broadcast
    vault.ts        encrypted seed at rest (versioned KDF policy)
    biometric.ts    JS side of the Keystore plugin
    unsettled.ts    the payment that may have gone out, asked about before the next
    paymentRecordStore.ts  where its ID is kept: JS side of the PaymentRecord plugin
    history.ts      transactions, net effect, confirmation counts
    liveUpdates.ts  scripthash subscriptions, debounce, backstop poll
    servers.ts      curated endpoints, user-added/hidden stores, connect budgets,
                    auto-candidates
    price.ts        RXD/USD with cache and fallback
    explorer.ts     txid → explorer URL (validated)
    openUrl.ts      JS side of the OpenUrl plugin
    clipboard.ts    copy to the clipboard, WebView-safe fallback, reports success
    reauth.ts       per-payment confirmation
    autoLock.ts     lock policy (pure, unit-tested)
  screens/
    Onboarding.tsx  create or restore, seed backup
    Unlock.tsx      passphrase or biometric, auto-prompt on resume
    Home.tsx        balance on the line of light, latest activity
    Activity.tsx    the newest 25 transactions
    Receive.tsx     QR + address, copyable address balances
    Send.tsx        who → how much → review → confirm → broadcast
    Settings.tsx    the list of pages
    settings/       Wallet, Network, Security, Display, Notifications, Names, About
  components/
    TabBar.tsx        the bottom bar
    BeamLine.tsx      the line of light
    ActivityList.tsx  activity rows, confirmation badges, explorer links
    BrandMark.tsx     the Radiant mark, themed
  shims/            browser replacements for Node internals
android/app/src/main/java/com/rxdexplorer/lumen/
  BiometricVaultPlugin.java   AndroidKeyStore + BiometricPrompt
  ScreenSecurityPlugin.java   WindowManager FLAG_SECURE
  OpenUrlPlugin.java          allowlisted https → system browser
  PaymentRecordPlugin.java    the ID of a payment that may have gone out, on disk
  MainActivity.java           registers plugins, hardens the WebView
scripts/
  browser-path-check.ts  runtime proof: crypto, signing, history, price, live updates
  smoke-browser.mjs      loads the built bundle in headless Chrome
  build-icons.mjs        launcher icons from the vendored mark, size-asserted
  build-store-assets.mjs store graphics (see docs/PUBLISHING.md)
  release.mjs            build + sign + verify + copy to dist-android/
  probe-servers.mjs      liveness probe for every endpoint
  check-multisign.mjs    multi-address signing-order proof
  probe-tx-parse.mjs     pins down radiantjs input/output field semantics
  live-e2e.mjs           live ElectrumX read + offline tx build
```

### Why the shims exist

`radiantjs` was written for Node and reaches for Node internals. Bundling it for a
WebView is exactly where a wallet quietly breaks, so each replacement is deliberate:

| Shim | Why |
| --- | --- |
| `polyfills.ts` | Installs `Buffer`, `global` and a minimal `process` on `globalThis` **before** any library module evaluates. Without it the WebView threw `ReferenceError: Buffer is not defined` at startup and the app was a black screen. |
| `shims/crypto.ts` | `createHash` is deliberately **absent** so radiantjs picks its pure-JS hasher. `createHmac` **is** provided (over `js-sha512`) because `lib/mnemonic/pbkdf2.js` calls it unconditionally with no fallback — without it, *creating any wallet fails*. |
| `shims/assert.cjs` | Node's `assert` is externalized to an empty module, so `assert(…)` throws "not a function" during HD key building and **transaction serialisation**. Must be `.cjs` so `module.exports` is the callable. |
| `shims/ws.ts` | The SDK imports `ws` only as a Node fallback; the WebView always uses the global `WebSocket`. |
| `process.browser` define | `lib/crypto/random.js` branches on it to choose Web Crypto over `crypto.randomBytes`. Without it the CSPRNG path is dead. |

### The bug that only a real browser could catch

The first APK installed as a **black screen**: a bare `Buffer` reference that is
harmless in Node and fatal in a WebView. The whole Node-based suite passed while the
app was dead. Three things came out of it — `src/polyfills.ts` imported first in
`main.tsx`; a **startup watchdog** in `index.html` that renders the real error,
stack and WebView UA on screen instead of a silent black page; and
`npm run check:smoke`, which serves the built bundle to headless Chrome and asserts
it actually mounts. The smoke test is a CI gate and was verified to *fail* on the
broken bundle, and the APK's own packaged assets were tested the same way via
`SMOKE_DIST=<dir>`.

## Testing

```bash
npm run typecheck       # tsc --noEmit
npm run build           # bundle
npm run check:browser   # crypto, signing, history, price, live updates (Node graph)
npm run check:glyphs    # Glyph token helpers: discovery, token units, token sends
npm run check:names     # .rxd names: recipient parsing, the two lookups, the names you hold
npm run check:push      # payment notifications: what is registered with the server, and when
npm run check:ui        # navigation, line states, recent recipients, arrivals, contrast
npm run check:smoke     # load the built bundle in headless Chrome
npm run check:flows     # drive the built app in headless Chrome against a fake server
npm run check:release   # release rules: pinned signing key, versionCode, published files
npm run probe           # live liveness of every Electrum endpoint
```

`check:browser` exercises the app's real module graph and asserts a known BIP39
test-vector address, a freshly generated mnemonic, a signed transaction (sighash
`0x41`, correct pubkey, sane fee), the history engine's direction/confirmation/fee
arithmetic against synthetic transactions, the KDF migration path, the price
formatter and cache, and the live-update subscription lifecycle.

The important gate is `check:smoke` — it is the one that would have caught the black
screen, and it runs in CI on a Linux runner, not just locally.

All of these but `probe` run on every push to `main` via
`.github/workflows/android.yml`, which then builds a debug APK and uploads it as an
artifact. That APK is a debug build, whose WebView can be inspected over USB, so it
is for testing only, never for real funds.

## Releasing

```powershell
npm version patch      # 1.0.10 → 1.0.11
npm run release        # → dist-android/lumen-rxd-wallet-<version>-arm.apk and -intel.apk
```

`npm run release` builds the web assets, runs the same checks as CI, syncs Capacitor,
then produces two *signed* release APKs, runs `apksigner` to verify each, and copies
them to `dist-android/`. The ARM APK holds native code for `arm64-v8a` and
`armeabi-v7a`, the Intel APK for `x86` and `x86_64`; ML Kit's QR reader is large and
comes once per processor type, so one APK with all four would be much bigger. It
refuses to hand over an unsigned or broken artifact, one signed with any key but the
pinned one ([Signing key](docs/PUBLISHING.md#1-signing-key)), or one with native code
for any other processor type. It also needs `android/app/google-services.json`, from
a Firebase project (not committed). It also refuses to start with uncommitted changes, and
writes `<apk>.json` next to each APK recording the commit and SHA-256 of what it built.

### Publishing the release

```powershell
$env:GITHUB_TOKEN = "<token with repo scope>"
npm run publish:release
```

This creates the `v<version>` tag at the commit the APKs were built from (push it
first), creates the release, uploads both APKs as assets, and prints the download
URLs. It refuses to publish only one of the two. If `npm run bundle` has been run
too, the signed AAB is attached alongside them, so the Play upload file is in the
same place. The bundle carries all four processor types; Play gives each device
only its own. Each file must match its build record.
It is safe to re-run: an existing release is reused and an asset already attached
with the same SHA-256 is skipped. It never replaces a published file: different
bytes under a published name stop the publish, so a rebuild needs a new version.

The release body is generated from the exact bytes being uploaded — size and SHA-256
are computed from the file, never typed. To write proper notes instead, add
`docs/release-notes-<version>.md` and it is used verbatim.

Publishing straight from a release asset is deliberate: it is the only download route
that gives users a stable URL, a visible file size and a hash to check, without
needing to build anything.

`package.json` is the single source of truth for the version; Gradle reads it and
derives `versionCode` as `major*10000 + minor*100 + patch`, so it always increases
and Android never rejects the update. Minor and patch must stay at 99 or below, or
the build stops: 1.0.100 would collide with 1.1.0. The in-app About card is injected
from the same field at build time, so it cannot drift.

### Producing a signed build

One-time setup, and the key must be yours:

```bash
keytool -genkeypair -v -keystore android/rxd-release.jks \
  -alias rxd -keyalg RSA -keysize 4096 -validity 10000 \
  -dname "CN=Birnie, O=Lumen RXD Wallet, C=CA"
```

Then `android/keystore.properties`:

```properties
storeFile=rxd-release.jks
storePassword=…
keyAlias=rxd
keyPassword=…
```

`storeFile` is resolved relative to `android/`, not the repo root. Both files are
gitignored. With no keystore present, `assembleRelease` yields an **unsigned** APK
rather than silently falling back to a debug key. Which key is current, and how to
let 1.3.x installs update, is in [docs/PUBLISHING.md](docs/PUBLISHING.md#1-signing-key).

### If a release build misbehaves

Release builds are minified with WebView debugging off, so there is no console. Set
`webContentsDebuggingEnabled: true` in `capacitor.config.ts` **temporarily** and
remember `hardenWebView()` forces it off again — comment out that line too. Then
`npx cap run android` and read the error in `chrome://inspect`. Revert both before
shipping.

### Before a new release

- `npm run probe` — if the verified servers have died, fix `src/lib/servers.ts`.
  This is the only part that degrades silently.
- `npm run checkpoint` — move the SPV checkpoint near the tip: paste its output
  into `CHECKPOINT` in `src/lib/spv.ts` and `CHECKPOINT_HEADER` in
  `scripts/flow-check.mjs`.
- `npm outdated` — after any dependency bump, re-run `check:browser` and
  `check:smoke`.
- Install over the previous build and confirm `firstInstallTime` is unchanged, which
  proves the wallet survived:
  `adb shell dumpsys package com.rxdexplorer.lumen | Select-String firstInstallTime`

## Known issues and roadmap

| Item | Notes |
| --- | --- |
| More real sends | One mainnet send succeeded; widen that over time |
| SPV difficulty rule | Headers, linkage and merkle proofs are verified; the per-block DAA is the last piece |
| Glyph tokens | View + send (whole/partial) implemented and live-tested on mainnet in 1.4.0. **In-app mint UI not yet built** — mint is proven via the SDK/harness only. The fee for a token send can come from RXD on any of the wallet's addresses |
| WAVE names | Paying a `.rxd` name works (1.6), and the names your wallet holds are shown (1.7). Registering, renewing, re-pointing and transferring names, subdomains and on-chain proof come later |
| Keystore key invalidation | Survived in code, but only provable on a device that re-enrols a fingerprint |
| Play Store | Deliberately shelved — financial apps need an organisation account. See [docs/PUBLISHING.md](docs/PUBLISHING.md) |

### Design

The look (2.0, "Beam") starts from [radiantblockchain.org](https://radiantblockchain.org):
pure black `#000000` ground, cyan `#00A8E0` for actions, cream for amounts of money and
the line of light (a dark amber ink in the light theme), and Inter Variable bundled via
`@fontsource-variable/inter`, so it renders offline in the WebView. The theme follows the
phone unless Dark or Light is chosen in Settings → Display.

The mark is the official two-tone R (cyan `#30C0F0` + cream `#F0F0C0`) vendored at
`assets/brand/radiant-mark.png`. Because cream is invisible on white, the icon
generator emits a single-ink variant for light mode, and `npm run icons` measures the
ink bounding box of every output, failing if it falls outside Android's safe zone.

## Licence

**MIT** — see [LICENSE](LICENSE). Copyright (c) 2026 Birnie. Use, modify and
redistribute freely, including commercially, provided the copyright and permission
notices are retained.

Two carve-outs:

- **`assets/brand/radiant-mark.png` and icons generated from it are Apache-2.0**, not
  MIT — they come from the Radiant project. Keep their attribution.
- **Dependencies keep their own licences.** `@radiant-core/sdk`,
  `@radiant-core/radiantjs`, Capacitor and React are MIT; Inter is SIL OFL 1.1; the
  AndroidX libraries are Apache-2.0.

## Attribution

Signing, ref-safety and Glyph logic come from
[`@radiant-core/sdk`](https://github.com/Radiant-Core/radiant-sdk) and
`@radiant-core/radiantjs` (both MIT). The endpoint list is adapted from
[Photonic Wallet](https://github.com/RadiantBlockchain-Community/photonic-wallet).
This is an independent client, not affiliated with the Radiant Foundation.

Use at your own risk — this is unaudited software handling real money.

