# Lumen 1.6: Scan a QR Code, Pay a .rxd Name — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a Lumen user scan a QR code or enter a `.rxd` name and land on a filled-in Send form, with every existing payment safeguard unchanged.

**Architecture:** One pure parser (`parseRecipient`) turns typed, pasted or scanned text into an address, a name or a refusal. A resolver (`resolveName`) asks two fixed indexers and only calls a name settled when both agree. A shared To-field component drives both Send screens; the scanner is a full-screen overlay those screens (and Home) render, so a half-filled form survives a scan. A new read-only route on the owner's explorer is the second lookup source.

**Tech Stack:** Capacitor 8.7.1, React 19, Vite 8, TypeScript; `@capacitor-mlkit/barcode-scanning` 8.2.2; `@radiant-core/sdk` 0.2.1 (`waveResolve`); Express router in the rxdexplorer.com explorer repository.

**Spec:** `docs/superpowers/specs/2026-12-21-scan-and-pay-a-name-design.md` (read it first; this plan argues from it).

## Global Constraints

- Two repositories. Task 1 is in the rxdexplorer.com explorer repository; Tasks 2 to 12 are in this wallet repo, worktree `.claude/worktrees/scan-and-names-1.6`, branch `worktree-scan-and-names-1.6`, base `995d0f9`.
- Commits are local to the two feature branches. Pushing, opening or merging pull requests, deploying the explorer, and releasing the wallet each need the owner's go.
- Never copy secrets from the explorer repo into code, notes or chat.
- The name is never an input to transaction building. Payments are built to an address only.
- Lookup sources, fixed in code, in this order: `https://rxdexplorer.com/api`, `https://radiantcore.org/api`. Timeout 6 seconds each.
- Name label pattern, verbatim: `^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])?$`. Only text ending `.rxd` is ever treated as a name.
- Scanner: `startScan()` only. Never call `scan()` or `installGoogleBarcodeScannerModule()`. Do not add the `com.google.mlkit.vision.DEPENDENCIES` manifest entry unless `startScan()` proves to need it.
- No Capacitor 9. No new dependency other than `@capacitor-mlkit/barcode-scanning@8.2.2` (exact).
- Not in 1.6: own names, registration, the Beam look, request-amount codes, image-file scanning, subdomains, hardware Back handling, launcher rename, shortcuts.
- Emulator: install test builds under their own `applicationIdSuffix` (`.scantest`), never over `com.rxdexplorer.lumen.debug`. Ask the owner before changing any emulator system setting or emulator resource file, and restore it after. For fingerprint, ask the owner to press Touch Sensor; these tests can use the passphrase instead.
- Android builds: run Gradle from Git Bash outside the sandbox with `JAVA_TOOL_OPTIONS=-Djdk.net.unixdomain.tmpdir=C:\Android\tmp`; adb is `/c/Android/Sdk/platform-tools/adb.exe`; prefix adb shell paths with `MSYS_NO_PATHCONV=1`.
- Match the existing code style in each file. Touch only what a task names.

## Decisions this plan makes that the spec left open

- **The scanner is an overlay component, not an entry in the `Screen` union.** Switching screens unmounts Send and loses the typed amount and fee. `src/screens/Scan.tsx` is rendered by Send, TokenSend and Home while scanning.
- **The two Send screens share `src/components/RecipientField.tsx`** (a hook plus the field). The parse, debounce, lookup, accept and re-check logic is identical in both.
- **Unit checks** follow the repo's pattern: a vite SSR build of `scripts/names-check.ts`, run with node, as `npm run check:names`.
- **One source says unregistered and the other is silent → `notfound`.** No payment can follow either way, and "couldn't look up" would be wrong for every unregistered name while only one source is live.
- **Two sources agree on the address but differ on expiry:** `expires` is the earlier one; `inGrace` is true if either says grace.
- **A link's `amount` must match `^\d+(\.\d{1,8})?$`** before `parseRxd` sees it (`parseRxd` accepts a comma, a link must not). Two `amount` parameters make the link invalid.
- **A rejected code's message shows for 4 seconds** and the same text does not show it again until a different code has been seen.

## Review Focus

Failure modes the spec implies that its own check list does not name. Each has a test in the task shown.

1. The user changes the To field while a lookup is still in flight: the late answer must not attach to the new text. (Task 5)
2. One camera frame holds a refused code and a valid one: the valid one wins, in the same frame. (Task 7)
3. A scan result arrives after Close: it is ignored and the form is unchanged. (Task 7)
4. The app goes to the background mid-scan with a longer auto-lock setting: the camera stops, the wallet stays open and the typed amount is still there. (Task 7)
5. An indexer returns a target with stray whitespace around a valid address: it is not accepted, because `checkAddress` trims and the payment builder would not. (Task 3)

---

### Task 1: Explorer route `GET /api/wave/resolve/:name`

The explorer repository, in its local checkout. Its checkout is on a stale branch with untracked files: do not touch it. Work in a new worktree.

**Files:**
- Modify: `glyph/app/api/glyphApi.js` (one export)
- Modify: `glyph/routes/glyphRouter.js` (one route, header comment)
- Modify: `tests/glyph.test.js` (mock indexer branch, new section)
- Modify: `tests/mock-backend.js` (answer the same path for image smoke tests)
- Modify: `README.md` (the read-only JSON row near line 431), `CHANGELOG.md`

**Interfaces:**
- Consumes: RXinDexer `GET /wave/resolve/{label}`. Registered: `{name, ref, target, zone, owner, available:false, canonical, has_duplicates, expires (unix seconds), status?: "grace", ...}`. Unregistered or lapsed: `{name, available:true, resolved:false}`. Invalid name: HTTP 200 `{error}`. Index off: HTTP 503. `glyphApi.get(path, ttl)` resolves `null` on any failure.
- Produces: `GET https://rxdexplorer.com/api/wave/resolve/<label or label.rxd>`:
  - 200 registered: only the keys `name, ref, target, zone, owner, available, canonical, expires, status` that the indexer sent;
  - 200 unregistered: `{ name, available: true }`;
  - 400 `{ error }` for a bad label; 502 `{ error }` when the indexer gave no usable answer;
  - `Access-Control-Allow-Origin: *` on every answer from this route, errors included.

- [ ] **Step 1: Worktree and baseline**

```bash
cd <the explorer checkout>
git fetch origin
git worktree add ../rxdexplorer-wt/wave-resolve -b feat/wave-resolve-api origin/main
cd ../rxdexplorer-wt/wave-resolve
npm i --no-save express pug express-rate-limit
node tests/glyph.test.js
```
Expected: every line `ok`, exit 0. If not, stop and report. `git status --short` must be empty afterwards; if the install left a lock file, delete it.

- [ ] **Step 2: Write the failing tests** in `tests/glyph.test.js`

Add to the mock indexer a branch for `/wave/resolve/<label>` that records each label asked in `waveAsked` and answers from a mutable `WAVE` map: `alice` → a registered answer with `target: '1HVCkGptuE3Xpy1AHF7UzjA1ULMnLwbMoB'`, `expires: 1836648000`, `canonical: true`, `has_duplicates: false`, `registration_height: 1`; `nobody` → `{name:'nobody', available:true, resolved:false}`; `broken` → `{error:'Invalid character'}`. New section `WAVE name lookup`, each a `checkAsync`:

| Test name | Request | Asserts |
|---|---|---|
| resolve returns the indexer's answer | `/api/wave/resolve/alice` | 200; `target` as above; `expires === 1836648000`; header `access-control-allow-origin` is `*`; body has no `has_duplicates`, no `registration_height` |
| name is lowercased and `.rxd` stripped | `/api/wave/resolve/Alice.RXD` | 200; last entry of `waveAsked` is `alice` |
| unregistered is said plainly | `/api/wave/resolve/nobody` | 200; body deep-equals `{name:'nobody', available:true}` |
| bad labels are 400 and never reach the indexer | `-abc`, `abc-`, `ab_c`, `ab`, `a.b.rxd`, 64 × `a`, `%E2%80%8Balice` | each 400 with `error`; `waveAsked.length` unchanged |
| an indexer error answer is 502 | `/api/wave/resolve/broken` | 502; body has `error`; body has no `available` |
| indexer down is 502, never "available" | `indexerUp = false`, clear cache, `/api/wave/resolve/alice` | 502; `error`; no `available`; CORS header present |
| indexer unconfigured is 502 | `state.glyphApiUrl = ''`, clear cache | 502 |
| a failure is not remembered | down → 502, then up, no cache clear | 200 at once |
| a re-pointed name is fresh within 5 s | ask `alice`; change `WAVE.alice.target`; wait 5200 ms; ask again | second answer has the new target |

Restore `indexerUp`, `glyphApiUrl` and `WAVE` after each, as the neighbouring tests do.

- [ ] **Step 3: Run and see them fail**

Run: `node tests/glyph.test.js`
Expected: the new checks print `FAIL` (404 `NOT_FOUND`), exit 1.

- [ ] **Step 4: Implement**

`glyphApi.js`: export `waveResolve: function(label) { return get("/wave/resolve/" + enc(label), 5000); }`.

`glyphRouter.js`: `router.get("/api/wave/resolve/:name", allowAnyOrigin, apiLimiter, handler)`. `allowAnyOrigin` sets the header and calls `next()`, and comes before the limiter so a 429 is readable too. The handler lowercases `:name`, strips one trailing `.rxd`, tests the label pattern from Global Constraints (400 on failure), calls `glyphApi.waveResolve(label)`, then: `null` or an answer with `error` → 502 `{ error: "Name index unavailable" }`; `available === true` → `{ name: label, available: true }`; otherwise copy the nine listed keys that are present. Add the route to the header comment.

`mock-backend.js`: answer `/wave/resolve/alice` (registered) and anything else as unregistered.

- [ ] **Step 5: Run and see them pass**

Run: `node tests/glyph.test.js`
Expected: every line `ok`, exit 0.

- [ ] **Step 6: Document and commit**

README row and a CHANGELOG entry: what the route returns, that it is CORS-open and read-only, and that it answers 502 rather than "available" when the index is down.

```bash
git add glyph/app/api/glyphApi.js glyph/routes/glyphRouter.js tests/glyph.test.js tests/mock-backend.js README.md CHANGELOG.md
git commit -m "Add GET /api/wave/resolve/:name for wallet name lookups"
```

- [ ] **Step 7: Stop for the owner.** Pushing, the pull request and the deploy are the owner's go. After a deploy, check from outside: `curl -si https://rxdexplorer.com/api/wave/resolve/alice` shows 200, `access-control-allow-origin: *` and the same `target` as `https://radiantcore.org/api/wave/resolve/alice`. The edge server's `/api/` location is uncached today; confirm that is still so.

---

### Task 2: `parseRecipient`

**Files:**
- Create: `src/lib/recipient.ts`, `scripts/names-check.ts`, `vite.names-check.config.ts`
- Modify: `package.json` (script), `.gitignore`, `.github/workflows/android.yml`

**Interfaces:**
- Consumes: `checkAddress(address): { ok: true } | { ok: false; error: string }` from `src/lib/wallet.ts`; `parseRxd(input): bigint` from `src/lib/money.ts`.
- Produces:

```ts
export type Recipient =
  | { kind: "address"; address: string; amount?: bigint }   // amount in photons
  | { kind: "name"; name: string; amount?: bigint }         // lowercased, ends ".rxd"
  | { kind: "invalid"; reason: string };                    // a sentence for the user
export function parseRecipient(text: string): Recipient;
```

- [ ] **Step 1: Set up and take the baseline**

```bash
npm ci
npm run build && npm run check:browser && npm run check:glyphs && npm run check:release && npm run check:smoke && npm run check:flows
```
Expected: all pass. Then build the untouched debug APK once and note its size in bytes for Task 10 (`npx cap sync android`, then `./gradlew assembleDebug --no-daemon` in `android/`; discard any change `cap sync` makes to tracked files with `git checkout -- android`).

Commit the two documents so they travel with the branch:

```bash
git add -- docs/superpowers/specs/2026-12-21-scan-and-pay-a-name-design.md docs/superpowers/plans/2026-12-21-scan-and-pay-a-name.md
git commit -m "Add the 1.6 design and build plan"
```

- [ ] **Step 2: Check harness**

`vite.names-check.config.ts`: a copy of `vite.glyph-check.config.ts` with `ssr: "scripts/names-check.ts"` and `outDir: "dist-test-names"`. `package.json`: `"check:names": "vite build -c vite.names-check.config.ts && node dist-test-names/names-check.js"`. `.gitignore`: `dist-test-names/`. `scripts/names-check.ts` uses the same `check(label, ok, detail)` helper, final line and exit code as `scripts/glyph-helper-check.ts`, ending `ALL NAME CHECKS PASSED`. CI: a step `Name and recipient checks` running `npm run check:names`, after `Glyph helper checks`.

- [ ] **Step 3: Write the failing checks** in `scripts/names-check.ts`

With `A = "18qiat9Kff5niCcincht6efD8HhFfzL1AJ"`:

| Input | Expected |
|---|---|
| `A`; `"  " + A + "\n"` | `{kind:"address", address:A}`, no `amount` key |
| `radiant:A`; `RADIANT:A`; `Radiant:A?label=Shop&message=hi` | address, no amount |
| `radiant:A?amount=1.5` | address, `amount === 150_000_000n` |
| `radiant:A?amount=0.00000001` | `amount === 1n` |
| `radiant:A?amount=` each of `0`, `abc`, `-1`, `1e3`, `1,5`, `1.123456789`, empty | invalid |
| `radiant:A?amount=1&amount=2`; `radiant:A?req-foo=1`; `radiant:`; `radiant://A` | invalid |
| `ryan.rxd`; `Ryan.RXD`; ` ryan.rxd ` | `{kind:"name", name:"ryan.rxd"}` |
| `radiant:ryan.rxd?amount=2` | name, `amount === 200_000_000n` |
| `a.rxd`; `a-b.rxd`; 63-character label + `.rxd` | name |
| `ab.rxd`; `-ab.rxd`; `ab-.rxd`; `a_b.rxd`; 64-character label + `.rxd`; `.rxd` | invalid |
| `mail.alice.rxd` | invalid, reason includes `names inside names` |
| `rуan.rxd` (Cyrillic у); `ryan.rxd` + U+200B; `ry\u0000an.rxd` | invalid |
| `ryan` (bare word) | invalid, and never `kind:"name"` |
| `bitcoin:1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa` | invalid, reason includes `Bitcoin` |
| `bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a` | invalid, reason includes `Bitcoin Cash` |
| `ethereum:0x52908400098527886E0F7030069857D2E4169EE7`; the bare `0x…` | invalid, reason includes `Ethereum` |
| `bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq` | invalid, reason includes `Bitcoin` |
| `https://example.com/pay` | invalid, reason includes `web link` |
| `3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy` | invalid, reason is `checkAddress`'s P2PKH-only message |
| `mipcBbFg9gMiCh81Kj8tqqdgoZub1ZJRfn` | invalid, reason is `checkAddress`'s testnet message |
| `A` with U+0000 inserted at index 5 | invalid |
| empty; spaces only | invalid |
| 513 characters; `"x".repeat(100_000)` | invalid, and returns in under 50 ms |

- [ ] **Step 4: Run and see them fail**

Run: `npm run check:names`
Expected: build error, `src/lib/recipient.ts` does not exist.

- [ ] **Step 5: Implement `parseRecipient`** following the five ordered rules in the spec, section 1, plus the amount rule in "Decisions". Read link parameters with `URLSearchParams`. No network, no React. Reasons are plain sentences, for example: "That is a Bitcoin address. Lumen sends RXD only."; "Names inside names aren't supported yet."; "That is a web link, not a Radiant address."; "That payment link asks for something this wallet does not understand."; "Enter an address or a .rxd name."

- [ ] **Step 6: Run and see them pass**

Run: `npm run check:names` → `ALL NAME CHECKS PASSED`. Run: `npm run typecheck` → no errors.

- [ ] **Step 7: Commit**

```bash
git add src/lib/recipient.ts scripts/names-check.ts vite.names-check.config.ts package.json .gitignore .github/workflows/android.yml
git commit -m "Add parseRecipient for addresses, .rxd names and radiant: links"
```

---

### Task 3: `resolveName`

**Files:**
- Create: `src/lib/waveNames.ts`
- Modify: `scripts/names-check.ts`

**Interfaces:**
- Consumes: `waveResolve(name, { restBase, fetchImpl, signal })` from `@radiant-core/sdk`. It lowercases, strips the suffix, throws on a non-2xx status, and returns `{ registered: boolean, address?: string, raw: any }`. Read `raw.expires` (unix seconds) and `raw.status` yourself: the SDK's own `expires` looks in the wrong place for this indexer. `checkAddress` from `src/lib/wallet.ts`.
- Produces:

```ts
export const NAME_SOURCES = ["https://rxdexplorer.com/api", "https://radiantcore.org/api"] as const;
export const LOOKUP_TIMEOUT_MS = 6_000;
export interface SourceAnswer { host: string; address: string | "unregistered" }
export type NameResolution =
  | { status: "agreed"; address: string; expires?: number; inGrace: boolean; answered: string[] }
  | { status: "single"; address: string; expires?: number; inGrace: boolean; answered: string[]; silent: string[] }
  | { status: "conflict"; answers: SourceAnswer[] }
  | { status: "notfound" }
  | { status: "unavailable" };
export function resolveName(
  name: string,
  options?: { fetchImpl?: typeof fetch; signal?: AbortSignal; timeoutMs?: number },
): Promise<NameResolution>;
/** Same status and, where there is one, the same address. */
export function sameResolution(a: NameResolution, b: NameResolution): boolean;
```
`host` is the hostname only (`rxdexplorer.com`, `radiantcore.org`). `expires` is unix seconds. `resolveName` rejects only when the caller's `signal` aborts; every other failure is an outcome.

- [ ] **Step 1: Write the failing checks.** A helper builds a `fetchImpl` from a per-host table of: a JSON body, an HTTP status, `"hang"` (never settles until aborted), `"throw"`, or raw text. `REG(addr, extra)` is a registered answer; `UNREG` is `{name:"ryan", available:true, resolved:false}`. `A` as in Task 2, `B = "1HVCkGptuE3Xpy1AHF7UzjA1ULMnLwbMoB"`.

| explorer | radiantcore | Expected |
|---|---|---|
| `REG(A)` | `REG(A)` | `agreed`, `address === A`, `answered` has both hosts, `inGrace === false` |
| `REG(A,{expires:1836648000})` | `REG(A,{expires:1836600000})` | `agreed`, `expires === 1836600000` |
| `REG(A,{status:"grace"})` | `REG(A)` | `agreed`, `inGrace === true` |
| `REG(A)` | `REG(B)` | `conflict`, two answers with their hosts |
| `REG(A)` | `UNREG` | `conflict`, one answer `"unregistered"` |
| `REG(A)` | 502 | `single`, `answered: ["rxdexplorer.com"]`, `silent: ["radiantcore.org"]` |
| 404 | `REG(A)` | `single`, the other way round |
| `REG(A)` | `"hang"`, `timeoutMs: 50` | `single`, settles in under 1 s |
| `UNREG` | `UNREG` | `notfound` |
| `UNREG` | `"throw"` | `notfound` |
| 500 | `"throw"` | `unavailable` |
| `REG("3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy")` | same | `unavailable` (a P2SH target is silence) |
| `REG("mipcBbFg9gMiCh81Kj8tqqdgoZub1ZJRfn")` | `REG(A)` | `single` on radiantcore |
| `REG(" " + A)` | `REG(A)` | `single` on radiantcore (Review Focus 5) |
| `{}` | `REG(A)` | `single` |
| `{error:"x"}` | `REG(A)` | `single` |
| `REG(A)` with `target` removed and `zone:{}` | `REG(A)` | `single` |
| raw text `<html>` | `REG(A)` | `single` |
| `REG(A,{expires:"soon"})` | `REG(A)` | `agreed`, `expires` undefined |

Also: the URLs asked are exactly `https://rxdexplorer.com/api/wave/resolve/ryan` and `https://radiantcore.org/api/wave/resolve/ryan` for the name `ryan.rxd`, both asked before either answers; aborting the caller's signal rejects the promise and aborts both requests; `sameResolution` is true for two `agreed` with one address, false for `agreed` against `single` with the same address, false for two `agreed` with different addresses, true for two `notfound`.

- [ ] **Step 2: Run and see them fail.** `npm run check:names` → build error, `waveNames.ts` missing.

- [ ] **Step 3: Implement** `resolveName` and `sameResolution` to the Interfaces block, the spec's section 2 and the two resolver rules in "Decisions". Each source gets its own `AbortController`, aborted at `timeoutMs` or when the caller's signal aborts. A registered answer counts only when `address` is a string, equals its own `trim()`, and passes `checkAddress`.

- [ ] **Step 4: Run and see them pass.** `npm run check:names` → `ALL NAME CHECKS PASSED`; `npm run typecheck` clean.

- [ ] **Step 5: Commit**

```bash
git add src/lib/waveNames.ts scripts/names-check.ts
git commit -m "Add resolveName: two indexers that must agree"
```

---

### Task 4: The lookup switch, the allowed hosts, and fake lookups for the flow checks

**Files:**
- Modify: `src/lib/waveNames.ts`, `src/types.ts`, `src/App.tsx`, `src/screens/Settings.tsx`, `vite.config.ts`, `scripts/flow-check.mjs`, `scripts/names-check.ts`

**Interfaces:**
- Produces: in `waveNames.ts`, `loadNameLookups(): boolean` and `saveNameLookups(enabled: boolean): void`, key `rxd.names.lookups`, on unless the stored value is exactly `"0"` (the `loadFiatEnabled` pattern in `src/lib/price.ts`). In `Nav`: `nameLookups: boolean; setNameLookups: (enabled: boolean) => void`.
- Produces for later flow checks, inside `installFakes`: `__fx.names` (label → `{ "rxdexplorer.com": answer, "radiantcore.org": answer }`, where an answer is a JSON body, a status number, or `"down"`), `__fx.nameRequests` (array of `"host/label"`), `__fx.nameDelay` (ms, default 0). The fake `fetch` answers `https://(rxdexplorer.com|radiantcore.org)/api/wave/resolve/<label>` from that table; a missing entry or `"down"` rejects. Every other cross-origin fetch is still refused. In the script itself: `REG(label, address, extra)` and `UNREG(label)` builders, with `expires: 1836648000`.

- [ ] **Step 1: Failing checks.** In `names-check.ts`, with a stub `localStorage` as `browser-path-check.ts` does: default is on; `"0"` is off; `"1"`, `"garbage"` and a throwing storage are on. In `flow-check.mjs`, new scenario `nameLookupSwitch` ("Name lookups switch"): open Settings; the text `rxdexplorer.com and radiantcore.org` is shown; click `Turn off name lookups`; `localStorage.getItem("rxd.names.lookups") === "0"`; the button now reads `Turn on name lookups`; click it; the value is `"1"`. In `contentSecurityPolicy`, add: the policy's `connect-src` directive is exactly `connect-src 'self' wss: https://api.coingecko.com https://api.coinpaprika.com https://rxdexplorer.com https://radiantcore.org`.

- [ ] **Step 2: Run and see them fail.** `npm run check:names`; `npm run build && npm run check:flows` → the new checks fail, everything else passes.

- [ ] **Step 3: Implement.** The two functions; App state beside `fiatEnabled` with the same save-on-set shape; `nav.nameLookups` and `nav.setNameLookups`. Settings: a section titled `Names` between `Display` and `Danger zone`, one button and one hint in the fiat button's pattern. Hint when on: "A lookup tells rxdexplorer.com and radiantcore.org which name you are about to pay. It happens only when you enter a name." When off: "Names are not looked up. Paste an address instead." CSP: append the two hosts to `connect-src` and mention them in the comment above it. Flow-check fakes as in Interfaces.

- [ ] **Step 4: Run and see them pass.** `npm run check:names`; `npm run build && npm run check:flows` → `FLOW CHECKS PASSED`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/waveNames.ts src/types.ts src/App.tsx src/screens/Settings.tsx vite.config.ts scripts/flow-check.mjs scripts/names-check.ts
git commit -m "Add the name-lookup switch and allow the two lookup hosts"
```

---

### Task 5: Pay a name on Send

**Files:**
- Create: `src/components/RecipientField.tsx`
- Modify: `src/screens/Send.tsx`, `src/styles.css` (only if the card needs a rule), `scripts/flow-check.mjs`

**Interfaces:**
- Consumes: `parseRecipient`, `resolveName`, `sameResolution`, `NameResolution`, `nav.nameLookups`.
- Produces:

```ts
export type RecipientState =
  | { kind: "empty" }
  | { kind: "invalid"; reason: string }
  | { kind: "address"; address: string }
  | { kind: "name"; name: string; lookup: "off" | "resolving" | NameResolution; accepted: boolean };
export interface RecipientControl {
  text: string;
  /** Typing, pasting and scanning all come through here. */
  setText: (text: string) => void;
  state: RecipientState;
  /** The address a payment may be built to now, else null. */
  address: string | null;
  /** The name being paid, when the address came from one. */
  payingName: string | null;
  /** "Use this address" on a single answer. */
  accept: () => void;
  /** Look the name up again. False, and the new state shown, if it is not the same. Always true for a typed address. */
  confirmUnchanged: () => Promise<boolean>;
}
export function useRecipient(options: {
  lookupsEnabled: boolean;
  onLinkAmount?: (photons: bigint) => void;
  initialText?: string;
}): RecipientControl;
export default function RecipientField(props: { control: RecipientControl; onScan?: () => void }): JSX.Element;
```
Rules: `address` is non-null for a typed address, for `agreed`, and for `single` once accepted. When the text is a valid `radiant:` link, `setText` stores the bare address or name instead and calls `onLinkAmount` if the link had an amount. A name is looked up 400 ms after the last change; a newer change aborts the older lookup and its answer is dropped. Any change to the text clears `accepted`. `initialText` goes through `setText` once on mount. `onScan` is unused until Task 7.

Copy, from the spec's section 3 (`{name}` is the full name, `{host}` the one that answered):

| State | Shown under the field |
|---|---|
| address | `Address looks valid ✓` |
| invalid | the reason, as an error |
| lookups off | `Name lookups are off. Turn them on in Settings.` |
| resolving | `Looking up {name}…` |
| agreed | `{name} pays to`, the full address, `Both lookups agree`, `Registered until {date}` when `expires` is known |
| single | the same card, then `Only {host} answered. Check this address with the person you are paying.` and a button `Use this address` |
| conflict | error: `The two lookups disagree about {name}, so it can't be paid by name.` then one line per source: `{host}: {address}` or `{host}: not registered` |
| notfound | `No one has registered {name}` |
| unavailable | `Couldn't look up {name}. Check your connection, or paste the address` |
| inGrace (added line) | `This name has expired and is in its 30 day grace period.` |

The placeholder is `Address or name.rxd`. The date reads day, month name, year; reuse the activity list's date formatting if it gives that.

- [ ] **Step 1: Write the failing flow checks.** Each starts with `restoreWallet()`, opens Send, and sets `__fx.names` first. `D = DESTINATION`, `O = ADDRESS`.

| Scenario (name in the list) | Steps | Asserts |
|---|---|---|
| `payAnAgreedName` ("Pay a name: both agree") | both `REG("ryan", D)`; fill To `ryan.rxd`, Amount `1`; Review | before Review: `ryan.rxd pays to`, all of `D`, `Both lookups agree`, `Registered until`, `2028`. Sheet contains `ryan.rxd` and all of `D`. Confirm with the passphrase → `Transaction broadcast` |
| `conflictBlocksReview` ("Pay a name: conflict") | `REG(D)` and `REG(O)` | both addresses shown with their hosts; `Review transaction` is disabled |
| `oneSideUnregisteredIsAConflict` | `REG(D)` and `UNREG` | `not registered` shown; Review disabled |
| `singleAnswerNeedsATap` ("Pay a name: one answer") | `REG(D)` and `"down"` | `Only rxdexplorer.com answered`; Review disabled; click `Use this address`; Review enabled; the sheet shows all of `D` |
| `repointedNameStopsReview` ("Pay a name: changed before review") | both `REG(D)`; wait for `Both lookups agree`; set both to `REG(O)`; Review | no `Confirm payment`; the form now shows all of `O`; an error mentions the lookup changed |
| `repointedSingleStopsReview` | `REG(D)` + down; accept; change to `REG(O)` + down; Review | no sheet; `Use this address` is back and Review is disabled |
| `lateAnswerIsDropped` (Review Focus 1) | both `REG("ryan", O)`; `nameDelay = 1500`; fill `ryan.rxd`; after 600 ms fill To with `D`; wait 2 s; Amount `1`; Review | no `pays to` and no `O` on the form; `Address looks valid ✓`; the sheet's destination is `D`, with no name line |
| `lookupsOffAsksNobody` ("Pay a name: lookups off") | `restoreWallet` with setup `localStorage.setItem("rxd.names.lookups","0")`; fill `ryan.rxd`; wait 1 s | `Name lookups are off`; `__fx.nameRequests.length === 0`; Review disabled |
| `unknownAndUnreachableNames` | both `UNREG` → `No one has registered ryan.rxd`; both down → `Couldn't look up ryan.rxd` | Review disabled in both |
| `pastedLinkFillsAmount` | fill To `radiant:` + `D` + `?amount=2.5` | To input value is `D`; the Amount input's value parses to 2.5 |
| `graceIsSaid` | both `REG(D, {status:"grace"})` | `30 day grace period` shown; Review enabled |

The existing Send scenarios must still pass unchanged, including "Enter a valid destination address first" on Max with no recipient.

- [ ] **Step 2: Run and see them fail.** `npm run build && npm run check:flows` → the new scenarios fail.

- [ ] **Step 3: Implement** `useRecipient` and `RecipientField` to the Interfaces block. In `Send.tsx`: replace the `to` state, `trimmedTo` and `addressCheck` with the control; `onLinkAmount` sets Amount as `useMax` formats it; Review is disabled without `recipient.address`; `review()` runs `confirmUnchanged()` after the earlier-payment check and, if false, shows "The lookup for this name changed. Check the address before you continue." and returns; the payment is built to `recipient.address`; the sheet takes `paidName` and shows it as one line above the first output's address. The sheet still reads its destination from the signed transaction.

- [ ] **Step 4: Run and see them pass.** `npm run build && npm run check:flows` → `FLOW CHECKS PASSED`. `npm run check:names` still passes.

- [ ] **Step 5: Commit**

```bash
git add src/components/RecipientField.tsx src/screens/Send.tsx src/styles.css scripts/flow-check.mjs
git commit -m "Pay a .rxd name from Send"
```

---

### Task 6: Pay a name on token Send

**Files:**
- Modify: `src/screens/TokenSend.tsx`, `scripts/flow-check.mjs`

**Interfaces:**
- Consumes: `useRecipient`, `RecipientField` from Task 5.

- [ ] **Step 1: Write the failing flow checks**, reaching token Send the way `wholeTokenSendKeepsTxid` does.

| Scenario | Steps | Asserts |
|---|---|---|
| `tokenToAnAgreedName` ("Send a token to a name") | both `REG("ryan", D)`; fill To `ryan.rxd`; Review transfer | the sheet shows `ryan.rxd` above all of `D`; confirming with the passphrase reaches `Token transaction broadcast` |
| `tokenConflictBlocksReview` | `REG(D)` and `REG(O)` | `Review transfer` is disabled |
| `tokenRepointedStopsReview` | agree on `D`, then both `REG(O)`; Review transfer | no `Confirm token transfer`; the form shows `O` |
| `tokenLinkAmountIsDropped` | fill To `radiant:` + `D` + `?amount=2.5` | To value is `D`; `The amount in that code is in RXD and was not used.` is shown |

- [ ] **Step 2: Run and see them fail.**

- [ ] **Step 3: Implement.** Same replacement as Send. `onLinkAmount` sets a flag that shows the note until the To text next changes. `openReview()` runs `confirmUnchanged()` after the earlier-transfer check; on success it stores `{ address, name }` in state. The sheet shows that address in full with the name above it, and `performSend` passes that stored address to `sendWholeToken` or `sendFtAmount`. Build-after-Confirm stays as it is.

- [ ] **Step 4: Run and see them pass.** `npm run build && npm run check:flows` → `FLOW CHECKS PASSED`.

- [ ] **Step 5: Commit**

```bash
git add src/screens/TokenSend.tsx scripts/flow-check.mjs
git commit -m "Pay a .rxd name from token Send"
```

---

### Task 7: The scanner

**Files:**
- Create: `src/lib/scanner.ts`, `src/screens/Scan.tsx`
- Modify: `package.json`, `package-lock.json`, `src/components/RecipientField.tsx`, `src/screens/Send.tsx`, `src/screens/TokenSend.tsx`, `src/styles.css`, `scripts/flow-check.mjs`

**Interfaces:**
- Consumes: `@capacitor-mlkit/barcode-scanning` 8.2.2: `BarcodeScanner.isSupported()`, `checkPermissions()`, `requestPermissions()`, `startScan({ formats: [BarcodeFormat.QrCode], lensFacing: LensFacing.Back })`, `stopScan()`, `isTorchAvailable()`, `toggleTorch()`, `openSettings()`, `addListener("barcodesScanned", (e: { barcodes: { rawValue: string }[] }) => …)`. Permission states are Capacitor's: `granted`, `denied`, `prompt`, `prompt-with-rationale`.
- Produces, in `scanner.ts` (the style of `screenSecurity.ts`):

```ts
/** Native app and the plugin says the device can scan. False on any error. */
export function scannerAvailable(): Promise<boolean>;
/** "blocked" means Android will not ask again. */
export type CameraPermission = "granted" | "ask" | "blocked";
export function cameraPermission(): Promise<CameraPermission>;
export function requestCamera(): Promise<CameraPermission>;
/** Start the camera behind the page. Resolves to a stop function that is safe to call twice. */
export function startScanning(onCodes: (texts: string[]) => void): Promise<() => Promise<void>>;
export function torchAvailable(): Promise<boolean>;
export function toggleTorch(): Promise<void>;
export function openCameraSettings(): Promise<void>;
```
`startScanning` adds the class `scanning` to `body` and its stop removes it, so the class and the camera always go together. If `startScan` throws, it cleans up and rethrows. `denied` maps to `blocked`; `prompt` and `prompt-with-rationale` map to `ask`.
- Produces, in `Scan.tsx`: `export default function Scan(props: { onResult: (text: string) => void; onClose: () => void }): JSX.Element`. `onResult` gets the raw text of the first code that `parseRecipient` does not refuse; the caller passes it to `control.setText`.
- Produces in the flow checks: `window.__scan` with `supported` and `permission` (`"granted"` by default; both kept in `sessionStorage`, as `__bio.secret` is, so a value set in `restoreWallet`'s setup survives the reload), `torch`, `active`, `torchOn`, `emit(...texts)` (one `barcodesScanned` event carrying all the texts), and `answer(state)` for a pending permission request; and a `BarcodeScanner` entry in the fake plugins. `addListener` and `removeListener` are declared with `rtype: "callback"`, and `window.Capacitor.nativeCallback(plugin, method, options, callback)` stores the callback by `options.eventName`; that is how `@capacitor/core` 8.7 delivers native listeners (`addListenerNative` in `node_modules/@capacitor/core/dist/index.js`).

Screen copy: hint `Point at a Radiant address or a .rxd name`; buttons with `aria-label` `Close scanner` and `Torch`; the To field's button `aria-label` `Scan a QR code`. No permission yet: `Lumen needs the camera to read QR codes. Nothing is recorded or saved.` with `Allow camera` (state `ask`) or `Open Android settings` (state `blocked`). Camera failed to start: `Could not start the camera.`

- [ ] **Step 1: Install the plugin**

```bash
npm install --save-exact @capacitor-mlkit/barcode-scanning@8.2.2
npm ls @capacitor/core
```
Expected: one `@capacitor/core` 8.7.x, no peer warning naming Capacitor 9.

- [ ] **Step 2: Write the failing flow checks.** Add the fake plugin first.

| Scenario | Steps | Asserts |
|---|---|---|
| `scanAnAddress` ("Scan: address") | Send; fill Amount `3`; click `Scan a QR code`; wait for the hint; `__scan.emit(D)` | `__scan.active` was true during the scan; afterwards false; `body` has no `scanning` class; To value is `D`; Amount is still `3` |
| `scanALinkWithAmount` | `emit("radiant:" + D + "?amount=2.5")` | To is `D`; Amount parses to 2.5 |
| `scanAName` | both `REG("ryan", D)`; `emit("ryan.rxd")` | `Both lookups agree` |
| `refusedCodeKeepsScanning` ("Scan: not a Radiant code") | `emit("bitcoin:1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")` | the Bitcoin reason is on the overlay; `__scan.active` still true; emit it again after it has faded (4.5 s) → the reason does not return; then `emit(D)` → To is `D` |
| `validCodeWinsInOneFrame` (Review Focus 2) | `emit("bitcoin:1A1z…", D)` | To is `D` |
| `closeIgnoresLateCodes` (Review Focus 3) | click `Close scanner`; then `emit(D)` | To is empty; `__scan.active` false; no error on screen |
| `lockStopsTheCamera` ("Scan: lock") | scanning; `__fx.setVisible(false)` | `__scan.active` false; no `scanning` class; after `setVisible(true)`, `Welcome back` |
| `backgroundStopsTheCamera` (Review Focus 4) | `restoreWallet` with setup `localStorage.setItem("rxd.security.autoLockMs","60000")`; Amount `3`; scanning; hide, 300 ms, show | `__scan.active` false; `Send RXD` still on screen; Amount still `3`; no `Welcome back` |
| `torchOnlyWhereThereIsOne` | `__scan.torch = false` before scanning | no `Torch` button; with `true`, clicking it sets `__scan.torchOn` |
| `noScannerNoButton` | `restoreWallet` with setup `window.__scan.supported = false` | no `Scan a QR code` button on Send or token Send |
| `cameraDenied` ("Scan: permission") | `__scan.permission = "prompt"`; scan; `__scan.answer("prompt-with-rationale")` | the explanation and `Allow camera`; `__scan.active` false; click it and `answer("granted")` → the hint and `__scan.active` true |
| `cameraDeniedForGood` | `__scan.permission = "denied"`; scan | `Open Android settings`; no `Allow camera` |
| `tokenScanDropsAmount` | token Send; `emit("radiant:" + D + "?amount=2.5")` | To is `D`; the "not used" note |

- [ ] **Step 3: Run and see them fail.** `npm run build && npm run check:flows`.

- [ ] **Step 4: Implement** `scanner.ts` and `Scan.tsx` to the Interfaces block and the spec's section 4. On opening, permission `ask` is requested at once; the explanation shows only after a refusal, and `blocked` shows it straight away. `Scan` stops the camera on Close, on unmount and on `visibilitychange` to hidden (then calls `onClose`). Results after stop are ignored. `RecipientField` draws its scan button when `onScan` is given and `scannerAvailable()` resolved true. Send and TokenSend hold a `scanning` flag and render `<Scan>` while it is set. CSS: while `body.scanning`, `html`, `body`, `#root` and `.app` paint no background and everything but `.scan-overlay` is hidden (`visibility`, so the form keeps its state); the overlay is fixed, full-screen, with a see-through frame.

- [ ] **Step 5: Run and see them pass.** `npm run build && npm run check:flows` → `FLOW CHECKS PASSED`; `npm run check:smoke` passes. Note the size of any new file in `dist/assets` (the plugin's unused web fallback) for the release notes.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/lib/scanner.ts src/screens/Scan.tsx src/components/RecipientField.tsx src/screens/Send.tsx src/screens/TokenSend.tsx src/styles.css scripts/flow-check.mjs
git commit -m "Scan a QR code into the To field"
```

---

### Task 8: The camera prompt must not lock the wallet

**Files:**
- Create: `src/lib/systemPrompt.ts`
- Modify: `src/lib/useAutoLock.ts`, `src/lib/scanner.ts`, `src/screens/Scan.tsx`, `scripts/names-check.ts`, `scripts/flow-check.mjs`

**Interfaces:**
- Produces:

```ts
export const SYSTEM_PROMPT_MAX_MS = 60_000;
/** A system prompt the app opened is going up. Returns the function to call when it is answered. */
export function beginSystemPrompt(now?: number): (now?: number) => void;
/** True while one is open and younger than SYSTEM_PROMPT_MAX_MS. */
export function isSystemPromptOpen(now?: number): boolean;
/** When a prompt was last answered in time; 0 if never. An answer after the limit does not count. */
export function lastSystemPromptEnd(): number;
```
- Consumes: `requestCamera()` wraps its `requestPermissions()` call in `beginSystemPrompt()` and its end function, in a `finally`.

- [ ] **Step 1: Write the failing checks.** In `names-check.ts`, with explicit `now` values: not open at first; open after `begin(1_000)`; still open at `60_999`; not open at `61_001`; `end(5_000)` closes it and `lastSystemPromptEnd() === 5_000`; an `end` at `begin + 61_000` leaves `lastSystemPromptEnd()` unchanged; calling `end` twice is harmless; two prompts open at once stay open until both end. In `flow-check.mjs`:

| Scenario | Steps | Asserts |
|---|---|---|
| `cameraPromptDoesNotLock` ("Scan: permission prompt and auto-lock") | default auto-lock (Immediately); `__scan.permission = "prompt"`; Send, Amount `3`, scan; `setVisible(false)`; 2.5 s; `__scan.answer("granted")`; 100 ms; `setVisible(true)` | the scanner hint is showing; no `Welcome back` |
The existing `longBiometricPromptKeepsPayment`, `lockStopsTheCamera` (the hold applies to the prompt only, not to a running scan) and every other lock scenario must still pass.

- [ ] **Step 2: Run and see them fail.**

- [ ] **Step 3: Implement.** `systemPrompt.ts` as specified, counting open prompts. In `useAutoLock.ts`: `lockOrDefer` also defers while `isSystemPromptOpen()`; `comeBack` also keeps waiting while it is open, and also clears the deferred lock when `lastSystemPromptEnd() >= leftAt`; when a lock is deferred for a system prompt, a timer set for `SYSTEM_PROMPT_MAX_MS` locks if the app is still hidden and no prompt of either kind is open by then. In `Scan.tsx`, a hide while its own permission request is pending does not close the scanner. Update the comments that name only the biometric prompt.

- [ ] **Step 4: Run and see them pass.** `npm run check:names`; `npm run build && npm run check:flows`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/systemPrompt.ts src/lib/useAutoLock.ts src/lib/scanner.ts src/screens/Scan.tsx scripts/names-check.ts scripts/flow-check.mjs
git commit -m "Hold auto-lock while the camera permission prompt is open"
```

---

### Task 9: Scan from Home

**Files:**
- Modify: `src/types.ts`, `src/App.tsx`, `src/screens/Home.tsx`, `src/screens/Send.tsx`, `src/styles.css`, `scripts/flow-check.mjs`

**Interfaces:**
- Produces: `Nav.sendTo: (text: string) => void`, which stores the text and opens Send. `Send` takes `initialTo?: string` and passes it to `useRecipient` as `initialText`. App forgets the stored text on any `nav.go` and on lock.

- [ ] **Step 1: Write the failing flow checks.**

| Scenario | Steps | Asserts |
|---|---|---|
| `scanFromHome` ("Scan from Home") | Home; click `Scan`; `__scan.emit("radiant:" + D + "?amount=2.5")` | `Send RXD`; To is `D`; Amount parses to 2.5 |
| `homeScanDoesNotStick` | after that: `←`, then `Send` | To is empty |
| `homeWithoutScanner` | `restoreWallet` with setup `window.__scan.supported = false` | Home shows Send, Receive and Tokens, no `Scan` |

- [ ] **Step 2: Run and see them fail.**

- [ ] **Step 3: Implement.** Home shows a fourth action `Scan` when `scannerAvailable()` is true, and renders `<Scan onResult={nav.sendTo}>` while scanning. Four actions must fit one row at 360 px wide; three stay as today.

- [ ] **Step 4: Run and see them pass.** `npm run build && npm run check:flows`.

- [ ] **Step 5: Commit**

```bash
git add src/types.ts src/App.tsx src/screens/Home.tsx src/screens/Send.tsx src/styles.css scripts/flow-check.mjs
git commit -m "Add Scan to Home"
```

---

### Task 10: Android: permission, build, and a real camera

**Files:**
- Modify: `android/app/src/main/AndroidManifest.xml`, and whatever `npx cap sync android` changes in `android/app/capacitor.build.gradle` and `android/capacitor.settings.gradle`

- [ ] **Step 1: Manifest.** Add `<uses-permission android:name="android.permission.CAMERA" />` and `<uses-feature android:name="android.hardware.camera" android:required="false" />`, with a comment in the file's style saying why `required` is false. No `com.google.mlkit.vision.DEPENDENCIES` entry.

- [ ] **Step 2: Sync and build.** `npm run build && npx cap sync android`, then `./gradlew assembleDebug --no-daemon` in `android/`. Expected: `BUILD SUCCESSFUL`. Record the debug APK's size beside the Task 2 baseline. Confirm with `aapt2 dump badging` (or `aapt`) on the APK that `android.hardware.camera` is listed as not required.

- [ ] **Step 3: Commit**

```bash
git add android/app/src/main/AndroidManifest.xml android/app/capacitor.build.gradle android/capacitor.settings.gradle
git commit -m "Android: camera permission for the scanner"
```

- [ ] **Step 4: Emulator checks.** Build a copy under its own package: change `applicationIdSuffix ".debug"` to `".scantest"` in `android/app/build.gradle`, build, install, then `git checkout -- android/app/build.gradle`. Never install over `com.rxdexplorer.lumen.debug`. Restore the public test phrase with a passphrase. Check and write down the result of each:
  1. First tap on scan with auto-lock on Immediately: Android's prompt appears, Allow, the scanner opens, the wallet did not lock.
  2. The camera picture is visible behind the frame (the WebView's black background does not hide it), and the app is black again after Close.
  3. Deny once: the explanation with `Allow camera`. Deny again: `Open Android settings`, which opens the app's settings page.
  4. Torch: the button is absent or works, matching what the emulator reports.
  5. Hardware Back while scanning: the app leaves, the camera stops, returning lands on Unlock.
  6. A real decode, if the emulator's back camera is the virtual scene (`hw.camera.back` in the AVD's `config.ini`): **ask the owner first**, then place a QR image of the test address on the scene's wall poster, scan it, and restore the poster. If the owner says no, or the camera is not the virtual scene, leave this to the owner's phone test and say so.
  7. No Google Play Services: if an emulator image without them already exists, run check 1 there. Creating one is a change to ask the owner about; otherwise say this was not tested.
  8. Uninstall the test package when done: `adb uninstall com.rxdexplorer.lumen.scantest`.

If `startScan()` fails for want of the `barcode_ui` entry, stop and report before adding it: that entry makes Play Services download Google's scanner.

- [ ] **Step 5: Release-variant smoke check.** Release builds are minified. If the signing files are present locally, run `./gradlew assembleRelease --no-daemon` and confirm it builds; installing or publishing it is the owner's. If they are not present, say that the minified build was not checked.

---

### Task 11: What Google's reader sends, and the wording

**Files:**
- Modify: `docs/STORE-LISTING.md`, `docs/privacy-policy.html`, `docs/privacy-policy-standalone.html`, `README.md`
- Create: `docs/release-notes-1.6.0.md`

- [ ] **Step 1: Watch the traffic. Ask the owner before this step:** it sets the emulator's global HTTP proxy and must put it back (`adb shell settings put global http_proxy :0`). Run a small logging CONNECT proxy on the PC (host names, times and byte counts only; no TLS interception). With the `.scantest` build: start the app, wait two minutes, open the scanner, scan or wait, close it, wait five minutes. Record which hosts were contacted and when. Google's logging library batches uploads, so no traffic in a short capture proves nothing: write that down too. Content is not visible this way; describe it from Google's disclosure (page dated 14 May 2025).

- [ ] **Step 2: Wording.** The short description becomes: `Self-custody RXD wallet. Keys stay on your phone. No accounts, no ads.` Add one paragraph to the store's privacy section, both privacy policy files and the README saying, in plain words: the QR reader is Google's ML Kit, which runs on the phone and sends Google diagnostics (device model and Android version, the app's name and version, an identifier for this installation, performance figures and error codes) that Lumen cannot switch off, and nothing the camera sees is described as leaving the phone; and that entering a `.rxd` name tells rxdexplorer.com and radiantcore.org which name is being looked up, which can be switched off in Settings. Adjust to what Step 1 showed. Update the Data safety answers in `docs/STORE-LISTING.md` to match, and remove QR scanning and names from the README's not-built list.

- [ ] **Step 3: Release notes** in the form of `docs/release-notes-1.5.0.md`: scan from Home, Send and token Send; pay a `.rxd` name and how the two-lookup rule works; the camera permission and why; the privacy change above; the APK size before and after; what is not in 1.6.

- [ ] **Step 4: Check and commit.** `grep -i "no tracking" README.md docs/STORE-LISTING.md docs/privacy-policy.html docs/privacy-policy-standalone.html docs/index.html` → no match (fix `docs/index.html` too if it carries the claim, and add it to the commit).

```bash
git add docs/STORE-LISTING.md docs/privacy-policy.html docs/privacy-policy-standalone.html README.md docs/release-notes-1.6.0.md
git commit -m "Docs: scanner diagnostics, name lookups, 1.6 release notes"
```

- [ ] **Step 5: The owner approves this wording before release.** Show them the four changed passages.

---

### Task 12: Whole-branch verification and handover

- [ ] **Step 1: Everything, from clean.**

```bash
npm ci
npm run build && npm run check:browser && npm run check:glyphs && npm run check:names && npm run check:release && npm run check:smoke && npm run check:flows
```
Expected: all pass. Then `npx cap sync android` and `./gradlew assembleDebug --no-daemon` → `BUILD SUCCESSFUL`; `git status --short` is clean.

- [ ] **Step 2: Live lookups.** `curl -s https://radiantcore.org/api/wave/resolve/alice` answers. If the explorer route is deployed, it answers the same `target`; if not, say so plainly: until it is, every name shows the single-answer warning.

- [ ] **Step 3: Review.** Use superpowers:requesting-code-review on the whole wallet branch and on the explorer branch, against the spec's "What must never happen" list and this plan's Review Focus.

- [ ] **Step 4: Hand over to the owner**, listing what is theirs: push and pull request for each repository; deploy the explorer route; scan a code shown by another wallet on a real phone; approve the wording; release 1.6.0 (`package.json` still says 1.5.0; the version bump is part of the release). Per the spec, 1.6 waits for the explorer route unless the owner says to ship first.
