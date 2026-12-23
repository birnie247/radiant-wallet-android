# Lumen 1.8 Payment Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** With a Settings switch turned on, the phone shows "New activity in your wallet" within about a minute of an incoming payment, while the app is closed or locked, and nothing is sent anywhere before the switch is on.

**Architecture:** A watcher service on the developer's server keeps a table of push address to address hashes, reads every new transaction from the node's publish feed, and asks Google's push service to notify the phones a transaction pays. The phone reaches the watcher through two exact explorer routes. The app gets a push address from Google only when the switch is turned on, registers the same hashes the open app already watches, and unregisters when the switch goes off.

**Tech Stack:** Wallet: Capacitor 8.7, React 19, TypeScript, `@capacitor/push-notifications` 8.1.4. Server: Node.js with `@radiant-core/sdk` for hashing, the node's ZMQ feed (`zeromq`) and read-only REST interface, Firebase Cloud Messaging HTTP v1.

**Spec:** `docs/superpowers/specs/2026-12-22-push-notifications-design.md` (approved 2026-12-22). Where this plan and the spec disagree, the spec wins.

## Global Constraints

- Off by default. With the switch never turned on, the app calls no push plugin method that reaches Google and sends no request for this feature.
- The phone sends only its push address and address hashes. Never a key, phrase, passphrase or address.
- Notification: title `Lumen`, text `New activity in your wallet`, tag `activity`, channel id `payments` named `Payments`, high priority, kept by Google at most 24 hours. No other content, ever.
- Routes: `POST https://rxdexplorer.com/api/push/register` and `POST https://rxdexplorer.com/api/push/unregister`, `text/plain` JSON bodies, exactly as the spec's section 2 gives them (token 1 to 4,096 of `A-Z a-z 0-9 _ : -`; 1 to 600 hashes of 64 lowercase hex, no repeats; body at most 64 KB; answers 200 / 400 / 429 / 502 / 503 with `Access-Control-Allow-Origin: *`).
- The explorer's cross-site check gains exactly those two paths, by method and exact path. Nothing wider. No other check is weakened.
- Watcher numbers: 600 hashes a phone; 20,000 phones; 3 million hashes in total; 120 registrations a minute in total; 6 requests a minute per client on each route; phone deleted after 45 days without registering; notified transaction ids kept 30 days; first-seen times kept 48 hours; catch-up at most 24 hours back; input lookup retried for 10 minutes; at most one notification a minute per phone; the phone table stays near 400 MB at the limits, and the container is allowed 6 GB because reading a block needs about 15 times its size and the chain's largest block is 256 MB (corrected during the build; the first figure here was 1 GB).
- The watcher has no login to the node, does not use ElectrumX, and listens on the loopback interface only.
- No push address, address hash or address in any log, on the server or the phone.
- App: registration at most once a minute; refresh after 7 days; no error for this feature on Home; a failure here never delays unlock, refresh or sending.
- The wallet repository is public: no local paths, user names, addresses of private machines or other private infrastructure in any committed file or commit message. `android/app/google-services.json` is never committed.
- The server repository is private and is edited as a plain copy outside this worktree, without git; it is published through the GitHub API only on the owner's go. Secrets and `.env` values are never read out, printed or copied.
- No payment is sent or broadcast in any check. Nothing is spent without the owner's go.
- Emulator: test builds only under their own `applicationIdSuffix` (`.scantest`), never over `com.rxdexplorer.lumen.debug`; every input goes through a helper that refuses unless the test package has the focus; no system setting is changed without asking; no fingerprint commands.
- Never read, copy or print signing material.
- Only the owner creates the Firebase project, places its server key, restarts the node, merges, deploys and releases.
- Wording in the app and the documents is the spec's. Labels quoted in documents must exist on screen.
- Match the existing style of each repository. No test-only switch in the app or in the server's configuration.

## Review Focus

- A chain reorganisation puts an already notified transaction into another block: the phone must not be notified twice (Task 1).
- Two phones register the same wallet; one unregisters: the other keeps getting notifications (Task 1).
- The server answers 400 to a registration (a push address in a shape it refuses): the app must not retry it every minute for ever; it waits until the push address or the hash list changes (Task 4).
- The phone's clock is set back after a registration: the 7 day and 1 minute waits must not freeze (Task 4).
- One transaction with thousands of outputs, or a block of tens of thousands of transactions: the watcher finishes it without falling so far behind that the feed drops messages unnoticed (Tasks 1 and 2).

## File Structure

Server repository (private):
- `push/src/core.js`: the table, matching, own-send test, first-seen rule, quiet period, limits. Pure: everything outside is passed in.
- `push/src/store.js`: the database file. `push/src/feed.js`: the ZMQ reader with sequence numbers. `push/src/node.js`: the node's REST client. `push/src/google.js`: sending and the dry-run check. `push/src/server.js`: the loopback HTTP interface and start-up. `push/test/*.js`, `push/Dockerfile`, `push/docker-compose.yml`, `push/package.json`, `push/README.md`.
- `glyph/routes/glyphRouter.js`: the two routes. `docker/apply-branding.js`: the two paths in the cross-site check. `tests/glyph.test.js`, `tests/same-origin.test.js`, `README.md`, `CHANGELOG.md`.

Wallet repository:
- `src/lib/push.ts`: what to register, when, the two requests, the stored state.
- `src/lib/pushPlugin.ts`: the thin wrapper over the native plugin.
- `android/app/src/main/java/com/rxdexplorer/lumen/PushSupportPlugin.java`: tells the app whether the build has Firebase's settings.
- `src/App.tsx`, `src/types.ts`, `src/screens/Settings.tsx`, `src/screens/Unlock.tsx`: the switch and its life cycle.
- `scripts/push-check.ts`, `vite.push-check.config.ts`, `scripts/flow-check.mjs`, `scripts/lib/release.mjs`, `scripts/release.mjs`, `.github/workflows/android.yml`.
- Documents: both privacy policy copies, `README.md`, `docs/STORE-LISTING.md`, `docs/release-notes-1.8.0.md`.

---

**Before Task 1:** commit the spec and this plan to the branch `push-notifications-1.8`, by path.

### Task 1: Watcher core (server repository)

**Files:**
- Create: `push/package.json`, `push/src/core.js`, `push/test/core.test.js`

**Interfaces:**
- Consumes: `@radiant-core/sdk` (`scriptHash`, `zeroRefs`, a raw transaction parser).
- Produces:
  ```js
  createWatcher({ store, node, google, now, limits })  // all injected
    .register(token, hashes)   // -> Promise<{ watching }>; rejects with { code: "full" | "busy" | "rejected" | "unavailable" }
    .unregister(token)         // -> Promise<void>, also for an unknown token
    .onTransaction(rawTx)      // -> Promise<void>; never rejects
    .onBlock(rawBlock)         // -> Promise<void>; handles each transaction, then records the block as finished
    .cleanUp()                 // the 45 day, 30 day and 48 hour deletions
    .status()                  // { phones, hashes, lastBlock, sentLastHour, failedLastHour }
  // injected: node.prevoutScript(txid, vout) -> Promise<Buffer>  (rejects when it cannot answer)
  //           google.check(token) -> Promise<boolean>; google.send(token) -> Promise<"sent" | "gone" | "failed">
  //           store: an in-memory implementation is enough for this task; Task 2 adds the file-backed one with the same methods
  ```
- Hash vectors, the same in Task 4 (address, then plain, NFT form, token form):
  `1LAqH9fn6mSUCPCQ49Kx3SR4xq4ibLqxDH` → `b51899d1813804980deac2fe4e75969c7deb0f5d9c59f755a59dd699161f1fa5`, `9443716242f165fc7a6c16d377ee63967f10eb9262b7ab096e79eea5f1e54483`, `dbce65013469539d97e551f67a39a59d7d9096e71d02a41efbcd51ed88ff78d0`
  `18qiat9Kff5niCcincht6efD8HhFfzL1AJ` → `59dea47da05ec1d2ecf6ed312b523926c7ac1058860dcf2bfe3338ce4495d1e6`, `35a5086c3a1eeb7c36de2517b59e20584cc6ff228fad3f1f72cfee12764d2d49`, `a93b6ea0d73421149eca1b05f6ecbbd5aa0dde528dbd370ccf187fecbb945624`

- [ ] **Step 1: Write the failing tests** in `push/test/core.test.js`, in the plain-Node style of the repository's other tests. Build test transactions with the SDK; phone A registers the first vector address, phone B the second. Each line is one test and its assertion:
  - `the vectors hash as the wallet hashes them`: a plain, an NFT and a token output to the first address hash to the three values above.
  - `an incoming payment notifies once`: `onTransaction` → `google.send` called once with A's token.
  - `the same transaction in a block does not notify again`: `onTransaction` then `onBlock` containing it → still one send.
  - `a reorganisation does not notify again`: the transaction in block X, then in a different block Y → one send.
  - `the wallet's own send is silent`: an input whose `prevoutScript` hashes into A's set, an output back to A → no send, and the transaction is recorded as handled.
  - `a payment from the wallet to itself is silent`.
  - `a token arriving notifies`: an NFT-form output to A → one send.
  - `one transaction paying two phones notifies each once`.
  - `two phones with the same hashes both notify; after one unregisters the other still does`.
  - `registering does not notify about a transaction first seen before`: `onTransaction` (no phone), then A registers, then `onBlock` with it → no send.
  - `a replaced registration stops watching what it dropped`.
  - `a new push address is checked with Google, a known one is not`: `google.check` called once across two registrations of the same token; `check` false → rejects `rejected` and stores nothing.
  - `a failed input lookup is retried, then notifies`: `prevoutScript` rejects; with `now` advanced past 10 minutes → one send; before that → none.
  - `a script that cannot be parsed is skipped`: a transaction with one truncated output script and one good output to A → one send, no throw.
  - `the quiet period`: two incoming transactions 30 seconds apart → one send, both recorded; a third 61 seconds after the first send → a second send.
  - `Google says the push address is gone`: `send` → `"gone"` → the phone is deleted.
  - `limits`: the 20,001st phone → `full`; a registration that would pass 3 million hashes → `full`; the 121st registration in a minute → `busy`; existing phones still notify.
  - `clean-up`: a phone last registered 45 days and a second ago is deleted, one a second younger is kept; likewise 30 days for notified ids and 48 hours for first-seen times.
  - `a transaction with 5,000 outputs is handled in under a second`.
- [ ] **Step 2: Run them and see them fail.** `node push/test/core.test.js` → fails on the missing module.
- [ ] **Step 3: Implement `createWatcher`** in `push/src/core.js`. Order per transaction: match outputs (script as is and with references zeroed) → already notified → first seen before the phone registered that hash → own-send lookup → quiet period → send. Record "handled" in every branch that ends without a send. Hashes are held as binary, not as text, to stay inside the memory limit.
- [ ] **Step 4: Run the tests and see them pass.**
- [ ] **Step 5: Record** the files changed and the test totals in the task report (no git in this repository copy).

### Task 2: The watcher's surroundings (server repository)

**Files:**
- Create: `push/src/store.js`, `push/src/feed.js`, `push/src/node.js`, `push/src/google.js`, `push/src/server.js`, `push/test/store.test.js`, `push/test/feed.test.js`, `push/test/node.test.js`, `push/test/google.test.js`, `push/test/server.test.js`, `push/Dockerfile`, `push/docker-compose.yml`, `push/README.md`

**Interfaces:**
- Consumes: `createWatcher` and its injected shapes from Task 1.
- Produces: the loopback HTTP interface that Task 3 calls:
  - `POST /register` body `{"token","hashes"}` → 200 `{"watching": n}`; 400; 502 (`unavailable`: Google could not be asked); 503 (`full` or `busy`); `rejected` → 400.
  - `POST /unregister` body `{"token"}` → 200 `{"watching": 0}`.
  - `GET /status` → the `status()` object plus `feedConnected` and `tipBehind`.
- Settings, all from the environment, documented in `push/README.md` by name only: the feed address, the node's REST address, the listening port, the database path, the path of Google's server key file, the limits, and a switch that turns sending off (the watcher then does everything except call Google; this is how it is first deployed).

- [ ] **Step 1: Write the failing tests**, each with a local stand-in and no network:
  - `store`: everything Task 1's tests do, run again against the file-backed store; a restart keeps phones, notified ids and the last finished block; the log output of a full run contains no token and no hash.
  - `feed` (a real ZMQ publisher inside the test): transactions and blocks arrive in order; a jump in the sequence number calls `onGap` once; a reconnect calls `onGap`.
  - `node` (a local HTTP server standing in for the node's REST): `prevoutScript` reads `/rest/tx/<txid>.bin` and returns the right output's script; `blocksSince(hash)` walks `/rest/headers/` forward and reads each `/rest/block/<hash>.bin`, stopping at the tip; `mempool()` reads `/rest/mempool/contents.json`; `tip()` reads `/rest/chaininfo.json`; a 404 or 500 rejects.
  - `google` (a local HTTP server standing in for Google): `send` posts the exact notification of Global Constraints (title, text, tag, channel id, high priority, 24 hour lifetime) to the HTTP v1 path with a bearer token; `UNREGISTERED` → `"gone"`; a 500 is retried three times with growing waits then `"failed"`; `check` sends a dry run; with sending switched off nothing is posted and `send` answers `"sent"`.
  - `server`: the three paths; a gap or a start runs the catch-up (blocks since the last finished one, at most 24 hours back, then the mempool) and notifies once for a payment in it; a block older than 24 hours is skipped without a send; `tipBehind` over 3 for 10 minutes calls the alert hook once; a block of 20,000 transactions is finished within 10 seconds, and transactions published meanwhile are either handled or reported as a gap and reread, never lost; the log of a whole run holds no token and no hash.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement the five modules.** The alert hook runs the repository's existing alert script with a short fixed message. Google's access token comes from the server key file, is cached until shortly before it expires, and is never logged.
- [ ] **Step 4: Run every `push/test/*.js` and see them pass.**
- [ ] **Step 5: Add `push/Dockerfile` and `push/docker-compose.yml`** in the manner of the repository's other self-contained service: one service, host networking, restart unless stopped, the database on the data disk, the key file mounted read-only, a health check on `GET /status`. Confirm the image builds for the server's processor type (the ZMQ library is native code); record the result.
- [ ] **Step 6: Record** files and totals in the task report.

### Task 3: The two routes and the cross-site check (server repository)

**Files:**
- Modify: `glyph/routes/glyphRouter.js`, `docker/apply-branding.js`, `tests/glyph.test.js`, `tests/same-origin.test.js`, `tests/mock-backend.js`, `README.md`, `CHANGELOG.md`

**Interfaces:**
- Consumes: the watcher's `POST /register` and `POST /unregister` on the loopback address named by one new environment setting. When the setting is absent both routes answer 502.
- Produces: the public routes of Global Constraints.

- [ ] **Step 1: Write the failing tests** in `tests/glyph.test.js`, with a stand-in watcher in `tests/mock-backend.js`:
  - a good register body reaches the watcher unchanged and its answer comes back with `Access-Control-Allow-Origin: *`;
  - each of these is a 400 and the watcher is not asked: no token; token of 4,097 characters; token with a space; no hashes; 601 hashes; a hash of 63 characters; an upper-case hash; a repeated hash; a body over 64 KB (413 with the same JSON shape); a JSON content type;
  - unregister with a good token → 200 `{"watching":0}`;
  - the watcher's 503 and 400 pass through; a watcher that cannot be reached → 502;
  - the 7th request in a minute on one route → a 429 that carries the CORS header;
  - nothing logged contains the token or a hash.
  In `tests/same-origin.test.js`, against the shipped patch text: a cross-site POST to each of the two paths passes; to `/api/push/register/`, `/api/push/registerx`, `/api/push` and `/api/push/status` it is still a 403.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.** In the router: `allowAnyOrigin`, a limiter of 6 a minute per route, `express.text({ type: "text/plain", limit: "64kb" })`, shape checks, then pass the body on. In `docker/apply-branding.js`: the condition becomes the three exact paths (`/api/wave/owned` and the two new ones), with the spec's reasoning as its comment.
- [ ] **Step 4: Run `tests/glyph.test.js`, `tests/same-origin.test.js`, `tests/build-scripts.test.js`** on the library versions the image pins; all pass.
- [ ] **Step 5: Document** both routes in the README's route table and the CHANGELOG, and record files and totals in the task report.

### Task 4: What to register and when (wallet)

**Files:**
- Create: `src/lib/push.ts`, `scripts/push-check.ts`, `vite.push-check.config.ts`
- Modify: `package.json` (script `check:push`, built and run the way `check:names` is), `.github/workflows/android.yml` (a "Push checks" step after "Name and recipient checks")

**Interfaces:**
- Consumes: `watchTargets` (`src/lib/liveUpdates.ts`), `tokenScriptHashesFor` (`src/lib/glyphs.ts`), `addressToScriptHash` (SDK), `ScannedAddress`.
- Produces:
  ```ts
  export const PUSH_REGISTER_URL = "https://rxdexplorer.com/api/push/register";
  export const PUSH_UNREGISTER_URL = "https://rxdexplorer.com/api/push/unregister";
  export const PUSH_MAX_HASHES = 600;
  export function hashesToRegister(addresses: ScannedAddress[]): string[];
  export function digestOf(hashes: readonly string[]): Promise<string>;      // SHA-256 hex of the sorted list
  export type PushState = { token: string; digest: string; at: number };
  export type PushTry = { token: string; digest: string; at: number; refused: boolean };
  export function registrationDue(state: PushState | null, lastTry: PushTry | null, token: string, digest: string, now: number): boolean;
  export function registerPush(token: string, hashes: readonly string[], options?: { fetchImpl?: typeof fetch; timeoutMs?: number }): Promise<"ok" | "refused" | "unavailable">;
  export function unregisterPush(token: string, options?: { fetchImpl?: typeof fetch; timeoutMs?: number }): Promise<boolean>;
  export function loadPushEnabled(): boolean;  export function savePushEnabled(on: boolean): void;
  export function loadPushState(): PushState | null;  export function savePushState(state: PushState | null): void;
  export function loadPendingUnregister(): string | null;  export function savePendingUnregister(token: string | null): void;
  /** Clears the app's storage the way a wallet deletion does, keeping only the pending unregister. */
  export function clearStorageKeepingPending(): void;
  ```

- [ ] **Step 1: Write the failing checks** in `scripts/push-check.ts`:
  - the two vector addresses give exactly the six hashes of Task 1, three per address;
  - `hashesToRegister`: unused targets first, then used addresses from the highest index down; three hashes per address; no repeats; 250 used addresses give exactly 600 hashes and the oldest used addresses are the ones left out;
  - `digestOf` is the same for the same hashes in another order and differs when one hash differs;
  - `registrationDue`: no state → due; same token and digest, accepted 6 days ago → not due; 7 days → due; token changed → due; digest changed → due; a try 59 seconds ago → not due, 60 → due; `now` earlier than the last accepted time or the last try → due; a refused try with the same token and digest → never due, whatever the time; a refused try and a changed digest → due;
  - `registerPush`: sends a POST with a string body and no Content-Type header, `cache: "no-store"`, `redirect: "error"`, to `PUSH_REGISTER_URL`, body exactly `{"token":…,"hashes":[…]}`; 200 → `"ok"`; 400 → `"refused"`; 429, 502, 503, a network error, a timeout → `"unavailable"`;
  - `unregisterPush`: body exactly `{"token":…}`; 200 → true; anything else → false;
  - storage: each pair round-trips; unreadable stored values read as off / null; `clearStorageKeepingPending` leaves exactly the pending key.
- [ ] **Step 2: Run `npm run check:push` and see it fail.**
- [ ] **Step 3: Implement `src/lib/push.ts`.** No address and no hash is ever stored. Storage key names follow the existing `rxd.` pattern.
- [ ] **Step 4: Run `npm run check:push` and `npm run typecheck` and see them pass.**
- [ ] **Step 5: Commit.**
  ```bash
  git add -- src/lib/push.ts scripts/push-check.ts vite.push-check.config.ts package.json .github/workflows/android.yml
  git commit -m "Push: what to register and when" -- src/lib/push.ts scripts/push-check.ts vite.push-check.config.ts package.json .github/workflows/android.yml
  ```

### Task 5: The native side (wallet)

**Files:**
- Create: `src/lib/pushPlugin.ts`, `android/app/src/main/java/com/rxdexplorer/lumen/PushSupportPlugin.java`, `android/app/src/main/res/drawable/ic_stat_lumen.xml`
- Modify: `package.json` and `package-lock.json` (`@capacitor/push-notifications` at exactly 8.1.4), the files `npx cap sync android` rewrites, `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/java/com/rxdexplorer/lumen/MainActivity.java`, `android/.gitignore`, `scripts/lib/release.mjs`, `scripts/release.mjs`, the release checks' test file

**Interfaces:**
- Produces:
  ```ts
  export function pushConfigured(): Promise<boolean>;        // does this build have Firebase's settings; false in a browser
  export function notificationsAllowed(): Promise<boolean>;
  export function askForNotifications(): Promise<boolean>;   // Android's prompt, inside beginSystemPrompt
  export function getPushAddress(): Promise<string | null>;  // null on any error or after 15 s
  export function giveUpPushAddress(): Promise<void>;        // never rejects
  export function ensureChannel(): Promise<void>;            // channel "payments" / "Payments", default importance
  ```
  ```js
  // scripts/lib/release.mjs
  export function checkPushSettings(exists)   // -> null, or a sentence saying a release needs android/app/google-services.json
  ```

- [ ] **Step 1: Read the plugin's source at 8.1.4** (in `node_modules` after install) and write down in the task report: which calls reach Google (`register`, `unregister`) and which do not (`checkPermissions`, `requestPermissions`, `createChannel`); what `register` does in a build without Firebase's settings; whether the plugin adds the notification permission to the manifest. If `register` can crash the app without the settings, `getPushAddress` must not be reachable then: `pushConfigured` guards it.
- [ ] **Step 2: Write the failing release check:** `checkPushSettings(false)` returns a sentence naming the file; `checkPushSettings(true)` returns null. Run `npm run check:release`, see it fail.
- [ ] **Step 3: Implement.**
  - `PushSupportPlugin.isConfigured()` answers whether the string resource `google_app_id` exists in the build; register the plugin in `MainActivity`.
  - Manifest: `firebase_messaging_auto_init_enabled` false; `firebase_analytics_collection_enabled` false; the default notification channel id `payments`; the default notification icon `@drawable/ic_stat_lumen`; the notification permission if the plugin does not add it.
  - `ic_stat_lumen.xml`: the app's mark as a single-colour vector for the status bar, 24 dp, drawn from the existing icon source. Not the launcher foreground, not the stock Android placeholder.
  - `android/.gitignore`: an active rule for `google-services.json`; confirm with `git check-ignore`.
  - `scripts/release.mjs` stops before building when `checkPushSettings` returns a sentence.
  - `src/lib/pushPlugin.ts` as above; nothing in it runs at import time.
- [ ] **Step 4: Run** `npm run typecheck`, `npm run check:release`, `npm run build`, `npx cap sync android`, then a debug build of the Android project. Expected: all succeed without a `google-services.json`. Read the merged manifest and record the permissions it now holds.
- [ ] **Step 5: Commit** by path, including the files `cap sync` rewrote.

### Task 6: The switch (wallet)

**Files:**
- Modify: `src/types.ts`, `src/App.tsx`, `src/screens/Settings.tsx`, `scripts/flow-check.mjs`

**Interfaces:**
- Consumes: Tasks 4 and 5.
- Produces, on `Nav`:
  ```ts
  /** "unavailable": this build cannot; "blocked": Android refuses; "no-address": Google gave none. */
  push: "unavailable" | "off" | "off-pending" | "blocked" | "no-address" | "on" | "on-unconfirmed";
  pushBusy: boolean;
  setPush: (on: boolean) => Promise<void>;
  ```
- Flow-check stand-ins: a `PushNotifications` and a `PushSupport` entry in the fake plugin table (where `BarcodeScanner` is faked), with `__fx.push = { configured, permission, token, registerError, calls: [] }`; the fake `fetch` answers the two routes from `__fx.pushServer = { register: 200, unregister: 200 }` and records bodies in `__fx.pushRequests`.

- [ ] **Step 1: Write the failing scenarios** in `scripts/flow-check.mjs`:
  - `off by default`: a restored wallet, unlocked, refreshed: `__fx.push.calls` is empty and `__fx.pushRequests` is empty; Settings shows the section "Notifications" between Display and Names with the button `Turn on payment notifications` and the spec's off hint, word for word.
  - `turning it on`: the fake permission prompt is asked, then the push address, then one register request whose hashes equal `hashesToRegister` of the wallet's scan; the button reads `Turn off payment notifications` with the spec's on hint; the on/off key is stored; no address and no hash is in storage.
  - `the permission prompt does not lock the wallet`: the page reports hidden while the prompt is open; the wallet is still unlocked after it.
  - `permission refused`: the blocked sentence, the switch off, no register request.
  - `no push address`: the no-address sentence, the switch off, no register request.
  - `registration not accepted`: the server answers 503: the "has not confirmed yet" sentence; no error text on Home.
  - `turning it off`: one unregister request with the push address, then the plugin's `unregister`; the stored state is gone; the off hint again.
  - `turning it off while the server is away`: the "has not been told yet" sentence; the pending key holds the push address.
  - `a build without Firebase's settings`: `configured` false: the button is replaced by "This build cannot receive push notifications." and no plugin method other than `isConfigured` is called.
- [ ] **Step 2: Run the flow checks and see the new scenarios fail.**
- [ ] **Step 3: Implement** the state in `App.tsx` and the section in `Settings.tsx`, with the spec's sentences. Turning on drops a pending unregister. Nothing here blocks or awaits inside unlock, scan or send.
- [ ] **Step 4: Run `npm run typecheck` and `npm run check:flows`; all pass.**
- [ ] **Step 5: Commit.**

### Task 7: The life cycle (wallet)

**Files:**
- Modify: `src/App.tsx`, `src/screens/Settings.tsx`, `src/screens/Unlock.tsx`, `scripts/flow-check.mjs`

**Interfaces:**
- Consumes: Tasks 4 to 6.

- [ ] **Step 1: Write the failing scenarios:**
  - `an unchanged wallet does not register again`: a second refresh inside 7 days sends no request.
  - `a new used address registers again`: the scan changes; one new register request with the new list.
  - `not more than once a minute`: two changes within a minute → one request, the second after the minute.
  - `a refused registration is not repeated`: the server answers 400: no further request on later refreshes until the list changes.
  - `another address set replaces the registration`: the coin-type switch → a register request with the other set's hashes.
  - `a changed push address is registered at the next unlock`: lock, change `__fx.push.token`, unlock → the plugin is asked, one register request with the new push address.
  - `blocked later in Android's settings`: lock, set the fake permission to denied, unlock → an unregister request, the switch off, the blocked sentence.
  - `a waiting unregister is sent at the next start`: with the pending key set and the wallet locked, a reload sends one unregister and clears the key; a refresh while open does the same.
  - `turning it on again drops a waiting unregister`.
  - `deleting the wallet unregisters`, once from Settings and once from the Unlock screen's "Forgot passphrase" path: one unregister request before the storage is cleared; when the server is away the pending key survives the clearing and nothing else does.
  - `locking sends nothing`: lock with the switch on → no request, no plugin call.
- [ ] **Step 2: Run the flow checks and see them fail.**
- [ ] **Step 3: Implement.** The registration runs after a scan, never before it, and never while locked. Both delete paths call `unregisterPush` (bounded by its timeout) and `clearStorageKeepingPending` in place of `localStorage.clear()`.
- [ ] **Step 4: Run all eight wallet checks plus `check:push`; all exit 0.**
- [ ] **Step 5: Commit.**

### Task 8: Documents (wallet)

**Files:**
- Modify: `docs/privacy-policy.html`, `docs/privacy-policy-standalone.html` (identical changes), `README.md`, `docs/STORE-LISTING.md`
- Create: `docs/release-notes-1.8.0.md`

- [ ] **Step 1: Write the spec's section 6 into each document**, in plain words: the switch and that it is off until turned on; what goes to rxdexplorer.com and that it is kept there, for how long, and how it is removed; that Google's messaging library is in the app and gives the phone a push address only when the switch is turned on; what Google can see, including that the time of a notification can hint at the payment; that someone on another ElectrumX server newly sends addresses to rxdexplorer.com by turning this on. Correct "no backend", "no accounts" and "gives you no identifier" wherever they stand. Store listing: the description paragraph, a "What's new" block of at most 500 characters with its true length, and the data-safety notes (an identifier and app activity now reach the developer's server when the switch is on; Google's library). Release notes: what is new, what is sent, the spec's known limits, how to turn it off.
- [ ] **Step 2: Check every quoted label against the screen text in `Settings.tsx`,** and that the two policy files received identical changes (`diff` of their changed lines).
- [ ] **Step 3: Commit.** The owner approves the wording before release.

### Task 9: Whole-branch checks and the owner's steps

- [ ] **Step 1: Run every check** on the finished branch: `npm run typecheck`, `build`, `check:browser`, `check:glyphs`, `check:names`, `check:push`, `check:release`, `check:smoke`, `check:flows`; the server repository's `push/test/*.js`, `tests/glyph.test.js`, `tests/same-origin.test.js`, `tests/build-scripts.test.js`. All exit 0.
- [ ] **Step 2: Scan the wallet diff** for anything private, for a committed `google-services.json`, for any storage write outside the three keys, and for any new host in the network allow-list (there must be none).
- [ ] **Step 3: Emulator, without Firebase** (the build has no settings file): under the test package, Settings shows "This build cannot receive push notifications.", the rest of the app is unchanged, the log shows no crash.
- [ ] **Step 4: The owner's steps, each on the owner's go, in this order:**
  1. Publish the server repository's change and open its pull request; merge.
  2. Deploy the explorer with the two routes (its new setting naming the watcher's address, and a rebuilt image: the cross-site patch is applied at build time), and the watcher with sending switched off. Check: the watcher's port is free and its status answers; from a cross-site client `unregister` answers 200 as JSON with the CORS header; `register` answers 503 (expected: the feed is not on yet, and the watcher takes no registrations while sending is off); a cross-site POST to a neighbouring path is still refused; the explorer's other routes are unchanged; no push address is in the explorer's logs.
  3. The owner creates the Firebase project with the three package names, places the server key on the server and the settings file on the build machine.
  4. Before the node's read-only interface is switched on: confirm the node's RPC is bound to, and allowed from, the loopback address only and that nothing forwards that port (the read-only interface answers there without a login); check the feed's port is not already in use. Then the node's three settings and its restart, at the owner's time. Check: the node, ElectrumX, the explorer and the pool are back; the watcher reports the feed connected, its distance behind the tip reaches 0 (the first catch-up reads about a day of blocks), and it has seen transactions. Then install the watch timer and prove one mail: stop the watcher, expect the mail; start it, expect the recovery.
  5. Switch sending on. Check first: the watcher holds no phones; it can reach Google's two hosts; the setting is in the watcher's own environment file. Then: the log says sending is on and the start-up request to Google succeeded; a made-up push address is answered 400, not 502; a real test phone registers.
- [ ] **Step 5: End to end on the emulator, with the settings file,** under the test package: turn the switch on; register (through the app's own code path, by restoring a test wallet) and, separately with a one-off script, the hash of a busy public address for the test phone's push address; a real notification with the fixed text arrives with the app closed. Then switch off and confirm the watcher no longer holds the phone. Nothing is spent.
- [ ] **Step 6: With the owner's permission to watch the emulator's traffic:** a fresh install with the switch never turned on makes no request to Google's messaging hosts over ten minutes. Without that permission, write that this was not verified.
- [ ] **Step 7: Hand over:** what was built, what each check covered, what was not tested (a real phone; phones without Google Play Services), every ruling made, and the open items.
