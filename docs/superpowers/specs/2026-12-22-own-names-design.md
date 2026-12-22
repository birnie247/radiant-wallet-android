# Lumen 1.7: show the wallet's own .rxd names

Written 2026-12-22 against `main` at bd9373d (1.6 merged, not yet released;
`package.json` still says 1.5.0). Approved by the owner on 2026-12-22, with "Show my names"
on by default and the held-elsewhere row kept. Changed by the owner on 2026-12-22, after the
final review: Home shows a count only, and "Show my names" starts off on another operator's
server (sections 4 and 5).

## Why

Since 1.6 Lumen can pay a name such as `ryan.rxd`. It cannot tell its own user "you can be
paid at `ryan.rxd`". Someone who registered a name in another wallet and opens the same
recovery phrase in Lumen sees a long address on Receive and nothing else.

## Goals

1. Find the names held by this wallet's addresses.
2. Count a name on Home, and offer it on Receive as a way to be paid, when, and only when,
   paying that name pays this wallet.
3. Send nothing to any server that the user has not been told about, and nothing at all
   when the feature is switched off.

## Not in 1.7

- Registering, renewing, re-pointing or transferring a name (2.1).
- A full "My names" screen with actions (2.1). 1.7 only displays.
- Names that pay this wallet but are held by someone else's address. They are not looked for.
- Pages for names on the explorer website (search by name, a page per name, names on an
  address page). Useful, and separate work in the explorer repository. 1.7 needs one small
  route there and nothing else.
- The Beam look (2.0), push notifications (1.8).

## What must never happen

- A name is shown as a way to pay this wallet when both lookup sources have not agreed
  that it pays an address derived from this wallet's keys.
- A name is shown as held by this wallet on one server's word alone.
- The wallet's addresses are sent to any host other than rxdexplorer.com, or are put in
  a URL, where web server logs would keep them.
- The wallet's addresses are sent to rxdexplorer.com by this feature while the wallet is on
  another operator's server and the user has not turned the feature on.
- Any request of this feature leaves the phone while the wallet is locked, or while the
  feature is switched off.
- The list of names, or the fact that the wallet has one, is written to storage.
- Anything in this feature becomes an input to building or signing a transaction.

## Facts this design rests on

Checked on 2026-12-22.

- A name is a mutable Glyph NFT. Two addresses matter: the address that **holds** the NFT,
  and the address the name **pays** (`attrs.target`, changed by re-pointing).
- They often differ. In the explorer's index, 478 of 4,204 registered names (11%) pay an
  address that is not the holder's. So "I hold it" does not mean "it pays me".
- RXinDexer answers "which names does this address hold" at `/wave/reverse/{address}`.
  Each hit carries `name`, `full_name`, `expires`, `status`, `zone.address` and `owner`.
  `status` is `active`, `grace`, `expired`, or `superseded` for a later duplicate of a
  name someone else registered first. `owner` is the holder as 22 hex characters: the
  first 11 bytes of the SHA-256 of the holder's P2PKH script, not reversed. A name lookup
  (`/wave/resolve`) reports the same `owner` field. Tried on
  one known public name that was re-pointed after registration, asking by the address
  that holds it now: the explorer's indexer and radiantcore.org gave the same single answer.
- The explorer website does not offer that question yet. It has only
  `GET /api/wave/resolve/:name` from 1.6.
- The wallet's own token list is not enough. After a re-point in Photonic the NFT can sit
  under a covenant script and drop out of the address's unspent list, which is what
  `scanTokens` in `src/lib/glyphs.ts` reads.
- Lumen restores a phrase under SLIP-44 coin type 512 or 0 (`src/lib/wallet.ts`), and
  Photonic uses coin type 0. So a Photonic phrase is expected to open the same addresses
  in Lumen, with any names they hold. Not tried with a real name.
- `ScanResult.addresses` (`src/lib/wallet.ts`) lists every derived address on both chains
  with a `used` flag. Receive shows `nextReceive`, a fresh address each time.
- `resolveName` in `src/lib/waveNames.ts` asks both sources and returns `agreed`, `single`,
  `conflict`, `notfound` or `unavailable`. The built app's content security policy
  (`vite.config.ts`) already allows both hosts.
- The explorer's JSON routes share a per-client limiter of 60 requests a minute.
- The explorer refuses every POST that comes from another site (a same-origin check on
  the `Origin` header, answering 403). The wallet's pages are another site to it.
- The wallet's default server is `wss://rxdexplorer.com`, so that operator already sees
  the wallet's addresses, unless the user chose another server in Settings.

## Approaches

| | A. Explorer finds, both confirm | B. Wallet's own token list, both confirm | C. Ask both servers who holds what |
|---|---|---|---|
| Finds re-pointed names | yes | no | yes |
| Who learns the address list | rxdexplorer.com, which usually has it already | nobody new | radiantcore.org as well |
| Server work | one explorer route | none | one explorer route |
| A lying finder can | hide a name. It cannot add one: see step 2 | n/a | the same |

**Chosen with the owner: A.** B is the smallest, but it misses exactly the people who have
re-pointed a name, and they are the ones most likely to care. C tells a second operator
which addresses belong together and buys nothing: finding a name is only a hint, and the
confirmation in step 2 already asks both sources, by name alone, who holds the name and
where it pays.

## Design

### 1. The explorer route (separate repository, separate pull request, built first)

In the rxdexplorer.com explorer repository, `glyph/routes/glyphRouter.js` and
`glyph/app/api/glyphApi.js`, beside the 1.6 route and in its style:

- `POST /api/wave/owned` with the body `{ "addresses": ["<a>", "<b>", …] }`, 1 to 25
  addresses. Duplicates count once. A POST, not a GET with the addresses in the URL, so
  the address list does not land in web server access logs. (My call.) The body is
  capped at 4 KB.
- The body is JSON text sent as `text/plain`, which is what a browser sends for a string
  body when no content type is set. That makes it a "simple" cross-site request with no
  preflight, so no `OPTIONS` handling is needed anywhere. The route reads the text and
  parses it itself.
- The explorer's same-origin check must let exactly this path through, and nothing else.
  That is safe for this route because it reads public chain data, uses no cookie or
  session, and changes nothing. It is a change to a security control, found after the
  design was approved; the owner said yes to it on 2026-12-22.
- Every address must be a base58 address of 25 to 40 characters (the base58 half of the
  pattern `addressTokens` uses; a 64-hex scripthash is not accepted here). Any bad
  address, none, more than 25, or a body that is not that shape: 400, and the indexer is
  not asked.
- The same "index is configured and at the chain tip" test as the 1.6 route
  (`waveIndexReady`). Not ready: 502.
- For each address, RXinDexer's `/wave/reverse/{address}?limit=100`, cached for 60 seconds.
  If any one of them fails, the whole answer is 502. A partial list must never look like
  a full one.
- Answer: `{ "names": [ { "name", "owner", "target", "expires", "status" } ] }`.
  `owner` is the address that was asked. `target` is the hit's `zone.address`. A hit
  is left out if it has no `name`, if its `full_name` does not end in `.rxd`, or if its
  `status` is anything but `active` or `grace`. That drops expired names and later
  duplicates of a name someone else holds. No other field of the indexer's answer is
  passed on.
- `Access-Control-Allow-Origin: *`, set before the limiter so a 429 is readable too.
- Its own limiter, 12 requests a minute per client, not the shared 60, and a cap across
  all clients.
- Tests in `tests/glyph.test.js` against the mock indexer.

Deploying it is the owner's go, as in 1.6. The wallet part is not released before it is
live. Until then the wallet finds no names and shows nothing, which is safe.

### 2. Finding and confirming, in the wallet

New `src/lib/ownNames.ts`, no React:

```
findOwnNames(asked, walletAddresses, { fetchImpl?, signal? }) ->
  { status: "ok", names: OwnName[] }
  { status: "unavailable" }

OwnName =
  { name: "ryan.rxd", paysYou: true,  address, expires?, inGrace }
  { name: "shop.rxd", paysYou: false, address }
```

- `asked`: the wallet's used addresses, receive chain first, then change, plus
  `nextReceive`, at most 100. `nextReceive` is included because it is the address the
  user hands out, and a name moved to it under a covenant script does not mark it used.
  `walletAddresses`: every address in `ScanResult.addresses`, used or not.
- **Find.** `POST https://rxdexplorer.com/api/wave/owned`, 25 addresses a request, with
  `cache: "no-store"` and the 6 second timeout `waveNames.ts` uses. A request that fails,
  times out, or returns anything but the shape above makes the whole result
  `unavailable`.
- An entry is kept only if its `name` matches the 1.6 label pattern, its `owner` is one
  of the addresses in that request, and its `status` is `active` or `grace`. Everything
  else is dropped without comment. One entry per name. At most 20 names go on.
- **Confirm.** Each kept name goes through `resolveName`, two at a time. `resolveName`
  gains one optional field on `agreed`: `owner`, present only when both sources reported
  the same 22-hex value. Nothing else about it changes, and the Send screens ignore it.
  - `agreed`, with an `owner` equal to the holder value computed from the address that
    was asked (see Facts): the name is held by this wallet. If its address is in
    `walletAddresses`, `paysYou: true` with `expires` and `inGrace` from that result.
    If not, `paysYou: false`.
  - `agreed` with no `owner` or a different one, `conflict`, `notfound`: the name is
    left out. These are definite answers.
  - `single` or `unavailable`, meaning a source stayed silent: the whole result is
    `unavailable`. A slow server must not make a name vanish from the screen.
- Nothing from the find step is trusted beyond "worth confirming". Holder, paying
  address and expiry all come from the confirm step, where both sources must agree.
- Result sorted by name.
- Known limit: an address that has never received anything except a name moved to it
  under a covenant script, and is not `nextReceive`, is not asked about.

### 3. When it runs, and where the result lives

- After a wallet scan finishes while unlocked, if the feature is on, and not more than
  once in 10 minutes unless the set of used addresses changed. If the phone's clock now
  reads earlier than the last check, a new check is due at once.
- The result is held in memory with the session and dropped on lock. Nothing is stored.
- `unavailable` keeps what this session already showed, if anything, for at most 60 minutes
  after the names were last confirmed; names confirmed longer ago than that are not shown.
  A clock set back counts as fresh. It never shows an
  error: with nothing to keep, the screens simply have no name section. An
  `unavailable` run does not start the 10 minute wait: the next scan tries again, though
  not within one minute of the last try.
- A name confirmed as not in grace whose expiry has passed since it was confirmed is shown as
  in grace: the 30 day grace period starts at the expiry. A name whose expiry was already
  past when it was confirmed has ended.
- While the first check runs, nothing is shown. No spinner, no placeholder.

### 4. The switch

A second switch in Settings under Names, "Show my names", stored beside "Look up .rxd
names" in `localStorage` and validated on read. Its hint says what is sent:

> On: After unlocking, and again as the wallet refreshes, the wallet asks rxdexplorer.com
> which names your used addresses and your current receive address hold, so that server
> sees those addresses together. Each name found is then checked with rxdexplorer.com and
> radiantcore.org, so both see which names your wallet holds.
> Off: Nothing is asked and no name is shown. Turning this on sends your used addresses and
> your current receive address to rxdexplorer.com.

"Show my names" does nothing while "Look up .rxd names" is off, and says so.

Until the user presses the switch, it is on only while the wallet is connected to a server
run by the default operator, rxdexplorer.com, which most wallets use and which sees their
addresses already. On another operator's server it starts off until the user turns it on:
their addresses would newly reach rxdexplorer.com, which the hint and the privacy wording
say. Once pressed, the stored choice wins on every server. If the server the user chose cannot
be reached and the wallet connects to the default server by itself, the feature is on for
that session unless the user had turned it off; that server has already seen the wallet's
addresses by then. Decided by the owner on
2026-12-22, after the final review; before that it was on by default everywhere.

### 5. Home

One line under the balance: "1 name pays this wallet", or "3 names pay this wallet". It
counts the names that pay this wallet and have not ended. Home shows a count only, never a
name: anyone can send a name to a wallet, so a stranger could choose text shown under the
balance. Decided by the owner on 2026-12-22, after the final review. Tapping it opens
Receive. No name that pays the wallet: no line.

### 6. Receive

The fresh address, its QR code and its text stay first and unchanged. Below them:

- **"Or get paid by name"**, one row per name that pays this wallet:
  - the name and a "Copy name" button;
  - "Pays `<address>`, an address in this wallet";
  - "Registered until 14 March 2028";
  - within 30 days of expiry: "Expires in 12 days. Lumen cannot renew names yet.";
  - `inGrace`: "This name has expired and is in its 30 day grace period."
  - past its expiry and not in grace: "This name's registration has ended.", no copy button, not counted on Home.
- One sentence under the rows: "A name always pays the same address, so people who pay
  it can see each other's payments. The address above is new each time."
- Then: "Anyone can send a name to your wallet. Hand out only a name you registered yourself."
- For a name the wallet holds that pays somewhere else, a quieter row: "You hold
  `shop.rxd`, but it pays `<address>`, which is not in this wallet. Payments to it do not
  arrive here." No copy button. Kept by the owner's decision: one name in nine is in
  this state, and a holder would otherwise assume the name pays them.

The QR code keeps encoding the fresh address. A code for the name is not added.

### 7. Wording that has to change

- `docs/privacy-policy.html`, its standalone copy, the README's privacy section and the
  Data safety answers in `docs/STORE-LISTING.md` gain what the switch hint says.
- Release notes `docs/release-notes-1.7.0.md`.

The owner approves this wording before release.

## Checks

- **Explorer, failing tests first:** one address with a name; several addresses; an
  address with none; 26 addresses and a malformed one are 400 with the indexer not asked;
  indexer down for one address of three is 502; index not at the tip is 502 with the
  indexer not asked; hits with no name, `expired` and `superseded` are left out; only the
  five fields come back; a GET to the path is not answered by this route; a cross-site
  POST to this path is let through and a cross-site POST to any other path is still
  refused with 403; the CORS header is present on 200, 400, 429 and 502.
- **Wallet, failing tests first** (`npm run check:names`): pays you; held but pays
  elsewhere; `conflict` and `notfound` are left out; a silent source during confirmation
  makes the run `unavailable`; find step down is `unavailable`; an entry whose owner was
  not asked is dropped; a name the finder claims but whose `owner` at the two sources is
  someone else's is left out; the two sources disagreeing on `owner` leaves it out; the
  same name twice gives one row; a name with look-alike Unicode is dropped; 1,000
  entries returned still confirms at most 20; 60 addresses make 3 requests and 130
  addresses make 4; `nextReceive` is asked; no URL contains an address; no request to
  radiantcore.org contains an address.
- **Flow checks** (`npm run check:flows`), with fake answers: Home counts the name after
  unlock, without showing it, and Receive lists it; on another operator's server nothing is
  asked until the user turns the switch on; the held-elsewhere row; the switch off means no request
  leaves the page and nothing is shown; "Look up .rxd names" off does the same; locking
  drops the names; the two sources disagreeing shows nothing; the find step down shows
  nothing and no error; a name already shown stays when a later check is `unavailable`,
  and is gone once it was confirmed more than 60 minutes ago;
  the content security policy check still passes.
- **Live, read only, after the route is deployed:** run `findOwnNames` against the real
  servers with a known public holder address standing in for a wallet address, and expect
  its name back, confirmed. No keys, no payment.
- **Emulator**, in the separate test package only: a fresh wallet shows no name line and
  no name section, and Home and Receive are otherwise unchanged.
- **A phone with a wallet that holds a name:** only possible if the owner has one. Not
  covered otherwise, and the release notes say so.

All existing CI checks stay green.

## Left to the builder

- Whether the find step and the 1.6 lookup share a small fetch helper. Share only if it
  removes real duplication.
- Where in `App.tsx` the check hangs off the scan, and how the 10 minute rule is kept.
- Date formatting, reusing what the Send screens use for "Registered until".
- Exact copy, within the meanings given above.

## Open, for the owner

0. Decided 2026-12-22: the one path `POST /api/wave/owned` is let through the explorer's
   same-origin check. The alternative, a GET with the addresses in the URL, was not chosen.
1. Decided 2026-12-22: "Show my names" is on by default. Changed 2026-12-22, after the final
   review: it starts off on another operator's server until the user turns it on, and Home
   shows a count only.
2. Decided 2026-12-22: the held-elsewhere row on Receive is kept.
3. The wording in section 7.
4. The explorer route: merge and deploy are the owner's go.
5. Releases: 1.6.0 was merged but never released. Either release it on its own first, or
   let 1.7.0 be the first release that carries both.
