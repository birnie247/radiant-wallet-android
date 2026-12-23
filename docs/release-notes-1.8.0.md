**Lumen RXD Wallet 1.8.0**: get a notification when a payment arrives. It is off until you turn it on. Read **Privacy** below before you do.

## New

- **Payment notifications.** With the switch on, your phone shows "New activity in your wallet" when RXD or a token arrives, also while Lumen is closed or locked. No amount, address or name. Tapping it opens the app, which asks you to unlock as usual.
- **Incoming only.** Your own sends stay silent (see Known limits).

## The switch

It is in Settings, under Notifications. The button reads **Turn on payment notifications**. Android 13 and later then ask for permission to show notifications. To turn it off, tap **Turn off payment notifications**. Deleting the wallet turns it off too, and so does blocking Lumen's notifications in Android's settings, for the app or for its Payments channel, which the app notices at your next unlock.

A missing notification does not mean no payment: open the wallet to be sure.

## Privacy

With the switch never turned on, nothing is sent for this feature. With it on:

- **What is sent.** Your phone gets a push address from Google and sends it to `rxdexplorer.com` with your wallet's addresses in hashed form: every used address and the next few unused. It never sends a key, your recovery phrase, your passphrase or an address. A hash is not a secret: anyone can compute it from an address.
- **If you chose another server.** `rxdexplorer.com` is also the wallet's default server, which already sees the wallet's addresses. If the wallet uses another operator's server, turning this on newly sends your addresses to `rxdexplorer.com`.
- **What is kept.** The server keeps the push address, the hashes and when your phone last sent them, until you turn the switch off. It removes them after 45 days if your phone stops checking in (it does so only while the wallet is unlocked), and when Google reports the push address gone. It also keeps, for 30 days, which transactions it has dealt with for your phone.
- **Google.** Google's messaging library (Firebase Cloud Messaging) is now in the app. It gives your phone a push address only when you turn the switch on. Google can see that this phone runs Lumen with notifications on, and the time of every notification. Because the chain is public, the time alone can hint at which payment was yours.
- **What Google's library collects.** According to Google's published data disclosure for its Firebase libraries (page dated 18 December 2026, read on 22 December 2026), the messaging library and the installations service it relies on collect by default the app's version, an identifier for this installation (which Google says does not single out a person or a device), the Android version, the phone's name, model, brand and type, which app installed Lumen, and which Firebase libraries and versions are in it. Whether the library sends any of this before the switch is first turned on has not been measured yet.

The store listing and both copies of the privacy policy describe this too.

## Not in 1.8

- Amounts, sender names or token names in a notification.
- A second notification when a payment confirms.
- Notifications on phones without Google Play Services.

## Known limits

- An app you have force-stopped gets no notification until you open it again.
- A wallet with more than about 200 used addresses is not watched on its oldest ones, and a payment it sends from those may notify as if it were incoming.
- After Google changes the push address, notifications pause until the next unlock.
- At most one notification a minute.
- If you do not unlock Lumen for about six weeks, notifications stop until you do.
- If the server cannot be reached when you turn the switch off, a notification can still arrive until the app has told it.

## Tested, and not tested

- **Tested:** automated checks with simulated servers.
- **Tested live, on an emulator:** a test build registered with the live servers using a real push address from Google, was shown a notification for a real payment on the chain, and was removed from the server when notifications were turned off. Payments an address sent back to itself brought no notification. A made-up push address was refused.
- **Tested, updating:** the signed 1.8.0 was installed over 1.5.0 on an emulator. The wallet unlocked with the same passphrase and showed the same address, and that build then registered for notifications with the live server and was removed again.
- **Not tested:** a physical phone, a phone in battery-saving sleep, and tapping the notification.
- **Not tested:** a payment to the test wallet itself. The test used busy addresses on the chain, added to the test phone's list on the server, so that no RXD had to be sent.

## Also

What 1.6.0 added (QR scanning, paying a `.rxd` name) and 1.7.0 added (the names your wallet holds) is described in their own notes: [1.6.0](https://github.com/birnie247/radiant-wallet-android/blob/main/docs/release-notes-1.6.0.md) and [1.7.0](https://github.com/birnie247/radiant-wallet-android/blob/main/docs/release-notes-1.7.0.md). If you are coming from 1.5.0, read the Privacy part of the 1.7.0 notes too.

## Install

Download the APK for your device below and tap it. Almost every phone wants the ARM one; the Intel one is for Chromebooks and other Intel or AMD devices, and for emulators.

It is signed with the same key as 1.4.0 and 1.5.0 (`226f0d84…725a7d`), so it installs straight over them and your wallet stays.

On **1.3.0, 1.3.1 or the first 1.4.0 upload** (key `84f7a01f…f1075e56`), Android refuses the update. Have your recovery phrase in hand, uninstall (this erases the wallet on the phone), install 1.8.0 and restore.

Requires **Android 9+** (minSdk 28). Notifications also need Google Play Services.

## Verify what you downloaded

| | ARM | Intel |
| --- | --- | --- |
| File | `lumen-rxd-wallet-1.8.0-arm.apk` | `lumen-rxd-wallet-1.8.0-intel.apk` |
| Size | 13,332,296 bytes (12.71 MB) | 17,216,718 bytes (16.42 MB) |
| SHA-256 | `8df9d1cc2332e6a37e942ab04f14c71d2fccc9362ba9d1d5f11115a18f2f68ab` | `2e209bd33d72e83330b666f0f920caa58cc44f9f7e90cee44f35488588f6d3d1` |
| Processor types | `arm64-v8a`, `armeabi-v7a` | `x86`, `x86_64` |

Both: versionName / Code 1.8.0 / 10800, package `com.rxdexplorer.lumen`, signed by `CN=Birnie, O=Radiant Wallet, C=CA`, certificate SHA-256 `226f0d84348ee46a80d5bb919fa3564e00222785071565584028d6206d725a7d` (same as 1.5.0), APK Signature **v3**.

```bash
sha256sum lumen-rxd-wallet-1.8.0-arm.apk
apksigner verify --print-certs lumen-rxd-wallet-1.8.0-arm.apk
```

## Play Store

`lumen-rxd-wallet-1.8.0.aab` is attached for Play Console upload: 13,912,781 bytes (13.27 MB), SHA-256 `99068104c2076337f997685c2ba645951029149419b15a2d339480a03222836c`, versionCode 10800, upload key `226f0d84…725a7d` (Play re-signs with its app-signing key).

## Source

Built from tag [`v1.8.0`](https://github.com/birnie247/radiant-wallet-android/tree/v1.8.0). MIT licensed, with the Radiant artwork under Apache-2.0.

Unaudited software handling real money. Mainnet only. Start small.
