# Lumen 1.6: scan a QR code, pay a .rxd name

Design for review. Written 2026-12-21 against `main` at 995d0f9 (1.5.0). Nothing is built yet.

## Why

Today a payment can only go to an address the user pastes. Two things are missing that
other Radiant wallets have and that Lumen's own README lists as not built:

- reading a QR code, when Lumen already draws one on Receive;
- paying a WAVE name such as `ryan.rxd`, of which 4,448 were registered on 2026-12-21.

Both end in the same place, the To field of a Send screen, so they ship together.

## Goals

1. Scan a QR code from Home, Send or token Send and land on a filled-in Send form.
2. Type or scan a `.rxd` name and pay the address it points to.
3. Keep every existing safeguard: nothing is sent without the review sheet and the
   biometric or passphrase check.

## Not in 1.6

- Showing the wallet's own names (1.7), registering or changing names (2.1), the Beam look (2.0).
- A "request an amount" code on Receive. Receive keeps drawing a plain address.
- Scanning from a saved image, user-added name sources, subdomains (`mail.alice.rxd`).
- Proving a name on chain with the SPV code. Lookups are checked against a second
  operator instead (below). On-chain proof is a later hardening step.
- The launcher rename and long-press shortcuts. The owner decided against the rename.

## What must never happen

- A payment goes to an address the user was not shown in full.
- A lookup result changes between the form and the review sheet without the user being stopped.
- A name is looked up while name lookups are switched off.
- The camera runs while the wallet is locked or the scanner is not on screen.
- The app stops installing or starting on a phone with no camera or no Google Play Services.

## Constraints found in the code

- `src/screens/Send.tsx` and `TokenSend.tsx` each hold their own `to` state and call
  `checkAddress` from `src/lib/wallet.ts`. Only mainnet P2PKH passes.
- The built app's content security policy (`vite.config.ts`) allows `connect-src 'self' wss:`
  plus two price hosts. Name lookups over HTTPS need hosts added.
- Auto-lock (`src/lib/useAutoLock.ts`) locks on `visibilitychange` to hidden, at once by
  default. It already defers for an open biometric prompt. Android's camera permission
  prompt can cause the same visibility flicker.
- `capacitor.config.ts` sets the WebView background to `#000000`. The scanner plugin draws
  the camera behind the WebView, so that background must become see-through while scanning.
- The flow checks (`scripts/flow-check.mjs`) run the built app in headless Chrome with fake
  Android plugins and refuse cross-origin fetches. A fake scanner plugin and fake lookup
  answers fit that pattern.
- Capacitor is 8.7.1. Plugin lines that fit it: `@capacitor-mlkit/barcode-scanning` 8.2.x.
  Its 9.x needs Capacitor 9, which is out of scope.
- The default server `wss://rxdexplorer.com` is stock ElectrumX 1.4.1, whose `wave.*` calls
  are stubs. The node's RXinDexer does index names, but its REST port is private and the
  explorer's `/api` sends no CORS header.
- `https://radiantcore.org/api/wave/resolve/<label>` is live with
  `Access-Control-Allow-Origin: *`. SDK 0.2.1, already a dependency, exports `waveResolve`.
- A live name is a mutable Glyph NFT whose `attrs.target` is the payout address. The first
  registration is canonical. Names are 3 to 63 characters, `a-z 0-9 -`, no hyphen at
  either end. They last two years with a 30 day grace period.

## Approaches

### Scanner

| | In-WebView camera + JS decoder | Google ML Kit plugin | Capacitor stock scanner |
|---|---|---|---|
| Added size | about 50 KB | about 2.4 MB (Google's figure for the bundled model) | similar |
| Google code in the app | none | yes | yes |
| Screen | ours | ours, over a native camera view | Google's, cannot be styled |
| Poor light, damaged codes | good | best | best |

**Chosen by the owner: Google ML Kit.** My recommendation was the in-WebView decoder, for
size and for keeping Google code out of the app. The owner preferred the better reader.

Within the plugin there are two modes. This design uses `startScan()`, which bundles the
model in the app and lets Lumen draw the screen. It never calls `scan()` or
`installGoogleBarcodeScannerModule()`, which download Google's scanner through Play
Services and show Google's screen. That keeps scanning working without Play Services.

### Name lookup

| | One indexer | Two indexers that must agree | Prove on chain |
|---|---|---|---|
| Trust | whoever runs it | two operators would both have to lie the same way | none beyond the chain |
| Work | smallest | small, plus one explorer route | large |

**Chosen: two indexers that must agree**, rxdexplorer.com and radiantcore.org. One alone
makes a single server able to redirect a payment. Proof on chain is right in the long run
and too big for this release. Both indexers run the same RXinDexer software, so a bug in
it would fool both. The always-visible address is the backstop for that.

## Design

### 1. One parser for anything that names a recipient

New `src/lib/recipient.ts`, a pure function with no network and no React:

```
parseRecipient(text) ->
  { kind: "address", address, amount? }   amount in photons, from a payment link
  { kind: "name", name, amount? }         lowercased, always ending ".rxd"
  { kind: "invalid", reason }             reason is a sentence shown to the user
```

Rules, in order:

1. Trim. Refuse empty input and anything over 512 characters.
2. `radiant:` link, scheme in any case: the part before `?` is an address or a name, parsed
   by rules 4 and 5. `amount` is decimal RXD, read with the existing `parseRxd`, and must be
   above zero. `label` and `message` are ignored. Any parameter starting `req-` makes the
   link invalid, as BIP21 requires. A bad amount makes the link invalid.
3. Any other scheme (`bitcoin:`, `ethereum:`, `bitcoincash:`, `http:`, `https:`) is invalid,
   with a reason that names what it is.
4. Ends in `.rxd` once lowercased: the label must match
   `^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])?$`. A dot inside the label is refused with "names
   inside names aren't supported yet".
5. Otherwise `checkAddress`. Its errors are passed through. `bc1…` and `0x…` get their own
   reasons before it runs.

A bare word with no `.rxd` is never treated as a name. Both To fields and the scanner use
this one function, so typing, pasting and scanning behave the same.

### 2. Looking a name up

New `src/lib/waveNames.ts`:

```
resolveName(name, { fetchImpl?, signal? }) ->
  { status: "agreed",  address, expires?, inGrace, answered: [host, host] }
  { status: "single",  address, expires?, inGrace, answered: [host], silent: [host] }
  { status: "conflict", answers: [{ host, address | "unregistered" }, ...] }
  { status: "notfound" }
  { status: "unavailable" }
```

- Two sources, fixed in code: `https://rxdexplorer.com/api` and `https://radiantcore.org/api`.
  Each is asked in parallel through the SDK's `waveResolve(name, { restBase })`, with a
  6 second timeout.
- An answer counts only if it is well formed. A registered answer must carry a target that
  passes `checkAddress`. Anything else, including an HTTP error, counts as that source
  staying silent. Silence is never read as "unregistered".
- Outcomes: both registered with the same address is `agreed`. Both answered but differ in
  any way, including one saying unregistered, is `conflict`. One answered and one silent is
  `single`. Both unregistered is `notfound`. Both silent is `unavailable`.
- `inGrace` is true when a source reports `status: "grace"`. `expires` comes from the
  answer's `expires` field.
- Nothing is cached between screens.
- A stored preference, "Look up .rxd names", defaults to on. It lives beside the other
  preferences in `localStorage` and is validated on read. When off, `resolveName` is never
  called and a name in the To field shows "Name lookups are off. Turn them on in Settings."
  Default on is my call: a lookup only happens when the user enters a name.
- `vite.config.ts` adds exactly those two hosts to `connect-src`.

### 3. The Send screens

Both `Send.tsx` and `TokenSend.tsx`, in today's visual style:

- The To placeholder becomes "Address or name.rxd". A scan button sits at the right end of
  the field. It is shown only where the scanner is available.
- Under the field, by state:
  - address: the existing "Address looks valid ✓";
  - name, resolving: "Looking up ryan.rxd…";
  - `agreed`: "ryan.rxd pays to" and the full address, "Both lookups agree", and
    "Registered until 14 March 2028";
  - `single`: the same card with "Only rxdexplorer.com answered. Check this address with
    the person you are paying." and a button "Use this address". Review stays disabled
    until it is tapped;
  - `conflict`: an error that shows what each source said. Review stays disabled;
  - `notfound`: "No one has registered ryan.rxd";
  - `unavailable`: "Couldn't look up ryan.rxd. Check your connection, or paste the address";
  - `inGrace` adds "This name has expired and is in its 30 day grace period."
- Review is enabled only once there is an address: typed, or `agreed`, or `single` and accepted.
- On Review, a name is resolved again. If the result is not identical to what was shown
  (same status, same address), the sheet does not open and the form shows the new state.
- The payment is built to the address exactly as today. The name is never an input to
  transaction building. On Send, the review sheet reads its destination from the signed
  transaction, as it already does, and adds one line above it, "ryan.rxd", when the user
  paid by name. Token Send keeps its current pattern, where the transfer is built after
  Confirm: the resolved address is held in state, shown in full on the sheet with the name
  above it, and passed to the send helper. Splitting token build from broadcast is not part
  of 1.6. (My call.)
- A scan replaces the To field. On Send, a link's amount replaces the Amount field, whether
  the link was scanned, pasted or typed. On token Send a link's amount is in RXD and means
  nothing for a token, so it is dropped, the address is kept, and a line says "The amount
  in that code is in RXD and was not used." (My call.)
- Home gets a fourth action, Scan, beside Send, Receive and Tokens. A result opens Send
  with the form filled. This needs a way to hand a recipient to Send, which the Beam
  navigation in 2.0 will also need. Adding the Home action now is my call.

### 4. The scanner

New `src/lib/scanner.ts` wraps the plugin, in the style of `screenSecurity.ts`. New
`src/screens/Scan.tsx` is the screen.

- `startScan({ formats: [QrCode], lensFacing: Back })` with a `barcodesScanned` listener.
- While scanning, a class on `body` makes the app background see-through and hides
  everything but the scanner overlay. The overlay draws a frame, the hint "Point at a
  Radiant address or a .rxd name", a torch button where `isTorchAvailable()` says so, and Close.
- Each code's raw text goes through `parseRecipient`. The first that is not `invalid`
  stops the scan and returns. An invalid code shows its reason on the overlay for a few
  seconds and scanning continues. The same bad code does not re-trigger the message.
- The scan stops on Close, when the screen unmounts, when the app goes to the background,
  and when the wallet locks.
- The hardware Back key keeps doing what it does on every screen today: it leaves the app,
  which stops the scan and locks the wallet. Close is the way back to the form. Handling
  Back inside the app needs a new dependency or native code and a decision for every other
  screen, so it belongs with the new navigation in 2.0. (My call.)
- Permission: `checkPermissions()`, then `requestPermissions()` on first use. If denied,
  the screen explains why the camera is needed, with a button to Android's settings
  (`openSettings()`) when Android will no longer ask.
- Auto-lock: the "a prompt we opened is on screen" deferral in `useAutoLock.ts`, which
  today knows only the biometric prompt, also covers the camera permission prompt. It holds
  off a lock only while that prompt is open and for at most 60 seconds. After that the
  wallet locks as usual.
- Available means `Capacitor.isNativePlatform()` and the plugin's `isSupported()`. Where it
  is not available, no scan button is drawn.

### 5. Android

- `android.permission.CAMERA`, and `<uses-feature android:name="android.hardware.camera"
  android:required="false" />` so camera-less devices still install.
- The plugin's README also asks for a `com.google.mlkit.vision.DEPENDENCIES` entry with the
  value `barcode_ui`. That entry makes Play Services fetch Google's scanner, which this
  design never uses. Leave it out unless `startScan()` proves to need it.
- Confirm on the emulator that the black WebView background does not hide the camera.
- Record the APK size before and after in the release notes.

### 6. What Google's reader sends, and the wording that has to change

Google's ML Kit data disclosure (page dated 14 May 2025) says the SDK collects device
make, model and OS version, the app's package name and version, a per-installation
identifier, performance figures, configuration, event types and error codes, sent over
HTTPS. It documents no way to turn this off. It does not say scanned images leave the
device, and barcode scanning is an on-device feature.

So "no tracking" in the store's short description stops being accurate. To do:

- Capture the emulator's network traffic at app start and during a scan, to see when the
  SDK first contacts Google and with what. The wording below follows what is seen.
- Short description, proposed: "Self-custody RXD wallet. Keys stay on your phone. No
  accounts, no ads."
- A new paragraph in the store's privacy section, `docs/privacy-policy.html`, its
  standalone copy and the README, covering two things: the scanner's diagnostics to
  Google, and that a name lookup tells rxdexplorer.com and radiantcore.org which name is
  about to be paid.
- The Data safety answers in `docs/STORE-LISTING.md`.

The owner approves this wording before release.

### 7. The explorer route (separate repository, separate pull request)

In the rxdexplorer.com explorer repository, `glyph/routes/glyphRouter.js` and `glyph/app/api/glyphApi.js`:

- `GET /api/wave/resolve/:name` passes the question to RXinDexer's
  `/wave/resolve/{label}` and returns its fields: `name`, `ref`, `target`, `zone`, `owner`,
  `available`, `canonical`, `expires`, `status`.
- The label is checked against the name pattern before the indexer is called. A bad label
  is a 400.
- If the indexer is down or times out the route answers 502 with `{ error }`. It must not
  answer "available", because the wallet would read that as a real disagreement.
- Cache for 5 seconds at most, so a re-pointed name is not served stale for the 30 seconds
  the other Glyph routes use.
- `Access-Control-Allow-Origin: *` on this route only. It is a public, read-only GET.
- The existing `apiLimiter` (60 a minute) applies.
- Tests in `tests/glyph.test.js` against `tests/mock-backend.js`.

This route is the first task, and 1.6 is not released until it is live, so that users see
"Both lookups agree" from day one. Deploying it is the owner's go. If the owner would
rather ship the wallet first, it works with one answering source: every name shows the
`single` warning, and no second wallet release is needed when the route appears.

## Checks

- **First, failing tests** for `parseRecipient` and `resolveName`: every rule and outcome
  above, plus hostile input (control characters, huge strings, mixed case schemes, an
  address with a trailing space, a name with look-alike Unicode, an answer whose target is
  a P2SH or testnet address, a source that hangs).
- **Flow checks** with a fake scanner plugin and fake lookup answers:
  scan an address; scan a link with an amount; scan a `bitcoin:` link and keep scanning;
  a name both sources agree on; a conflict blocks Review; a single answer needs the extra
  tap; a name re-pointed between the form and Review stops the sheet; locking while
  scanning stops the camera; lookups off means no request leaves the page; the content
  security policy check still passes.
- **Emulator:** a real scan of a code in the emulator's virtual scene; the first-time
  permission prompt with auto-lock on Immediately; deny, and deny for good; torch; the Back
  key; the size of the APK.
- **A real phone**, by the owner: scan a code shown by another wallet.
- **Live:** both sources answer for a known name before release.

All existing CI checks stay green. The new unit tests join the CI workflow.

## Left to the builder

- Whether the two Send screens share a small To-field component or each call the same
  helpers. Share only if it removes real duplication.
- Where the unit tests run (`node --test` or the existing vite test builds).
- Icons for scan, torch and close, in the current text-character style or as inline SVG.
- Exact copy, within the meanings given above.
- The cap on how often the same invalid code re-shows its message.

## Open, for the owner

1. The wording in section 6.
2. The explorer route: who deploys it and when. 1.6 waits for it unless the owner says to
   ship first.
