**Lumen RXD Wallet 1.6.0**: scan a QR code, and pay a `.rxd` name. Both change what the app tells the outside world. Read **Privacy** below before you update.

## New

- **Scan a QR code.** There is a Scan button on Home, on Send and on token Send. A scanned address, `.rxd` name or `radiant:` payment link fills the Send form. A link's amount fills the Amount field on Send. On token Send the amount is in RXD, so it is not used, and the app says so. Codes that are not Radiant (a Bitcoin or Ethereum address, a web link) are refused with a reason, and scanning continues.
- **Pay a `.rxd` name.** Type or scan a name such as `alice.rxd` and the app finds the address. It asks two servers, `rxdexplorer.com` and `radiantcore.org`:
  - If both give the same address, the name is paid like any address.
  - If only one answers, the app warns you and asks you to confirm the address.
  - If they disagree, the app refuses to pay by name.
  - The address is always shown in full. The name is looked up again when you tap Review, and if the answer changed, the review does not open.
- **Same safeguards as before.** Nothing is sent without the review sheet and your biometric or passphrase.
- **Camera permission.** Android asks the first time you tap Scan. The app works without it, and you can still paste an address. Lumen records and saves nothing from the camera.
- **The camera prompt does not lock the wallet.** While Android's camera permission prompt is open, the wallet stays unlocked, for at most 60 seconds.

## Privacy

1.5.0 said: no backend, no analytics, no accounts. That is still true of Lumen's own code. It is no longer the whole story.

- **The scanner is Google's.** It is Google ML Kit, built into the app. It reads the code on your phone, and Google describes it as an on-device feature. According to Google's data disclosure (page dated 14 May 2025), the library sends Google, over HTTPS: the device make, model and Android version; the app's name and version; an identifier for this installation; performance figures; API configuration; event types; and error codes. That page does not list camera images or the contents of scanned codes. It documents no way for an app to turn this off, and Lumen cannot turn it off.
- **What we saw in testing.** With the scanner open, the library stored usage events and tried to upload them to `firebaselogging.googleapis.com` about 40 seconds later, and again from two background jobs it schedules (one after about 90 seconds, one daily). On our test network these uploads did not complete; on an ordinary network they would. We saw host names, times and sizes, never content. Before the scanner was opened, we saw no connection to that host in two minutes on the Home screen. We did not measure whether the library sends anything if you never open the scanner.
- **Name lookups.** Each of the two name servers sees the name you look up and your phone's IP address. Nothing else about your wallet is sent with the lookup. Lookups happen only when you enter a name. To stop them, turn them off in Settings → Names. Then names are not looked up, and you paste an address instead.
- **Unchanged:** the default ElectrumX server, the second operator used for the chain-tip cross-check, and the price service, as in 1.5.0.

The store listing and both copies of the privacy policy say the same.

## Size

The scanner makes the app much bigger. Almost all of the growth is Google's native barcode reader, which comes in one copy per processor type. So 1.6.0 comes as two APKs, each with two processor types:

- `lumen-rxd-wallet-1.6.0-arm.apk` for ARM (`arm64-v8a`, `armeabi-v7a`). Almost every phone wants this one.
- `lumen-rxd-wallet-1.6.0-intel.apk` for Intel and AMD (`x86`, `x86_64`): some Chromebooks, other devices with those processors, and emulators.

The Play bundle carries all four processor types. Google Play gives each device only its own.

These figures are from unsigned pre-release builds, so the signed files will differ slightly. **Owner: replace them with the signed figures at release.**

| | 1.5.0 | 1.6.0 pre-release, unsigned |
| --- | --- | --- |
| ARM APK | 2,215,690 bytes (about 2.2 MB; one APK for every device) | 12,833,157 bytes (about 12.8 MB) |
| Intel APK | the same APK | 16,717,584 bytes (about 16.7 MB) |
| App bundle | 2,147,747 bytes (about 2.1 MB) | 13,358,161 bytes (about 13.4 MB) |

An install from Google Play on a 64-bit ARM phone is estimated at about 5 MB. That is an estimate from the bundle's contents, not a measured figure.

## Not in 1.6

- Showing your own `.rxd` names, and registering names. Both come in later releases.
- Subdomain names such as `mail.alice.rxd`.
- Proof of a name on the chain. The lookups are checked against a second operator, not proven on chain. On-chain proof is planned.
- Scanning from a saved image.

## Known limits

- The hardware Back button still leaves the app, as on every screen. That closes the scanner and locks the wallet.
- On a phone whose only flash is on the front camera, the Torch button does nothing.
- A `radiant:` link typed by hand, rather than pasted or scanned, loses its amount.

## Not yet verified

- Reading a real QR code through a camera. This has not been tested yet. On an emulator we tried the permission prompt, the camera picture, the scanner screen, Close, Back, Home and the auto-lock. The codes there came from a test stand-in, not a camera.
- Scanning on a phone without Google Play Services. Not tested.

## Install

Download the APK for your device below and tap it. Almost every phone wants the ARM one; the Intel one is for Chromebooks and other Intel or AMD devices, and for emulators.

**Owner: fill in at release** (for both APKs: file name, size, SHA-256; and the signing key, as in the 1.5.0 notes).

Requires **Android 9+** (minSdk 28).

## Honest status

Unaudited software handling real money. Mainnet only. Start small.

- **Balances** still come from a single server, which cannot steal but can misreport them.
- **SPV** covers headers, checkpointed linkage and merkle inclusion, but not the per-block difficulty rule.
- **Not implemented:** in-app Glyph mint and push notifications.
