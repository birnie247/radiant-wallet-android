# Lumen 1.8: payment notifications

Written 2026-12-22 against `main` at 1e11819 (1.6 and 1.7 merged, not yet released;
`package.json` still says 1.5.0). Approved by the owner on 2026-12-22, including the
node's read-only interface and the limit of one notification a minute per phone.

Decided by the owner so far, all on 2026-12-22 unless dated otherwise:

- Notifications are pushed from the developer's own server through Google's push service
  (Firebase Cloud Messaging), chosen on 2026-12-21 over a check the phone runs by itself.
- A notification is sent for an incoming payment only: RXD or a token arriving at one of
  the wallet's addresses, once per transaction, when it is first seen. The wallet's own
  sends stay silent.
- The phone registers with the developer's server through two new exact paths on
  rxdexplorer.com, which the explorer lets through its cross-site check and passes on
  (approach A below).
- The server learns of payments by reading every new transaction once and looking it up in
  its own table, not by one ElectrumX subscription per address, so that 10,000 phones cost
  it little. This needs the node's transaction feed switched on, which means one restart of
  the node at deploy.

- A third node setting in that same restart: the node's read-only interface (section 1).
- At most one notification a minute per phone (section 1).

## Why

Lumen shows a payment only while it is open. Someone waiting to be paid has to keep opening
the wallet and unlocking it. The point of 1.8 is to learn that something arrived without
opening the wallet, and to learn nothing more than that from a locked screen.

## Goals

1. With notifications turned on, the phone shows a notification within about a minute of an
   incoming payment being seen by the network, while the app is closed or locked.
2. The notification says only "New activity in your wallet". Tapping it opens the app,
   which asks for the fingerprint or passphrase as always.
3. Nothing about the wallet goes to the developer's server or to Google for this feature
   until the user turns it on. It is off by default for everyone.
4. Turning it off removes what the server kept, and it removes itself after 45 days if the
   phone stops checking in.
5. The server side keeps working at 10,000 registered phones without adding load to
   ElectrumX in proportion to them.

## Not in 1.8

- Amounts, sender names, token names or any other detail in a notification. (A later step
  could add amounts that only the phone can read.)
- A second notification when a payment confirms.
- Notifications on phones without Google Play Services, and the phone-side check that
  would serve them.
- iOS.
- Notifications about anything else: names about to expire, price, news.
- A list of past notifications inside the app, or muting single addresses.

## What must never happen

- Any request to the developer's server or to Google for this feature while the switch has
  never been on: no push address is asked for, nothing is registered.
- A notification that shows an amount, an address, a name or a token.
- The recovery phrase, a private key or the passphrase being read, needed or sent. The
  phone sends hashes of addresses and its push address, nothing else.
- The watcher holding a login to the node, or any way to change it. It only reads.
- A push address or an address hash in any log, on the server or on the phone.
- A failure of this feature delaying or blocking unlock, refresh or sending.
- Silence being read as "nothing arrived". The app says that a missing notification proves
  nothing.
- A registration that lives forever on the server.

## Facts this design rests on

Checked on 2026-12-22.

- The open app already watches its addresses in a hashed form: for each address the
  ElectrumX script hash of the plain payment script, and of the NFT and token forms with
  their references zeroed (`src/lib/liveUpdates.ts`, `tokenScriptHashesFor` in
  `src/lib/glyphs.ts`). `watchTargets` picks the addresses: every used one, plus the next
  three unused.
- The hashing functions (`scriptHash`, `zeroRefs`, the script builders) come from
  `@radiant-core/sdk`, which the server side can use too, so both sides hash the same way.
- `@capacitor/push-notifications` 8.1.4 fits the wallet's Capacitor 8.7 (it asks for
  `@capacitor/core` 8.0.0 or later). Its 9.x line needs Capacitor 9.
- The Android project already applies Google's services plugin only when
  `android/app/google-services.json` exists, and builds without it.
- The app's network allow-list already includes `https://rxdexplorer.com`.
- The explorer refuses every cross-site POST except exactly `POST /api/wave/owned`
  (added in 1.7). A request with a `text/plain` body needs no preflight from a browser or
  WebView.
- Firebase Cloud Messaging has no charge on any Firebase plan, and the free plan needs no
  payment details. Sending needs a server key from a Firebase project.
- The node's `radiantd` is built with the publish feed for new transactions and blocks
  (ZMQ). The feed is not switched on today. It is read-only and needs no login. Like every
  such feed it can drop messages, also while connected, when the reader falls behind; each
  message carries a sequence number so that a gap can be seen.
- `radiantd` also has a read-only interface (`rest`) on its loopback port that serves
  blocks, transactions and the mempool. It is not switched on today. (Found at the deploy:
  on Radiant Core 3.1.2 it asks for the RPC login unless `restauth=0` is also set. The
  watcher holds no login, so the node runs with `rest=1` and `restauth=0`.) The
  node keeps a full transaction index, so any earlier transaction can be read through it.
- Both ways of deleting a wallet in the app (`src/screens/Settings.tsx`,
  `src/screens/Unlock.tsx`) clear the app's whole storage and reload.
- The app holds off auto-lock while Android's camera prompt is open (`beginSystemPrompt`);
  any other Android prompt would lock the wallet the same way the camera prompt used to.
- `android/.gitignore` has its `google-services.json` line commented out, so today the
  file would not be ignored.
- Google delivers a normal-priority message late to a sleeping phone; only a
  high-priority one wakes it. An app the user has force-stopped receives nothing until it
  is opened again.
- This ElectrumX version throttles and then drops a client that asks for too much, which
  is why one subscription per address does not hold at thousands of phones.

## Approaches

**A. The phone registers with the developer's server, through the explorer (chosen).** A
small service on the server keeps a table of push address to address hashes. The phone
reaches it through two exact paths under `rxdexplorer.com/api`, which the explorer passes
on. No change to the edge of the site. Costs: two more exact paths in the explorer's
cross-site check, and the server holds a table linking a phone to its addresses.

**B. The same service with its own entrance at the edge of the site.** The explorer stays
untouched and needs no exception. Costs: a change to the live edge configuration and the
node's firewall, the riskiest part of the setup to touch.

**C. Google's topics.** The phone subscribes at Google to one channel per address, and the
server publishes every payment on the chain to the matching channel. No entrance and no
table on the server. Cost: Google, not the developer's server, then holds the link between
a phone and its addresses, and that cannot be taken back.

**How the server learns of payments**, within A: either one ElectrumX subscription per
address hash, or reading every new transaction once. The first costs ElectrumX one to two
million subscriptions at 10,000 phones and was dropped. The second is chosen: its cost
follows the chain's traffic, not the number of phones.

The owner picked A with the transaction feed: the entrance is narrow, the watcher behind it
has no power over the node, and the address link stays off Google.

## Design

### 1. The watcher (developer's server, separate repository, built first)

One small service, running once, beside the node. It is written for Node.js so that it
hashes scripts with the same SDK functions as the wallet.

**What it keeps** (one small database file on the server's data disk):

- per phone: the push address, the set of address hashes (64 hex each, at most 600), and
  when the phone last registered;
- per phone: the transaction ids it has already notified, for 30 days;
- the last block it finished.

It holds the whole hash set in memory for lookups and rebuilds it from the file at start.

**What it reads**, all on the server itself and all read-only:

- the node's publish feed: every transaction as it enters the mempool, and every new block
  in full;
- the node's read-only interface, for the scripts a transaction's inputs spend, for
  rereading a block or the mempool after a gap, and for the node's current tip.

It does not use ElectrumX. It has no login to the node, and it listens only on the
server's own loopback interface (it shares the host's network with the explorer).

**For each transaction it reads:**

1. For every output, hash its script as it is and with references zeroed. Look both
   hashes up in the table. No phone matches: done.
2. For each phone that matches, if that phone was already notified for this transaction
   id: done.
3. If the watcher first saw this transaction before the phone registered the matching
   hash: record it as handled and send nothing. (The watcher remembers when it first saw
   each transaction of the last 48 hours. This is what keeps a payment that was already
   waiting to confirm when the phone registered, or when Google changed its push address,
   from notifying later.)
4. Look up the scripts the transaction's inputs spend. If any of them hashes to something
   in that phone's set, the transaction is the wallet's own: record it as handled and send
   nothing. If the lookup fails, try again for up to 10 minutes, then treat the
   transaction as incoming: a needless notification is the smaller harm.
5. Otherwise send one notification to that phone and record the transaction id.

A script that cannot be parsed is skipped, output by output; it must never stop the
watcher.

**Quiet period.** At most one notification a minute per phone. A payment that
arrives inside that minute is recorded as handled without a notification of its own. The
text is the same for every payment, so nothing is lost on screen, and a flood of tiny
payments cannot make a phone buzz without end.

**Gaps.** The feed does not replay, and it can drop messages while connected. The watcher
checks the feed's sequence numbers. After a gap, and at every start, it rereads through the
node's read-only interface: the blocks since the last one it finished, at most 24 hours
back, and the current mempool. Their transactions are treated the same way. Anything older
is skipped without a notification.

**Sending.** Firebase's HTTP v1 interface with a server key that lives only on the server.
The message is a notification message with fixed content, sent at high priority so that a
sleeping phone is woken (section 4). When Google answers
that a push address is no longer registered, the phone's row is deleted. Other failures are
retried a few times with growing waits, then dropped; a dropped notification is not sent
late.

**Sending switched off** (how the watcher is first deployed). The watcher reads the chain
and records what it sees, calls Google for nothing, and takes no registrations (503), so
that it holds no phone that Google never checked. Its status answer says that sending is
off, and a send it did not make is counted as skipped, never as sent (decided during the
build, 2026-12-23, after the final review).

**Clean-up.** A phone that has not registered for 45 days is deleted. Notified transaction
ids older than 30 days are deleted.

**Limits.** At most 20,000 phones and at most 3 million hashes in total (operator
settings); at 80% of either the operator is alerted. At most 120 registrations a minute in
total. Over any of them, registrations are refused and existing phones are unaffected. The
phone table is to stay well within 1 GB of memory and 2 GB of disk at those limits, which
rules out keeping every hash as a text string (measured during the build: about 400 MB).
The service as a whole is allowed 6 GB: reading a block needs about 15 times the block's
size, and the chain's largest valid block is 256 MB (decided during the build, 2026-12-23;
the first figure here was 1 GB for everything).

**Health.** A loopback-only status answer (feed connected, last block finished, phones,
sends and failures in the last hour) and an alert to the operator when the watcher's last
finished block stays more than three blocks behind the node's own tip for ten minutes, or
sends keep failing: if the watcher stops, notifications stop silently, and nothing in the
app can tell. (Quiet on the feed alone is no sign of trouble: gaps of more than ten minutes
between blocks are common.)

**Logs.** Counts and error kinds only. Never a push address, never an address hash, never a
transaction id together with a phone.

### 2. The two routes (explorer, same repository as the watcher)

Both are POSTs with a `text/plain` body holding JSON, as in 1.7, so that a WebView needs no
preflight and nothing sensitive is in a URL.

`POST https://rxdexplorer.com/api/push/register`
- Body: `{"token":"<push address>","hashes":["<64 hex>", ...]}`. `token`: 1 to 4,096
  characters of `A-Z a-z 0-9 _ : -`. `hashes`: 1 to 600, each exactly 64 lowercase hex, no
  repeats. Body at most 64 KB.
- Meaning: this phone now watches exactly these hashes. It replaces whatever the phone had.
- A push address the watcher has not seen before is checked with Google first (a dry run
  that sends nothing). One Google does not accept is refused.
- Registering never notifies about anything already on the chain.
- Answer: 200 `{"watching": <count>}`.

`POST https://rxdexplorer.com/api/push/unregister`
- Body: `{"token":"<push address>"}`.
- Answer: 200 `{"watching": 0}`, whether or not the phone was known.

Both: 400 `{"error":"Invalid request"}` for a body that does not fit; 429 past 6 requests a
minute from one client; 502 when the watcher or Google cannot be reached; 503 when the
watcher is full or over its total rate. Every answer carries
`Access-Control-Allow-Origin: *`, the rate-limited ones too.

The explorer's cross-site check lets exactly these two more paths through, by method and
exact path, as it does `POST /api/wave/owned`. The reasoning differs from 1.7 and is
recorded here: these two do change something, but neither uses a cookie or a session, and
the only thing that decides what changes is the push address in the body, which a forged
request from another site does not know.

The explorer only validates the shape, limits the rate and passes the body on to the
watcher on the loopback interface. It keeps and logs nothing of it.

### 3. The app

**Dependency.** `@capacitor/push-notifications` on its 8.1 line. Firebase's messaging
library comes with it. No analytics library is added, and the manifest switches off
Firebase's automatic start (`firebase_messaging_auto_init_enabled` false) so that no push
address exists until the user asks for one.

**The settings file.** `android/app/google-services.json` comes from the owner's Firebase
project and is not committed: the repository is public, and a build without the file still
works, without notifications. An ignore rule is added so that it cannot be committed by
accident. The release script refuses to make a release build without it. A build without
it shows "This build cannot receive push notifications." in place of the button (decided
during the build, 2026-12-22) and never calls the plugin. The file must list every
package name that is ever built with it, or Google's build plugin stops the build: `com.rxdexplorer.lumen`, `com.rxdexplorer.lumen.debug` and
the emulator test package `com.rxdexplorer.lumen.scantest`.

**The switch.** A new Settings section "Notifications", between Display and Names, with one
button. Off by default. No prompt at first start.

> Off: **Turn on payment notifications**
> Nothing is sent. Turning this on gets this phone a push address from Google and sends it
> to rxdexplorer.com with your wallet's addresses in hashed form. That server keeps them
> until you turn this off, so that it can notify you when a payment arrives.

> On: **Turn off payment notifications**
> rxdexplorer.com keeps this phone's push address with your wallet's addresses in hashed
> form, and asks Google to notify this phone when a payment arrives. The notification says
> only "New activity in your wallet". A missing notification does not mean no payment:
> open the wallet to be sure.

Other states, shown in place of the hint's first sentence:
- Android refused the permission: "Notifications are blocked for Lumen in Android's
  settings." The switch stays off.
- No push address could be had (no Google Play Services, or Google unreachable): "This
  phone could not get a push address from Google." The switch stays off.
- On, but the server has not accepted the registration yet: "On. The server has not
  confirmed yet; the wallet will try again."
- Off, but the server has not been told yet: "Off. The server has not been told yet, so a
  notification can still arrive; the wallet will keep trying."

**Turning it on.** Ask Android for the notification permission (Android 13 and later), ask
the plugin for a push address, then register (below). The switch shows on only once the
permission is given and a push address exists. Android's permission prompt is wrapped the
way the camera prompt is, so that it does not lock the wallet. Turning it on drops a
"still to unregister" push address only when it is the same as the new one, whose
registration replaces it. Any other one is kept and sent as before, also while the switch
is on, and sending it changes nothing about the new one (decided during the build,
2026-12-22).

**What is registered.** For the addresses `watchTargets` picks from the current scan
(every used address and the next three unused), the same three hashes per address that the
open app watches. Unused addresses first, then used ones from the newest to the oldest, cut
at 600 hashes. A wallet with more than about 200 used addresses is therefore not watched on
its oldest ones; the hint does not say so, the release notes do.

**When it registers.** While unlocked, after a scan, if the switch is on and any of these
holds: the push address changed, the list of hashes changed, or the last accepted
registration is more than 7 days old. Not more than once a minute. A refused or failed
registration is tried again after the next scan, no sooner than a minute later. Nothing is
shown as an error on Home for this. An explicit press of the switch registers at once,
whatever the one-minute wait says (decided during the build, 2026-12-22).

**Turning it off, or deleting the wallet.** Store the switch as off first, so that closing
the app loses nothing, then send `unregister`, then ask the plugin to give the push address
up (decided during the build, 2026-12-22). If the server could not be reached, the
push address is kept under a "still to unregister" key and sent again at every app start
and after every refresh while the app is open (this needs no unlock: it holds no address),
until the server answers. A 400 counts as an answer: the server holds nothing for a push
address it refuses (decided during the build, 2026-12-22). Until then Settings shows the
"has not been told yet" text.
Both ways of deleting a wallet clear the app's whole storage: they send `unregister` first
and carry the "still to unregister" key across the clearing. While a deletion waits for the
server, the busy sheet says "Deleting the wallet…" (new on-screen text, decided during the
build, 2026-12-22; the owner approves the wording).

**Blocked later in Android's settings.** At every unlock the app asks Android whether it
may still show notifications. The app's own plugin asks, both for the app and for the
Payments channel; a failure to ask changes nothing (decided during the build, 2026-12-22).
If the answer is no, it treats that as the switch being turned off:
it unregisters, gives the push address up, and shows "Notifications are blocked for Lumen
in Android's settings." The server must not keep a phone's addresses for notifications the
phone will not show.

**Locked.** A locked wallet knows no address, so it registers nothing. Google can change
the push address at any time, and the plugin only reports the change while the app is
running. So at every unlock with the switch on, the app asks the plugin for the current
push address and registers again if it differs. Until that unlock, notifications do not
arrive. The old row dies when Google reports it gone, or after 45 days.

**Another wallet, another address set.** The next scan gives a different list, and the
registration replaces the old one.

**What the phone stores.** Four keys in the app's ordinary storage, none of them a secret
of the wallet: whether the switch is on; the last accepted registration as the push
address, a SHA-256 of the hash list and a time; the "still to unregister" push address, or
several when the switch was turned on and off again before the server could be told; and a
flag that Google's library was asked for a push address. With the switch off, the flag
means that the push address is still to be given up, so that a later start does it if the
app was closed in between (decided during the build, 2026-12-22). No address and no address
hash is stored.

**Another server.** The switch works the same whichever ElectrumX server the wallet uses.
The hint already says the addresses go to rxdexplorer.com.

**App open.** Android shows nothing while Lumen is in front; the open app already refreshes
by itself. On the Unlock screen nothing is shown either, and the payment is there after
unlocking.

### 4. The notification

- Title: `Lumen`. Text: `New activity in your wallet`.
- One notification at a time: a new one replaces the one still showing (same tag).
- Its own channel, "Payments", so that the user can silence it in Android's settings.
- High priority, and kept by Google for at most a day if the phone is offline.
- Tapping it opens the app at its normal start.
- The small icon is a new single-colour drawing of the app's mark, made for the status
  bar. (The launcher's own foreground image is padded for a launcher tile and would show
  too small; the stock Android placeholder in the project must not be used.)

Known limits, for the release notes: an app the user has force-stopped gets no
notification until it is opened again; a wallet with more than about 200 used addresses is
not watched on its oldest ones, and a payment it sends from those may notify as if it were
incoming; after Google changes the push address, notifications pause until the next unlock.

Known limits of turning it off (decided during the build, 2026-12-22): when no push address
is known and Google gives none, the server is told nothing, and its row goes when Google
reports the address gone, or after 45 days. A registration the phone stopped waiting for can still be stored by
the server after the unregister was answered; that row ends the same way.

### 5. Who learns what

| | Before the switch is on | With the switch on |
|---|---|---|
| Developer's server | nothing for this feature | the phone's push address, its address hashes, when it last registered; which transactions it notified, for 30 days |
| Google | nothing for this feature | that this phone runs Lumen with notifications on, and the time of every notification sent to it. Because the chain is public, the time alone can hint at which payment was the user's |
| Anyone else | nothing | nothing |

An address hash is not a secret: anyone can compute it from an address, and the default
server sees the wallet's addresses already. What is new is that a server keeps them, linked
to a phone, while the app is closed, and for someone who uses another ElectrumX server the
addresses newly reach rxdexplorer.com.

### 6. Wording that has to change

The privacy policy (both copies), the README, the store listing with its data-safety notes
and the release notes must say, in plain words: that the app can now register with a server
of the developer's; what that server keeps and for how long; that Google's messaging
library is in the app and issues a push address only when the switch is turned on; what
Google can see; that the policy's sentences "no backend", "no accounts" and "gives you no
identifier" are no longer true as they stand once the switch is on. The owner approves the
wording before release.

## Build order

1. The watcher and the two routes, with a stand-in for Google and a stand-in feed, in the
   developer's server repository. Deployed switched off.
2. The owner creates the Firebase project and adds the three package names (section 3).
   The server key goes onto the server without being shown, pasted or committed anywhere.
   The settings file goes onto the machine that builds releases.
3. The node's publish feed and read-only interface are switched on: three settings and one
   restart of the node, at a time the owner picks. Before that, the node's RPC is confirmed
   to be reachable from the loopback address only. After it, the watch timer that mails the
   operator is installed and proven with one mail. Then sending is switched on.
4. The app.
5. The documents.
6. End to end on an emulator with Google Play Services, under a separate test package:
   the test phone registers the hash of a busy public address, so that a real notification
   arrives without spending anything.

## Checks

- **Watcher**, with a stand-in feed, stand-in answers from the node and a stand-in for Google:
  an incoming payment notifies once; the same transaction seen again in a block does not
  notify again; the wallet's own send is silent; a payment from the wallet to itself is
  silent; a token arriving notifies; a transaction paying two phones notifies each once;
  registering does not notify about the past; a replaced registration stops watching what
  it dropped; a push address Google reports gone is deleted; 45-day and 30-day clean-up;
  catch-up after downtime notifies once and skips what is older than 24 hours; a gap in the
  feed's sequence numbers is repaired by rereading; a payment already waiting to confirm
  when the phone registered does not notify when it confirms; a failed input lookup is
  retried and then notifies; a script that cannot be parsed is skipped and the next
  transaction is still handled; the quiet period; the limits; the log holds no push address
  and no hash.
- **Hashes agree.** The same vectors (an address, its three hashes) pass in the wallet's
  checks and in the watcher's tests.
- **Routes:** shapes refused before the watcher is asked; the cross-site check lets exactly
  these two through and still refuses a cross-site POST to a neighbouring path; a readable
  429.
- **App**, in the flow checks with a stand-in plugin and stand-in server: off by default,
  and then the plugin is never called and no request is sent; turning on asks for
  permission, gets a push address and registers exactly the expected hashes; permission
  refused; no push address; a refused registration is tried again and shows the "not
  confirmed" text; a changed address list registers again, an unchanged one does not;
  turning off unregisters and gives the push address up; a failed unregister shows its text
  and is sent again at the next start, also after the wallet was deleted; turning on again
  drops a waiting unregister of the same push address and still sends one of another;
  deleting the wallet unregisters, by both ways of deleting;
  notifications blocked in Android's settings turns the feature off at the next unlock; the
  permission prompt does not lock the wallet; a changed push address is registered at the
  next unlock; locking sends nothing; a build without the settings file shows its sentence
  and never calls the plugin.
- **Release gate:** a real notification on the emulator as in step 6 of the build order; no
  request to Google's messaging hosts from a fresh install with the switch never turned on
  (this needs the owner's permission to watch the emulator's traffic, as in 1.6).

## Left to the builder

- The watcher's internal layout, its database, how it walks blocks after downtime, the
  exact retry waits.
- Which service file or container runs it, and how the operator alert is delivered (both
  described in the server repository, not here).
- The names of the app's four storage keys and the module layout.
- Confirming from the plugin's source that it asks Google for a push address only when
  `register()` is called, and what it does in a build without the settings file.
- Exact Android resources for the channel and icon.

## Open, for the owner

1. Approved on 2026-12-22, items 4 and 5 included.
2. Create the Firebase project, under a Google account of the owner's choosing, when step 2
   of the build order is reached.
3. The node restart in step 3, at a time of the owner's choosing.
4. A third node setting in the same restart: the node's read-only interface (`rest`), on
   its loopback port only. It lets the watcher read blocks, earlier transactions and the
   mempool without any login and without leaning on ElectrumX. Without it, the watcher
   would need either a login to the node or thousands of small ElectrumX requests after
   every gap.
5. At most one notification a minute per phone (section 1). It bends "once per
   transaction" so that a flood of tiny payments cannot make a phone buzz without end.
6. The notification text and the Settings wording in sections 3 and 4, including the four
   state sentences.
7. The wording in the documents (section 6), when written.
8. Whether the settings file stays out of the repository (this design says yes).
