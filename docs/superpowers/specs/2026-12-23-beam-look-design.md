# Lumen 2.0: the Beam look (design)

**Status: approved by the owner on 23 December 2026**, after seeing the mock screens
("looks great lets build it"). Written from the plan the owner chose on 21 December
("Beam only") and a read of the code at `61e39fc`. The owner did not go through the seven
decisions one by one: each stands as this document assumed it, and they are listed under
"Decisions". The mock screens showed the visible ones (recent recipients, the theme
choice, hide balance, the Activity tab).

## Why

Lumen today copies radiantblockchain.org: black, cyan, Inter, thin borders. It is tidy
and looks like most dark crypto sites. Home doubles as a diagnostics page, icons are text
characters (⚙ ◈ ▣ ↑ ↓), there is no fixed navigation, and Settings is one 1,249-line
scroll.

Two things belong only to Lumen. It proves what it shows, by checking block proofs on the
phone. And its name is a unit of light, on a chain whose smallest unit is the photon. The
whole look rests on one idea: **light means verified.**

## What the owner chose

"Beam": today's black and cyan, plus the cream of the Radiant mark for money. The balance
sits on a line of light that is lit while the chain is verified and grey when it is not.
No "Spectrum" address patterns. The launcher name does not change.

## Goals

1. A fixed bottom bar: Home, Tokens, Scan, Activity, Settings.
2. Home shows the balance on the line of light, two actions (Send, Receive) and recent
   activity. The proof details move behind a "Verified to block N" chip.
3. A drawn icon set replaces the text characters.
4. Send becomes three steps: who, how much, review.
5. Settings becomes pages instead of one scroll.
6. One moment of motion: the line pulses, with a short vibration, when a payment lands.
7. Tap the balance to hide it.
8. Both themes stay. Dark leads.

## Not in 2.0

- No change to keys, signing, fee selection, token safety, servers or anything the
  server side does.
- Registering, renewing or re-pointing names. That is 2.1, built once, in the new look.
- Notifications that show an amount or a sender. The server would have to learn amounts
  and pass them through Google, which is a privacy decision of its own.
- Spectrum patterns, a launcher rename, a tablet layout, new languages.

## What would make it a failure

- **Hiding a warning.** Today Home shows a refresh error, a disagreement between servers
  and unusual token outputs as notices. Moving proof details behind a chip must not move
  those out of sight. When something is not verified, the line goes grey and the reason
  is written on Home, not behind a tap.
- **Weakening Send.** The review step shows figures read from the signed transaction, not
  from the form. It first checks whether an earlier payment went out and looks the name
  up again. It cannot be dismissed while it is working, and it ignores touches that pass
  through an overlay. All of that stays, whatever the steps look like.
- **Losing the checks.** The 515 flow checks are the wallet's safety net. A redesign that
  leaves them red for weeks, or deletes the awkward ones, has failed.
- **Decoration.** More than one moving thing, gradients as wallpaper, or cream used for
  anything but money.

## What the code says (read at `61e39fc`)

- **No router and no history.** One `useState<Screen>` in `src/App.tsx`; every back
  button names its target by hand. Android's Back button is not handled at all. A bottom
  bar and multi-page Settings need a small history and Back handling
  (`@capacitor/app`, not a dependency today).
- **One stylesheet** (`src/styles.css`, 1,029 lines) with colour and radius variables in
  `:root`, about 59 inline styles in the screens, no type-size variables. Dark is the
  default and light follows the system; there is no switch in the app.
- **Icons are characters** in about ten files. There is no icon component.
- **Send** is one form, then a review sheet, then a sent view. Token sending is a
  similar form in separate code (`TokenSend.tsx`, 501 lines).
- **Settings** holds nine sections and all their sheets and state in one component.
- **The checks find things by visible text.** `click(label)` takes the last button with
  exactly that text, `has(text)` searches the whole page, and there are no test ids.
  About 188 clicks, 94 fills and 213 text tests. "Review transaction" is clicked 15
  times, and Settings is opened about 50 times. A bar whose tabs are labelled Send,
  Tokens or Settings would capture clicks meant for other buttons.
- **Accessibility gaps today:** back and close buttons without labels, no visible focus
  ring, no reduced-motion rule, sheets without dialog roles, pinch zoom switched off.
- **Cream on white is invisible**, as the icon generator already knows. In the light
  theme, money needs a darker ink of the same family.

## Approaches

**A. Slices on main, checks green after each (assumed).** First move the checks'
navigation into a few shared helpers, with no change to the app. Then land the look in
slices, each one reviewable and each leaving all checks green: colours, type and icons;
the bar and Activity; Home; Send; Settings; motion. Released once, as 2.0, when the last
slice is in.
*Costs:* for a while main mixes old and new screens. Nothing is released from that
state.

**B. One long branch.** Redesign every screen together and repair the checks at the
end. *Costs:* weeks without the safety net, one review too large to read, and every fix
on main has to be carried across.

**C. A second interface behind a switch.** Build the new screens beside the old ones and
flip when ready. *Costs:* two copies of Send and Settings in a wallet, twice the code to
review, and the risk that a fix lands in only one.

A is the only one that keeps the checks meaningful throughout. B and C are listed
because they are the usual ways; neither fits a wallet.

## The design

### The line of light

One component, under the balance, with four states. Each state has words beside it, so
colour is never the only signal.

| State | Line | Words |
| --- | --- | --- |
| Verified | cyan to cream, lit | "Chain verified to block 512,340" |
| Checking | dim, no motion | "Checking the chain…" |
| Not verified | grey | the reason, in full, on Home and on Activity |
| Offline | grey | "No connection. Showing what was last proved." |

Tapping the words opens a sheet with what Home shows today: the chain line, the server
in use, the output count, and Refresh.

### Home

```
 Lumen                                   
                                         
   48,250 RXD            (tap to hide)   
   about $31.20                          
 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━  
   Verified to block 512,340   ›         
                                         
   [  Send  ]        [  Receive  ]       
                                         
 Recent                                  
   ryan.rxd       2 minutes ago  +1,200  
   1Kq3vT…Eu6GaP  Yesterday        −350  
   See all activity                      
                                         
  Home   Tokens   (Scan)   Activity  Settings
```

"Funds by address" moves to Receive. The names line ("2 names pay this wallet") stays
under the balance. Notices stay on Home, above the actions, and show on Activity too,
above its rows.

### The bar

Five places: Home, Tokens, Scan, Activity, Settings. Scan is the middle one and is left
out where there is no scanner, as the Scan button is today. Activity is new as a screen:
today's list, all of the rows the wallet has loaded. The bar is hidden during onboarding, unlock, Send
and the scanner.

To keep the checks unambiguous, the bar is a `nav` whose buttons carry their own
attribute, and the checks' helpers address the bar by that, not by text.

### Send in three steps

1. **Who:** the To field with scan (a long press pastes), the name lookup result with the full
   address always on screen, and recent recipients (addresses read from history).
2. **How much:** amount, Max, and the fee tiers.
3. **Review:** today's review sheet as a full step, unchanged in what it checks and
   shows, with passphrase or biometric confirmation.

Back goes one step back and keeps what was typed, also while the wallet asks about an
earlier payment or looks a name up again: that review is then given up. While a payment
is being sent, Back does nothing. Token sending uses the same three
steps and shares the first and last with RXD sending where the code allows.

### Settings as pages

| Page | Holds today's |
| --- | --- |
| Wallet | Wallet, Derivation |
| Network | ElectrumX server |
| Security | Security, Danger zone |
| Display | Display, plus the theme choice and "hide balance" |
| Notifications | Notifications |
| Names | Names |
| About | About |

Every switch keeps its exact wording. The texts were approved one by one for privacy
reasons and are not rewritten here.

### Look

- **Colour:** black ground, cyan for actions and "verified", cream for money and nothing
  else. Light theme: the same roles, with a dark amber ink for money.
- **Type:** Inter stays. A small scale of named sizes replaces literal pixels. Figures
  are tabular so amounts line up.
- **Icons:** one component, about twenty drawn icons, 24 px, one stroke weight. Every
  icon button has a spoken label.
- **Motion:** the line pulses once when a payment lands, with one short vibration.
  Nothing else moves by itself. With the system's "remove animations" on, there is
  neither.

### Floor that comes with it

Android's Back button works (one screen back; on Home it leaves the app). Visible focus.
Labels on every icon button. Sheets announce themselves as dialogs. Contrast checked for
both themes.

## Build order

0. Checks first: shared helpers for opening Settings, going Home, starting a Send. No
   change to the app.
1. Colour, type scale and the icon component. Labels unchanged.
2. A small history, Back handling, the bar and the Activity screen.
3. Home: the line, its sheet, hide balance; "Funds by address" to Receive.
4. Send in three steps, for RXD and tokens; recent recipients.
5. Settings as pages; the theme choice.
6. The pulse and the vibration.
7. Screenshots, store graphics, README, release notes.

Each step ends with all checks green and a pass on an emulator in both themes.

## Mock screens

Eleven screens the owner saw and approved, drawn at 390 by 844. They are the reference
for layout, colour and the wording of new texts. All names, addresses and amounts in
them are invented.

- `2026-12-23-beam-look-mocks/home.png`: Home; Home when the chain is not verified; the
  sheet behind "Verified to block"; Home in the light theme.
- `2026-12-23-beam-look-mocks/send.png`: Send, steps one to three.
- `2026-12-23-beam-look-mocks/rest.png`: Activity; Receive; Settings; the Display page.

What the mocks settle beyond the text above:

- **The bar:** Scan is a raised cyan circle in the middle; the four other places have an
  icon and a label; the current one is white, the others grey.
- **Hidden balance:** five dots in place of the figure and "Hidden. Tap to show." in
  place of the USD line. "Total balance" keeps its label and gains an eye icon.
- **Not verified:** an amber-edged notice on Home, headed "Not verified", carrying
  today's full sentence, with two links: "See details" (the sheet) and "Change server"
  (the Network page). The line is plain grey with no glow.
- **The sheet:** headed "Verified to block N", a sentence that ends with today's "Your
  balance is what the server reports; it is not proven.", then Network, Connected to,
  Chain tip and UTXOs, then Refresh and Close.
- **Send:** a three-part step marker (Who, How much, Review). Step two repeats the
  recipient with its full address and a "Change" link, and keeps the button text "Review
  transaction". Step three is headed "Confirm payment" and keeps today's row labels.
- **Receive** keeps the bar and gains "Funds by address" under the names.
- **Settings** is a list of seven rows, each with an icon, a title and one line saying
  what is inside. **Display** has "Hide USD value" as today, a three-way Theme control
  and a "Hide balance" button, each with a hint under it.

Colours used in the mocks:

| Role | Dark | Light |
| --- | --- | --- |
| Ground | `#000000` | `#f4f7f8` |
| Panel | `#0c1114` | `#ffffff` |
| Line between rows | `#1c2226` | `#dbe3e7` |
| Border of a control | `#2c343a` | `#c3cfd5` |
| Text | `#fcfcff` | `#0b1a20` |
| Second text | `#cdd1d7` | `#33434c` |
| Quiet text | `#a9afb6` | `#50606a` |
| Action (button ground) | `#00a8e0`, text `#021a24` | `#007aa3`, text `#ffffff` |
| Link and "verified" icon | `#30c0f0` | `#006f96` |
| Money | `#f0f0c0` | `#6b4a00` |
| Warning edge and icon | `#5c4a1e`, `#e8b14a` | builder's choice, same roles |
| The line, lit | `#30c0f0` to `#f0f0c0` to `#30c0f0` | `#0090c0` to `#d39a00` to `#0090c0` |
| The line, not lit | `#4a5258` | builder's choice, a mid grey |

## Decisions

Settled on 23 December 2026 as this document had assumed them.

1. **Recent recipients store nothing new** (changed on 23 December, see "Settled after
   the builder's read"). They are read from the history the wallet already loads.
2. **Hide balance** is remembered between launches, on this phone only.
3. **Theme:** a choice of System, Dark or Light on the Display page, System by default
   as today.
4. **Vibration:** yes, with `@capacitor/haptics` and Android's ordinary vibrate
   permission.
5. **Activity is its own tab**, with the latest three rows still on Home.
6. **One release:** 2.0 ships once, when every slice is in; name registration follows
   as 2.1.
7. **Pinch zoom** stays switched off, as `index.html` has it today
   (`maximum-scale=1.0, user-scalable=no`). Whether text follows the system's font size
   was not checked and is not part of 2.0.

## Settled after the builder's read

A fresh reader went through this document as a builder on 23 December 2026. Two of its
questions went to the owner; the rest were settled from this document and the code.
Where this section and an earlier one disagree, this section wins.

**The owner's answers**

- **Who you paid.** Keeping recipients "inside the wallet's encrypted data" cannot work:
  every write there needs the passphrase, and a payment confirmed by fingerprint never
  has it. The owner chose to store nothing. "Recent" in Send lists the addresses of the
  last payments sent, up to five, each once, newest first, read from the history the
  wallet loads after unlock. Addresses only, no names, no switch. Under the list: "From
  your recent payments. Nothing extra is stored." With no such payment in the loaded
  history, the list and its heading are not shown.
  Narrowed during the build (23 December): only payments this phone has proven in a
  block are listed. A history row is the server's word until it is proven, and a
  dishonest server could otherwise invent a "sent" payment to put its own address in
  the list. A payment that is still pending, or too old to be among the proven ones,
  is therefore not offered.
- **Activity shows the newest 25**, as the wallet loads today. When more are known it
  says "Showing the 25 most recent of N". Loading older pages is not part of 2.0.

**Settled from this document and the code**

- **Rows.** A sent row is titled with the address paid, shortened; a received row
  "Received"; a payment to yourself "Self transfer". No row shows a name: the names in
  the mock rows are not built. Every row keeps what it has today: the time, the
  confirmations badge, its own "proven" mark, and it opens the explorer. The mock's
  sentence "Every confirmed payment above was proved…" is not built.
- **When the line is lit.** Only when all of these hold: the chain verified, no
  transaction proof failed, the servers do not disagree, and the last refresh worked.
  While the chain or the proofs are still being checked it is dim, with "Checking the
  chain…". In every other case it is grey, the words beside it name the cause in two or
  three words ("Not verified", "Servers disagree", "Not refreshed"), and today's full
  notice for each cause stays on Home. There is no separate offline state: a failed
  refresh is the "Not refreshed" case, with today's "Couldn't refresh…" notice.
- **What the lit line says.** "Chain verified to block N", on Home and as the heading of
  the sheet, wherever this document or a mock has "Verified to block N". The light sits
  under a figure the phone does not prove, so the words name what is proven; the full
  caveat about the balance stays in the sheet.
- **What stays under the balance.** The whole figure leads, as in the mock. The lines
  Home has today stay beneath it whenever they apply: the full amount with decimals,
  confirmed, pending, and "RXD in tokens — not spendable as fees". So does the notice
  for an empty wallet.
- **What hiding covers.** The balance, the USD line, the lines just listed, the
  amounts on Home's recent rows and on Activity, the balance on the Wallet page, and
  the amounts under "Funds by address" on Receive. The notice for an empty wallet is
  not shown meanwhile. Nothing in Send, Tokens or a review step is hidden.
- **Review keeps today's texts and buttons, word for word**, for RXD and for tokens:
  "Confirm with biometrics", "Confirm passphrase", "Cancel", "Confirm & send" and every
  hint and notice. The mock's "Send payment", "Use fingerprint" and "These figures are
  read from the signed transaction…" are not built. Token review keeps today's
  behaviour too: an estimated fee, signed after confirmation. Leaving the review step
  clears a typed passphrase and cancels a waiting biometric prompt, for tokens as well
  as RXD (today the token sheet does neither).
- **The step buttons.** Step one ends with "Next", enabled once the recipient is
  payable. Step two ends with today's button ("Review transaction", "Review transfer"
  for a token), which does everything it does today before step three opens. Token
  sending asks who first, then how much, like RXD.
- **The pulse** fires when an incoming payment is first seen while the wallet is
  unlocked and on screen. Not for change, not for a payment to yourself, and not for
  what was already there when the wallet was unlocked.
- **Theme and hide balance** live in the phone's ordinary app storage, like today's
  display settings, and are removed with the wallet. The theme is applied by
  `startup.js` before the first paint, because the page refuses inline scripts.
- **Tokens, Scan and Settings leave Home's action row**: the bar has them.
- **The notices also show on Activity**, above its rows, with the same words and the
  same conditions as on Home: the warning about confirmation counts has to sit where the
  counts are. (Decided at the final review.)
- **Send can be left while the wallet is asking the server about an earlier payment**
  whose broadcast failed. The final review had held Back, the arrow and "Change" until
  the answer came, because the answer was forgotten once given. That hold is gone: see
  the follow-up below.
- **No Paste and no Share button.** The mocks draw Paste beside the To field and Share on
  Receive. Neither is in 2.0: reading the clipboard and Android's share sheet each need
  a plugin, and the plan allows no further dependency. A long press in the To field
  still pastes.

**The follow-up before the merge (23 December 2026)**

The owner asked for what 2.0 had left as it was to be fixed first. What changed in the
design: the transaction ID of a payment is written to the phone's ordinary app storage
just before the broadcast, for each wallet and network. It is dropped when the broadcast
succeeds, when the server says it has never seen the payment, or once the wallet has shown
that it went out. So it outlives a lock and a restart (it reaches the phone's disk about
a second after it is written, so a kill within that second can lose it), and an answer
nobody saw is asked for again; that is why Send no longer has to be held. The wallet
locks about 300 ms after Android pauses the app, not when Android stops it about a second later, and no biometric
prompt goes up while the app is paused. A scan from the bar on a token's page sends that
token, unless the code asks for an amount, which is in RXD. A token that has left the
wallet stops before the review, but only after the wallet has asked about an earlier
transfer: the token may have left with it. When the last history load was not whole and
there are no rows, Home and Activity say that the activity could not be loaded, not that
there is none. With a failed refresh and no result yet the line reads "Not refreshed", not "Checking the chain…". A failed proof is said before what
was verified, and the sheet groups block numbers as the line does. Turning biometric unlock off still loses its busy state if the page is left.

## Left to the builder

Exact sizes and spacing, the drawing of each icon, how the history is kept, how much of
Send and TokenSend can share code, and the names of the checks' helpers.
