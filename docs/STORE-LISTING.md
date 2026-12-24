# Play Store listing — copy to paste

Everything in this file goes straight into Play Console. Character limits are
Play's; the counts below are of the text as written here.

## App name (30 max)

```
Lumen RXD Wallet
```
16 characters.

## Short description (80 max)

```
Self-custody RXD wallet. Keys stay on your phone. No accounts, no ads.
```
70 characters.

## Full description (4000 max)

```
Lumen RXD Wallet is a self-custody wallet for Radiant (RXD). Your recovery phrase is created on the device, encrypted with your passphrase, and used to sign transactions locally. No server ever sees a private key.

WHAT MAKES IT DIFFERENT

• Real SPV verification. Block headers are checked from a pinned checkpoint, and the transactions in your history are proved to be inside those blocks with merkle proofs.

• Ref-safe sending. Radiant UTXOs can carry Glyph tokens. Spending one as ordinary fee funding destroys the token; this wallet screens every funding candidate so that cannot happen by accident.

• Your servers, your choice. A built-in list of ElectrumX servers, and you can add, test and remove your own.

• Restores old seeds too. Wallets made before Radiant's coin type existed derived at m/44'/0'. Restore finds that address set by itself.

WHAT YOU CAN DO

• Create a wallet (12 words) or restore 12–24 words
• Receive with a QR code; send with a review step, confirmed by passphrase or biometric
• Scan a QR code to fill in the Send form, or pay a .rxd name
• See the .rxd names your wallet holds
• Get a notification when a payment arrives (off until you turn it on)
• A line under the balance shows whether the chain is verified; tap the balance to hide it
• Dark or light theme, or follow your phone
• See balance, history and confirmation counts; view and send Glyph tokens
• Optional RXD/USD value (CoinGecko, switchable off)
• Auto-lock, screenshots blocked by default, biometric unlock backed by the Android Keystore

PRIVACY — THE HONEST VERSION

No accounts, no advertising. Your recovery phrase, keys and passphrase never leave the device. But a lightweight wallet must ask servers about the blockchain, and this is what they see:

• ElectrumX servers see your IP address and the addresses your wallet asks about. The default server, rxdexplorer.com, is run by the developer. Settings → Network lets you switch or add your own.

• The QR scanner is Google's ML Kit. It reads codes on your phone. Per Google's disclosure it sends Google device and app details, an installation identifier, performance figures and error codes; the disclosure does not list camera images or the contents of codes. In our tests it tried to upload usage events while the scanner was open. Lumen cannot switch this off. The camera is used only when you tap Scan.

• Paying a .rxd name asks rxdexplorer.com and radiantcore.org which address it points to. Both see the name and your IP address, and both must agree. Settings → Names switches lookups off.

• "Show my names" sends up to 100 of your addresses to rxdexplorer.com to find the names you hold. It is on by default only with the developer's server. Settings → Names turns it off.

• Payment notifications are off until you turn them on. Turning them on gets this phone a push address from Google and sends it to rxdexplorer.com with your wallet's addresses in hashed form, also if you use another ElectrumX server. The server keeps them until you turn notifications off, or for about six weeks without an unlock. Google can see that this phone runs Lumen with notifications on, and when each one is sent. A notification says only "New activity in your wallet". A missing notification does not mean no payment. Needs Google Play Services.

The privacy policy linked on this page has the details.

WHAT IS NOT PROVEN YET

This is unaudited software handling real money. SPV covers headers, chain linkage and merkle inclusion, but not the per-block difficulty rule. Balances come from one server, which cannot steal but can misreport; two independent operators' chain tips are cross-checked to catch gross disagreement.

Not yet: minting Glyph tokens, registering or renewing .rxd names. Mainnet only.

Requires Android 9 or later. Open source (MIT): https://github.com/birnie247/radiant-wallet-android
```
3,861 characters.

## What's new in 1.7.0 (500 max)

```
See the .rxd names your wallet holds.

• Receive lists your names, Home counts them. On the default server this sends your used addresses and current receive address to rxdexplorer.com. To stop it: Settings → Names → Hide my names. On another server it is off until you turn it on.
• Coming from 1.5: you can also scan QR codes and pay a .rxd name. Names you type or scan go to two name servers.
• The scanner is Google's ML Kit. It sends Google diagnostics that Lumen cannot switch off.
```
487 characters.

## What's new in 1.8.0 (500 max)

```
Know when you are paid.

• Payment notifications, off until you turn them on in Settings. Then rxdexplorer.com keeps a Google push address for your phone and your addresses in hashed form. Google sees when each notification is sent.
• A missing notification does not mean no payment.
• Coming from 1.5: QR scanning (Google's scanner sends Google diagnostics) and .rxd names. By default your addresses go to rxdexplorer.com to find your names. To stop: Settings → Names → Hide my names.
```
485 characters.

## What's new in 2.0.0 (500 max)

```
A new look.

• A bottom bar, and Android's Back button works.
• Your balance sits on a line of light, lit only while the chain is verified. Tap the balance to hide it.
• Send in three steps. Recent lists only payments proven in a block.
• Activity shows your newest 25 transactions.
• Choose a dark or light theme.
• One vibration when a payment arrives while the wallet is open (new permission).
```
396 characters.

## What's new in 2.0.1 (500 max)

```
A fix for .rxd names.

• Two-character names such as ai.rxd can now be paid, and your own are listed.
• A name with two hyphens in a row is refused as you type it.
• Everything else is as in 2.0.0: the new look, the bottom bar, Send in three steps.
```
248 characters.

## Data safety answers

| Question | Answer |
| --- | --- |
| Does your app collect or share user data? | **Yes** — see the next rows. Answer `No` only if the default server keeps no logs at all (see PUBLISHING.md). **Changed in 1.8:** the answer is **Yes** whatever the logs keep, because payment notifications store data on the developer's server. |
| What data | **IP address** — collected, not shared. **App activity** (blockchain addresses queried; the `.rxd` name looked up) — collected, not shared. **Changed in 1.6:** the bundled Google ML Kit scanner collects **Device or other IDs** (a per-installation identifier) and **App info and performance → Diagnostics** (device make, model and Android version, app name and version, performance figures, API configuration, event types, error codes). Mark both as collected through a third-party library. **Camera:** the app uses the camera permission to read QR codes; it collects no photos or video, so add nothing for it. No location, no contacts, no financial info. **Changed in 1.7:** with "Show my names" and name lookups (Settings → Names, button "Turn off name lookups") both on, which is the default while the wallet uses the developer's server (with another operator's server "Show my names" is off until the user turns it on), **App activity** also covers the wallet's used addresses and current receive address, at most 100, sent together to rxdexplorer.com, and the names the wallet holds, looked up by name. No new data category. **Changed in 1.8:** with payment notifications on (off by default; the user turns them on), the developer's server collects **Device or other IDs** (the push address, an identifier issued by Google) and **App activity** (hashes of the wallet's used addresses and next few unused ones, when the phone last registered, and which transactions the server has dealt with for the phone). The app includes Google's Firebase Cloud Messaging library, which gives the phone a push address only when the switch is turned on; Google can then see that this phone runs Lumen with notifications on and the time of every notification. According to Google's published data disclosure for Firebase Android SDKs (page dated 18 December 2026, read 22 December 2026), Cloud Messaging and the Firebase installations SDK it depends on also collect by default the app's version, a per-installation identifier (Google says it does not uniquely identify a user or device) and the Firebase user agent (Android version; device name, model, brand and form factor; which app installed this one; the Firebase SDKs and versions used). Whether the library sends any of this before the switch is first turned on has not been measured yet. Mark these as collected through a third-party library: **Device or other IDs** for the installation identifier and **App info and performance** for the rest; the owner confirms the categories against the Play Console wording. The same page says the data is encrypted in transit with HTTPS and is not transferred to third parties other than Google's subprocessors or on the developer's instructions. |
| Purpose | App functionality for IP address and app activity. **Changed in 1.6:** for the two ML Kit categories, pick the purposes that match Google's disclosure (diagnostics and analytics); the owner confirms this against the Play Console wording. **Changed in 1.8:** app functionality for the push address and the address hashes. |
| Shared with third parties? | Decide this one against Google's definitions. The price API (CoinGecko, falling back to CoinPaprika) receives the IP address while USD values are shown, which they are by default; "No" is accurate only with them off by default. The ElectrumX peers are services the user picks; the default endpoint is the developer's own. **Changed in 1.6:** the name lookups send the name and IP address to rxdexplorer.com and radiantcore.org, and Google's ML Kit library sends the data above to Google. Whether the ML Kit data counts as "shared" under Google's definitions is the owner's call; the app's own code cannot stop it either way. **Changed in 1.7:** "Show my names" sends those addresses and the IP address to rxdexplorer.com (the developer's own), also when the user uses another operator's server and has turned it on, and sends the names found and the IP address to rxdexplorer.com and radiantcore.org. radiantcore.org is not sent an address for this. Both servers see which names your phone asks about. Because a name's holder and paying address are public, both can work out those addresses. **Changed in 1.8:** with payment notifications on, the developer's server sends the push address to Google, to check it and to have each notification delivered. Whether that counts as "shared" under Google's definitions is the owner's call. |
| Processed ephemerally? | Yes **only** if the server keeps no persistent logs. Otherwise say no and pick a retention period. **Changed in 1.6:** the ML Kit data is stored by Google, so it is not ephemeral; answer no for those two categories. **Changed in 1.8:** no for payment notifications: the server keeps the push address and hashes until the user turns them off (or 45 days without the phone registering), and the transactions it dealt with for 30 days. |
| Encrypted in transit? | Yes — every connection is wss:// or https:// with a verified TLS certificate. Google documents that ML Kit sends over HTTPS. |
| Can users request deletion? | No accounts exist and, unless the user turns on payment notifications, nothing is stored per user by the app; state that in the free-text box. The identifier ML Kit uses is per installation: uninstalling the app removes it from the phone. (That last sentence is not something we tested; check it before using it.) **Changed in 1.8:** with payment notifications on, the developer's server keeps data per phone. Turning the switch off (Settings → Notifications, button "Turn off payment notifications") or deleting the wallet removes it once the app has told the server; so does 45 days without the phone registering. |

## App content

- **Financial features** → crypto wallet / self-custody.
- **Ads** → no.
- **App access** → all functionality available without login. Reviewer note:
  *"No account needed. Tap 'Create a new wallet', write down the 12 words, choose any
  12+ character passphrase. No funds are required to review the app. Settings →
  Network shows the server list."*
- **Content rating** → IARC questionnaire; expect Everyone / PEGI 3 (no violence, no
  user-generated content, no ads).
- **Target audience** → 18+ (financial app).
- **News app** → no.

## Graphics and screenshots

| Asset | File | Status |
| --- | --- | --- |
| App icon 512×512 | `play/store/icon-512.png` | ✔ regenerated |
| Feature graphic 1024×500 | `play/store/feature-graphic-1024x500.png` | ✔ regenerated with the Lumen name |
| Phone screenshots (2–8) | capture from a device | needed |

Capture with **Settings → Security → Allow screenshots (QR sharing)** on, otherwise
`FLAG_SECURE` gives you black rectangles. Suggested set and captions:

1. Welcome — *"Self-custody RXD. Your keys never leave the phone."*
2. Seed backup — *"12 words, written down once, encrypted on device."*
3. Home — *"Balance, recent activity, live updates."*
4. Receive — *"QR and address, ready to share."*
5. Send review — *"Every payment confirmed twice: review, then biometric or passphrase."*
6. Settings → Network — *"Choose, add or remove your own server."*

## Contact and category

- **Contact email:** `birnie@915mhz.ca`
- **Category:** Finance · **Tags:** crypto wallet, self-custody
- **Privacy policy URL:** after hosting `docs/privacy-policy.html` (GitHub Pages or
  `rxdexplorer.com`), e.g.
  `https://birnie247.github.io/radiant-wallet-android/privacy-policy.html`
- **Website:** https://github.com/birnie247/radiant-wallet-android

## Channel policy (for the README, not Play)

Releases on GitHub are the primary channel until Play accepts the listing; after
that Play is primary and the APK releases stop. Play re-signs the bundle with a
Google-held key, so a Play install and a sideloaded APK are different signers of
the same package — a user cannot move between them without uninstalling, which
erases the local vault.
