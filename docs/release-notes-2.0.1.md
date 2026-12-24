**Lumen RXD Wallet 2.0.1**: a small fix for `.rxd` names. Two-character names can now be paid. Nothing else has changed since [2.0.0](https://github.com/birnie247/radiant-wallet-android/blob/main/docs/release-notes-2.0.0.md).

## Fixed

- **Two-character names work.** A name such as `ai.rxd` was refused with "That is not a valid .rxd name", though names of two characters are registered and resolve. One-character names and names of 3 to 63 characters already worked. Lumen now takes 1 to 63 letters, digits or hyphens, and says so in its message.
- **Your own two-character names are listed** in Settings, under Names, and on Home. Before, the same rule left them out.
- **A name with two hyphens in a row is refused when you type it,** because the name index does not accept such names. Before, Lumen looked it up and found nothing. A name that starts with `xn--` is still looked up.

## Good to know

- A name is still looked up on two servers, and Lumen still warns you when only one of them answers. rxdexplorer.com had the same gap for two-character names and was fixed on the same day, so both servers answer for them.
- Nothing new is stored on the phone, and nothing new is sent anywhere.

## Tested, and not tested

- **Tested by automated checks,** with simulated servers: type check, build, the module checks (the name checks have eight new ones for this fix), the release rules, the start-up smoke test and 1,427 app flow checks, all passing after the change. The new checks failed before the fix and pass after it. The release script ran every check again before it signed.
- **Checked against the live name servers,** read-only: rxdexplorer.com and radiantcore.org both resolve `ai`, to the same address; rxdexplorer.com also resolves `us`, `cz` and `67`, and refuses a name with two hyphens in a row.
- **Tested with the signed files, on an Android emulator** (API 37, a throwaway wallet restored from the public BIP39 test phrase, nothing sent): the released 2.0.0 refused `ai.rxd` in Send. The Intel APK of this release installed over it, the same passphrase unlocked the wallet, and Send then showed the address `ai.rxd` pays, with **Both lookups agree**. `my--name.rxd` was refused with the new message, and About shows 2.0.1.
- **Not tested:** a physical phone; a payment to a two-character name (nothing was sent); a wallet that holds a two-character name, on a device (the automated checks cover the list); the ARM APK on a device (it is built from the same code and signed in the same run).

## Install

Download the APK for your device below and tap it. Almost every phone wants the ARM one; the Intel one is for Chromebooks and other Intel or AMD devices, and for emulators.

It is signed with the same key as 1.4.0 and every release since (`226f0d84…725a7d`), so it installs straight over them and your wallet stays.

On **1.3.0, 1.3.1 or the first 1.4.0 upload** (key `84f7a01f…f1075e56`), Android refuses the update. Have your recovery phrase in hand, uninstall (this erases the wallet on the phone), install 2.0.1 and restore.

Requires **Android 9+** (minSdk 28). Notifications also need Google Play Services.

## Verify what you downloaded

| | ARM | Intel |
| --- | --- | --- |
| File | `lumen-rxd-wallet-2.0.1-arm.apk` | `lumen-rxd-wallet-2.0.1-intel.apk` |
| Size | 13,357,786 bytes (12.74 MB) | 17,242,187 bytes (16.44 MB) |
| SHA-256 | `9bd05226147fec3a8f34c77346963b458c2dfd89c764f83c6e2f2042945628e0` | `aecc97226c6ae7da70a5e0091797bb0e2195a6dd2adc05c987ddb4520a6193a2` |
| Processor types | `arm64-v8a`, `armeabi-v7a` | `x86`, `x86_64` |

Both: versionName / Code 2.0.1 / 20001, package `com.rxdexplorer.lumen`, signed by `CN=Birnie, O=Radiant Wallet, C=CA`, certificate SHA-256 `226f0d84348ee46a80d5bb919fa3564e00222785071565584028d6206d725a7d` (same as 2.0.0), APK Signature **v3**.

```bash
sha256sum lumen-rxd-wallet-2.0.1-arm.apk
apksigner verify --print-certs lumen-rxd-wallet-2.0.1-arm.apk
```

## Play Store

`lumen-rxd-wallet-2.0.1.aab` is attached for Play Console upload: 13,929,500 bytes (13.28 MB), SHA-256 `25a2ab6f5682eaf5099373af498000e4f0adb0437c066f620a00996242dd9210`, versionCode 20001, upload key `226f0d84…725a7d` (Play re-signs with its app-signing key).

## Source

Built from tag [`v2.0.1`](https://github.com/birnie247/radiant-wallet-android/tree/v2.0.1). MIT licensed, with the Radiant artwork under Apache-2.0.

Unaudited software handling real money. Mainnet only. Start small.
