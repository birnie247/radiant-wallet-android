**Lumen RXD Wallet 2.0.0**: a new look, and a way around it that stays put. The balance sits on a line of light that is lit only while the chain is verified. How keys are kept, how payments are signed and what is sent to any server have not changed.

## New

- **A bar at the bottom:** Home, Tokens, Scan, Activity and Settings. Scan is left out on a device that cannot scan, and the bar is hidden while you set up, unlock or send. On a token's own page, Scan opens Send for that token when the code is an address or a name; a code that asks for an amount means RXD and opens Send RXD.
- **Android's Back button works.** It closes what is on top (a sheet, the scanner, a setup step), then goes back one screen, and on Home puts the app away. It does nothing while a payment is being confirmed or the app is busy.
- **Home** is built around the balance. The words under the line say where the chain check stands, for example **Chain verified to block** and the number, or **Checking the chain…**. Tap them for the details and **Refresh**. The line is lit only while the chain is verified, no proof has failed, the servers agree and the last refresh worked; otherwise the reason is written on Home and on Activity. The light is about the chain: the balance is what the server reports, and the details say so.
- **Tap the balance to hide it.** The balance and the amounts on Home and Activity show as dots until you tap again. So do the balance on the Wallet page in Settings and the amounts under **Funds by address** on Receive, and Home does not say that a wallet is empty. Send, its review and Tokens still show their figures. The same switch is in Settings, under Display: **Hide balance**.
- **Activity** has its own tab, with the same warnings as Home above the rows. A payment you sent is now titled with the address paid, shortened. A token transfer is still titled **Sent**.
- **Sending takes three steps,** for RXD and for tokens: **Who**, **How much**, **Review**. The review shows what it showed before and asks for the same confirmation.
- **Settings** is seven pages: Wallet, Network, Security, Display, Notifications, Names and About. **Funds by address** has moved to Receive.
- **Theme:** **System**, **Dark** or **Light**, in Settings under Display.
- **When a payment arrives** while the wallet is open, the phone vibrates once, and on Home the line pulses once. With Android's animations removed, it does neither.
- New colours, text sizes and drawn icons.

## Good to know

- **Recent** in Send lists up to five addresses you paid, and only from payments your phone has proven in a block. A payment still pending, or too old to be among those proven, is not listed, so the list is often short or not there at all. Nothing extra is stored for it.
- **Activity shows your newest 25 transactions.** When there are more, it says so.
- A theme you choose, and whether the balance is hidden, are remembered on this phone. Deleting the wallet removes both.
- The transaction ID of a payment is kept on this phone from just before it is sent until the server accepts it, or longer if its outcome is not known (see Fixed). Deleting the wallet removes it.
- **A new permission:** vibrate (`VIBRATE`). Android grants it without asking.
- Nothing new is sent anywhere.

## Fixed

- A passphrase typed on a token review is now cleared when you leave the review.
- **The wallet locks as you leave the app,** about a third of a second after Android pauses it. Before, it locked about a second after you left. If you allow some time before locking, in Settings under Security, that time still applies.
- **A payment that may have gone out is remembered.** When the server gave no good answer, or the wallet locked or closed before the answer came, the phone keeps that payment's transaction ID through a lock and a restart. The ID is written to the app's private storage and is on disk before the payment is sent, so closing or killing the app right after does not lose it. If the phone cannot save it, for example because its storage is full, the payment still goes out and the ID is known only until the app closes. The next review, for RXD or for a token, asks the server about it before anything new is built. It is forgotten only once the wallet has shown you that it went out, or the server says it has never seen it. You can leave Send while the wallet asks: the next review asks again.
- An amount emptied or changed while a token's review is being prepared is checked again before the review opens.
- A token that has left the wallet is stopped before the review, after the wallet has asked about an earlier transfer that may have gone out.
- When the explorer link after a token transfer cannot be opened, the wallet says so.
- When a payment proof fails, the details say that first, before what was verified. The verified block and the chain tip are written with separators there too.
- When your confirmed payments are too old to be checked on the phone, the details say so.
- When your activity could not be loaded in full and there is nothing to show, Home and Activity say that it could not be loaded, instead of **No transactions yet**.
- After a refresh that failed, the wallet no longer says that it is still checking the chain, or that the activity shown is from a reload that worked.
- A scan started on a page of Settings comes back to that page.
- **Reveal** for the recovery phrase shows that it is working, and cannot be pressed twice.
- Buttons and fields that are off look off, and a text field in use has one clear outline.
- A sheet takes the focus when it opens, and gives it back when it closes.
- The app starts on the background colour of the theme you last used.
- Closing the recovery phrase sheet at the wrong moment can no longer leave the phrase showable without the passphrase.

## Tested, and not tested

- **Tested by automated checks,** with simulated servers: type check, build, the module checks, the release rules, the start-up smoke test and 1,427 app flow checks, all passing. All of them ran after the last change to the app's code.
- **Tested on an Android emulator** (API 37, a test build under a separate app id, a throwaway wallet restored from the public BIP39 test phrase, nothing sent):
  - Android Back from every screen, from sheets and from the setup steps, and Back on Home putting the app away.
  - The bar on every tab, and its absence on Send, setup and unlock.
  - Home with the lit line, the sheet behind its words, and hiding the balance on Home and Activity.
  - Send through its three steps up to, not past, the confirmation, with Back keeping what was typed. Token sending the same way.
  - The seven Settings pages.
  - The Dark choice on a light-themed phone and the Light choice, each with readable system bars, the Dark choice kept across a restart.
  - The scanner opened from the bar, with its camera preview and with readable system bars over it.
  - An upgrade in place from a test build of the released 1.8.0: the same passphrase unlocked the wallet, and the settings changed in 1.8.0 (auto-lock, screenshots, the USD value, name look-ups) were kept. An earlier upgrade over a 2.0 test build kept the wallet too.
  - In the final build: the words under the lit line, the hidden balance on the Wallet page and under Funds by address on Receive, and the taller small buttons on Send.
  - Locking as the app is left, with times taken from Android's own event log: on "Immediately", away for 0.4 seconds locked and away for 0.3 seconds did not; on "After 15 seconds", away for 5 seconds stayed open and away for 20 seconds locked. Starting the app again while it was already open did not lock it.
  - The camera permission prompt left open for 10 seconds on "Immediately" and for 27 seconds on "After 15 seconds": the scanner opened and the wallet stayed open.
  - A cold start, recorded: with Dark chosen on a light-themed phone, and with Light, nothing of the wrong colour showed between Android's own start screen and the first page. The build before this fix showed black for a moment under Light.
  - The sheet behind the line's words, opened and closed by touch, with its sentence for a wallet whose payments are all too old to check.
  - The payment record's storage, in a test build whose page a test script could reach: a record written and the app force-stopped 45 to 132 milliseconds later was still there after a restart, eight times out of eight, and once more in a minified build made the way a release is. The same test on the web page's own storage, where the record was first kept, lost the value five times out of five. Removing one record left another in place, deleting emptied the file, and a value of the wrong kind planted in the file was read as no record without a crash.
  - The last build installed over the earlier test build: the wallet was kept, the passphrase unlocked it, and it locked on leaving as before.
- **Tested with the signed files:** the Intel APK of this release installed over the released 1.8.0 on the emulator, with the throwaway wallet restored in 1.8.0 first. The same passphrase unlocked it, the wallet was kept, Send went through its three steps to the review (not past it), and the wallet locked on leaving the app. The release script ran every check again before it signed, the 1,427 flow checks included.
- **Not tested:** a physical phone; a fingerprint, including the unlock prompt after leaving the app and the prompt on Confirm (the automated checks cover both with a simulated fingerprint); the warnings on the Activity tab and the question about an earlier payment, on a device (neither can be brought about against a live server; the automated checks cover both); a payment record through a real lost answer; the vibration and the pulse on a device (they need a real incoming payment); a real payment or token transfer; scanning a real code, from the bar or from a token's page; the Light choice on a dark-themed phone on a device (Android's own start screen follows the phone's theme, not the app's); the notification permission prompt; a screen reader; Android 14 or older; name look-ups on a device.

## Also

Payment notifications, added in 1.8.0, are unchanged. If you are coming from an earlier version, read the Privacy part of the [1.8.0](https://github.com/birnie247/radiant-wallet-android/blob/main/docs/release-notes-1.8.0.md) notes, and coming from 1.5.0, of the [1.7.0](https://github.com/birnie247/radiant-wallet-android/blob/main/docs/release-notes-1.7.0.md) notes too.

## Install

Download the APK for your device below and tap it. Almost every phone wants the ARM one; the Intel one is for Chromebooks and other Intel or AMD devices, and for emulators.

It is signed with the same key as 1.4.0 and every release since (`226f0d84…725a7d`), so it installs straight over them and your wallet stays.

On **1.3.0, 1.3.1 or the first 1.4.0 upload** (key `84f7a01f…f1075e56`), Android refuses the update. Have your recovery phrase in hand, uninstall (this erases the wallet on the phone), install 2.0.0 and restore.

Requires **Android 9+** (minSdk 28). Notifications also need Google Play Services.

## Verify what you downloaded

| | ARM | Intel |
| --- | --- | --- |
| File | `lumen-rxd-wallet-2.0.0-arm.apk` | `lumen-rxd-wallet-2.0.0-intel.apk` |
| Size | 13,357,762 bytes (12.74 MB) | 17,242,173 bytes (16.44 MB) |
| SHA-256 | `0ab461646cc5771711ab932a37b439db0c912f2d6adc33e6021baa0f78865a85` | `4662707ae16eee29628ee8f9d540fa0ada266cd16d9f93ded95b0e2d8b98a293` |
| Processor types | `arm64-v8a`, `armeabi-v7a` | `x86`, `x86_64` |

Both: versionName / Code 2.0.0 / 20000, package `com.rxdexplorer.lumen`, signed by `CN=Birnie, O=Radiant Wallet, C=CA`, certificate SHA-256 `226f0d84348ee46a80d5bb919fa3564e00222785071565584028d6206d725a7d` (same as 1.8.0), APK Signature **v3**.

```bash
sha256sum lumen-rxd-wallet-2.0.0-arm.apk
apksigner verify --print-certs lumen-rxd-wallet-2.0.0-arm.apk
```

## Play Store

`lumen-rxd-wallet-2.0.0.aab` is attached for Play Console upload: 13,929,506 bytes (13.28 MB), SHA-256 `291a6cfb1aaa8b09852e3972a320be39debcdf0ab34ac94218908aabea7dc88f`, versionCode 20000, upload key `226f0d84…725a7d` (Play re-signs with its app-signing key).

## Source

Built from tag [`v2.0.0`](https://github.com/birnie247/radiant-wallet-android/tree/v2.0.0). MIT licensed, with the Radiant artwork under Apache-2.0.

Unaudited software handling real money. Mainnet only. Start small.
