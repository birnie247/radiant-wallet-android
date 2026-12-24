**Lumen RXD Wallet 2.0.1**: a small fix for `.rxd` names. Two-character names can now be paid. Nothing else has changed since [2.0.0](https://github.com/birnie247/radiant-wallet-android/blob/main/docs/release-notes-2.0.0.md).

## Fixed

- **Two-character names work.** A name such as `ai.rxd` was refused with "That is not a valid .rxd name", though names of two characters are registered and resolve. One-character names and names of 3 to 63 characters already worked. Lumen now takes 1 to 63 letters, digits or hyphens, and says so in its message.
- **Your own two-character names are listed** in Settings, under Names, and on Home. Before, the same rule left them out.
- **A name with two hyphens in a row is refused when you type it,** because the name index does not accept such names. Before, Lumen looked it up and found nothing. A name that starts with `xn--` is still looked up.

## Good to know

- A name is still looked up on two servers, and Lumen still warns you when only one of them answers. For a two-character name, **rxdexplorer.com answers once its own update is live**; until then you will see that warning for these names, and the answer comes from radiantcore.org alone.
- Nothing new is stored on the phone, and nothing new is sent anywhere.

## Tested, and not tested

- **Tested by automated checks,** with simulated servers: type check, build, the module checks (the name checks have eight new ones for this fix), the release rules, the start-up smoke test and 1,427 app flow checks, all passing after the change. The new checks failed before the fix and pass after it.
- **Checked against a live name index,** read-only: it resolves the two-character names `ai` and `67`, and refuses a name with two hyphens in a row, which is the rule Lumen now follows.
