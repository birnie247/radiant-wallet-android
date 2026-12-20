**Lumen RXD Wallet 1.5.0**: a security and reliability release. A full code and security review of 1.4.0 (2026-12-19) found bugs in payments, tokens, locking, screen protection and the chain check. This release fixes them, adds four features the review asked for, and moves to Capacitor 8.7.1.

> **Update if you send RXD.** In 1.4.0 and earlier:
>
> - sending to an address starting with `3` destroyed the money;
> - typing `0,5` sent 5 RXD;
> - the Fast and Priority fees and Max never worked.

## New

- **Change passphrase.** Settings → *Change passphrase…* re-encrypts the wallet on this device under a new passphrase. Your recovery phrase, addresses and fingerprint unlock stay the same.
- **Restore with a BIP39 passphrase and account.** The restore screen has a *BIP39 passphrase or account…* option. Wallets made with either used to look empty.
- **Backup check.** Creating a wallet asks for 3 words of the new recovery phrase, at random positions, before it is saved. Going back no longer makes a new phrase.
- **Wrong-passphrase wait.** After three wrong passphrases, each further try waits 30 seconds, doubling up to 15 minutes. Closing the app doesn't reset it; the right passphrase does.

## Fixed

**Payments**
- An address starting with `3` (P2SH) is refused. 1.4.0 sent to it in a way that destroyed the money.
- A comma is the decimal point: `0,5` is 0.5 RXD. Thousands separators are refused.
- The Fast and Priority fees and Max work. Change no longer disappears after 200 sends.
- If the server's answer to a payment is lost, the wallet looks the payment up instead of sending it again.
- Tapping outside the payment sheet while a payment confirms no longer closes it.

**Tokens**
- Token amounts were scaled by 10^8. They are now whole base units.
- A token send from several addresses signs each input with its own key.
- Tokens are read from their own funding transactions, so a server cannot invent one.
- FT sends below 1,000 units are allowed: the dust rule 1.4.0 applied does not exist on Radiant.
- Tokens sent to a fresh address now appear. A hostile token can no longer freeze the app.
- Metadata pushed with `OP_PUSHDATA1` is read, and each batch-minted item shows its own metadata.
- Badges follow Photonic's protocol ids.

**Locking, fingerprint and screen protection**
- Locking ends everything the session was doing, server connections included. A running re-scan no longer undoes a lock.
- Turning on fingerprint unlock needs your passphrase. The fingerprint copy is dropped when the address set changes.
- Screen protection cannot be raced or skipped: the recovery phrase is hidden before protection drops, and its words cannot be selected or copied.
- On Android 9–11, touches through another app's overlay are ignored on payment and phrase screens.
- *Delete wallet*, from Settings or the unlock screen, removes everything the app stored, the fingerprint key included.
- Offline unlock and setup say why they failed, and setup can no longer overwrite its own wallet.

**Chain check**
- The header sync checks each batch as it arrives, refuses an impossible tip and starts from a checkpoint at block 491,896.
- A failed request during a scan is an error, not "no money here".
- "✓ proven" rows show amounts from the checked transaction.
- Live updates cover every address.
- Unconfirmed rows stay in the list.

**App**
- A Content-Security-Policy.
- Navigations away from the app are refused instead of being opened as Android intents.
- Device-to-device transfers copy nothing.
- Capacitor 8.7.1, with its Android bridge security fixes.

## Install

Download `lumen-rxd-wallet-1.5.0.apk` below and tap it, or:

```bash
adb install -r lumen-rxd-wallet-1.5.0.apk
```

Requires **Android 9+** (minSdk 28).

It is signed with the same key as 1.4.0 (`226f0d84…725a7d`), so it installs straight over 1.4.0 (and 1.2.0 or older) and your wallet stays.

On **1.3.0, 1.3.1 or the first 1.4.0 upload** (key `84f7a01f…f1075e56`), Android refuses the update. Have your recovery phrase in hand, uninstall (this erases the wallet on the phone), install 1.5.0 and restore.

## Verify what you downloaded

| | |
| --- | --- |
| File | `lumen-rxd-wallet-1.5.0.apk` |
| Size | 2,215,690 bytes (2.11 MB) |
| SHA-256 | `b4960d321169b936b920741332adf666e107fb52fbbd0cb933d0c7046c2f148e` |
| versionName / Code | 1.5.0 / 10500 |
| Package | `com.rxdexplorer.lumen` |
| Signed by | `CN=Birnie, O=Radiant Wallet, C=CA` |
| Cert SHA-256 | `226f0d84348ee46a80d5bb919fa3564e00222785071565584028d6206d725a7d` (same as 1.4.0) |
| Scheme | APK Signature **v3** |

```bash
sha256sum lumen-rxd-wallet-1.5.0.apk
apksigner verify --print-certs lumen-rxd-wallet-1.5.0.apk
```

## Play Store

`lumen-rxd-wallet-1.5.0.aab` is attached for Play Console upload:

| | |
| --- | --- |
| File | `lumen-rxd-wallet-1.5.0.aab` |
| Size | 2,147,747 bytes (2.05 MB) |
| SHA-256 | `2bb13f1f20fb8581fb26f41eb31937ff02e90b9ce278a73891bfc0cf81800a8a` |
| versionCode | 10500 |
| Upload key | `226f0d84…725a7d` (Play re-signs with its app-signing key) |

## Privacy

No backend, no analytics, no accounts.

- **Your server:** the default ElectrumX server, `wss://rxdexplorer.com`, is run by the developer. It sees your IP address and the addresses your wallet queries. It never sees your phrase, keys or passphrase. Settings → ElectrumX server switches it.
- **A second operator:** one server from a different operator is asked for the chain tip, as a cross-check.
- **Prices:** the USD price comes from CoinGecko, with CoinPaprika as fallback. *Hide USD value* in Settings stops those requests.

## Honest status

Unaudited software handling real money. The review behind this release was thorough, but it was not an independent audit.

- **Balances** still come from a single server, which cannot steal but can misreport them.
- **SPV** covers headers, checkpointed linkage and merkle inclusion, but not the per-block difficulty rule.
- **Not implemented:** in-app Glyph mint, QR scanning, WAVE names and push notifications.
- **Mainnet only.** Start small.

## Source

Built from tag [`v1.5.0`](https://github.com/birnie247/radiant-wallet-android/tree/v1.5.0). MIT licensed, with the Radiant artwork under Apache-2.0.
