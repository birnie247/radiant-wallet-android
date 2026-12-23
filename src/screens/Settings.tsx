import { useEffect, useState } from "react";
import type { ElectrumClient, NetworkName } from "@radiant-core/sdk";
import {
  changePassphrase,
  unlockVault,
  LEGACY_COIN_TYPE,
  RADIANT_COIN_TYPE,
} from "../lib/vault";
import {
  addCustomServer,
  allServers,
  canonicalServerUrl,
  hiddenServers,
  parseServerUrl,
  removeServer,
  restoreHiddenServers,
  setCustomServerVerified,
  setPreferredServer,
  type ServerEntry,
} from "../lib/servers";
import { connect } from "../lib/wallet";
import { AUTO_LOCK_OPTIONS, describeAutoLock } from "../lib/autoLock";
import {
  biometricStatus,
  disableBiometricUnlock,
  enableBiometricUnlock,
  type BiometricStatus,
} from "../lib/biometric";
import { formatRxd, shortId } from "../lib/money";
import { formatUsdPrice } from "../lib/price";
import { useFilteredTouches, useSecureScreen } from "../lib/useSecureScreen";
import { useBack } from "../lib/back";
import { screenSecurityAvailable } from "../lib/screenSecurity";
import type { Nav } from "../types";

/** What the notifications hint says first, by state. */
const PUSH_STATE: Record<Exclude<Nav["push"], "unavailable">, string> = {
  off: "Nothing is sent.",
  "off-pending":
    "Off. The server has not been told yet, so a notification can still arrive; the wallet will keep trying.",
  blocked: "Notifications are blocked for Lumen in Android's settings.",
  "no-address": "This phone could not get a push address from Google.",
  on: "rxdexplorer.com keeps this phone's push address with your wallet's addresses in hashed form, and asks Google to notify this phone when a payment arrives.",
  "on-unconfirmed": "On. The server has not confirmed yet; the wallet will try again.",
};

export default function Settings({ nav }: { nav: Nav }) {
  const { session } = nav;
  const network = session.secrets.network;
  const pushOn = nav.push === "on" || nav.push === "on-unconfirmed";
  /** Coin type this wallet derives with; LEGACY_COIN_TYPE marks a pre-512 seed. */
  const coinType = session.secrets.coinType ?? RADIANT_COIN_TYPE;
  /** The other address set — the only other choice there is. */
  const nextCoinType =
    coinType === LEGACY_COIN_TYPE ? RADIANT_COIN_TYPE : LEGACY_COIN_TYPE;

  const [confirmWipe, setConfirmWipe] = useState(false);
  /** Screenshots could not be blocked, so the phrase was not shown. */
  const [revealBlocked, setRevealBlocked] = useState(false);
  const [revealOpen, setRevealOpen] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [revealed, setRevealed] = useState("");
  const [revealError, setRevealError] = useState("");
  /** Shown with the phrase when the wallet also needs them to be restored. */
  const [revealExtras, setRevealExtras] = useState("");
  /** The passphrase-change sheet. */
  const [passOpen, setPassOpen] = useState(false);
  const [passCurrent, setPassCurrent] = useState("");
  const [passNext, setPassNext] = useState("");
  const [passRepeat, setPassRepeat] = useState("");
  const [passError, setPassError] = useState("");
  const [passBusy, setPassBusy] = useState(false);
  const [passNote, setPassNote] = useState("");
  /** The coin type a pending derivation switch would move to. */
  const [derivationOpen, setDerivationOpen] = useState(false);
  const [derivePassphrase, setDerivePassphrase] = useState("");
  const [deriveError, setDeriveError] = useState("");
  const [deriveBusy, setDeriveBusy] = useState(false);
  const [switching, setSwitching] = useState("");
  const [bio, setBio] = useState<BiometricStatus | null>(null);
  const [bioBusy, setBioBusy] = useState(false);
  const [bioError, setBioError] = useState("");
  /** The passphrase sheet that turning biometric unlock on goes through. */
  const [bioEnrollOpen, setBioEnrollOpen] = useState(false);
  const [bioPassphrase, setBioPassphrase] = useState("");
  const [bioEnrollError, setBioEnrollError] = useState("");
  /** Why biometric unlock turned itself off, after a coin-type switch. */
  const [bioNote, setBioNote] = useState("");

  /**
   * The server list is user-editable, so it is read from the store rather than
   * from a constant. `hiddenCount` drives the "Restore built-in servers" button:
   * removing a curated endpoint hides it instead of destroying the default.
   */
  const [servers, setServers] = useState<ServerEntry[]>(() => allServers(network));
  const [hiddenCount, setHiddenCount] = useState(() => hiddenServers(network).length);
  const [addOpen, setAddOpen] = useState(false);
  const [removing, setRemoving] = useState<ServerEntry | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const [serverNote, setServerNote] = useState("");
  const [serverError, setServerError] = useState("");

  function reloadServers() {
    setServers(allServers(network));
    setHiddenCount(hiddenServers(network).length);
  }

  /**
   * Canonical form of the live endpoint. `wss://host:443` and `wss://host` are
   * the same server, so the in-use marker and the "already connected" shortcut
   * must compare canonically or the badge silently disappears after a switch
   * between those two spellings.
   */
  const activeServer = canonicalServerUrl(session.endpoint);

  /**
   * `session.endpoint` is only set after a real `server.version` handshake, so
   * being connected to an unverified endpoint the user added IS the proof that it
   * works. Record the measurement once, so the "unverified" badge cannot linger
   * after a successful switch.
   */
  useEffect(() => {
    const current = allServers(network).find(
      (server) => canonicalServerUrl(server.url) === activeServer,
    );
    if (!current?.custom || current.verified) return;
    setCustomServerVerified(network, current.url, true);
    reloadServers();
  }, [network, activeServer]);

  // Screenshots / recording are blocked while the phrase sheet is open.
  const secure = useSecureScreen();

  async function openReveal() {
    setRevealBlocked(false);
    try {
      await secure.hold();
    } catch {
      // Never on a window that screenshots and screen recording can capture.
      await secure.release();
      setRevealBlocked(true);
      return;
    }
    setRevealOpen(true);
  }

  async function closeReveal() {
    setRevealOpen(false);
    setRevealed("");
    setRevealExtras("");
    setRevealError("");
    setPassphrase("");
    // Hidden first, in the tap itself: the flag drops only after a frame
    // without the phrase.
    await secure.release();
  }

  function closePassphraseChange() {
    if (passBusy) return;
    setPassOpen(false);
    setPassCurrent("");
    setPassNext("");
    setPassRepeat("");
    setPassError("");
  }

  /** Re-encrypt the vault under a new passphrase; the phrase itself is unchanged. */
  async function submitPassphraseChange() {
    setPassError("");
    if (passNext !== passRepeat) {
      setPassError("The new passphrases do not match.");
      return;
    }
    setPassBusy(true);
    try {
      await changePassphrase(passCurrent, passNext);
      setPassOpen(false);
      setPassCurrent("");
      setPassNext("");
      setPassRepeat("");
      setPassNote("Passphrase changed. Use the new one from now on.");
    } catch (e) {
      setPassError((e as Error).message);
    } finally {
      setPassBusy(false);
    }
  }

  useEffect(() => {
    let alive = true;
    biometricStatus()
      .then((status) => {
        if (alive) setBio(status);
      })
      .catch(() => {
        /* biometrics are optional */
      });
    return () => {
      alive = false;
    };
  }, []);

  const bioEnrolled = bio?.enrolled === true;

  /**
   * Always re-read the native state, even after a failure. If the stored key
   * was invalidated (a new fingerprint, or the screen lock was removed) the
   * plugin clears it, and the toggle has to fall back to "Enable" instead of
   * stranding the user with an unlock that can never succeed.
   */
  async function rereadBiometric() {
    try {
      setBio(await biometricStatus());
    } catch {
      /* keep the last known status on screen */
    }
  }

  async function toggleBiometric() {
    setBioError("");
    if (!bioEnrolled) {
      setBioEnrollOpen(true);
      return;
    }
    setBioBusy(true);
    try {
      await disableBiometricUnlock();
    } catch (e) {
      setBioError((e as Error).message);
    } finally {
      await rereadBiometric();
      setBioBusy(false);
    }
  }

  /**
   * Turn biometric unlock on. A biometric also approves payments, so an
   * unlocked wallet is not enough: the passphrase must open the vault, and
   * what gets enrolled is what the vault holds.
   */
  async function enableBiometric() {
    setBioEnrollError("");
    setBioBusy(true);
    try {
      const secrets = await unlockVault(bioPassphrase);
      await enableBiometricUnlock(secrets);
      closeBioEnroll();
    } catch (e) {
      setBioEnrollError((e as Error).message);
    } finally {
      await rereadBiometric();
      setBioBusy(false);
    }
  }

  function closeBioEnroll() {
    setBioEnrollOpen(false);
    setBioPassphrase("");
    setBioEnrollError("");
  }

  async function chooseServer(url: string) {
    if (canonicalServerUrl(url) === activeServer) return;
    setSwitching(url);
    setServerError("");
    setServerNote("");
    setPreferredServer(url);
    try {
      await nav.reconnect();
      setServerNote(`Connected to ${displayName(url)}.`);
    } catch (e) {
      // Keep it visible: a failed switch leaves the wallet on the old server.
      setServerError((e as Error).message);
    } finally {
      setSwitching("");
    }
  }

  /** A server was added in the sheet: activate it only if its test passed. */
  async function handleAdded(entry: ServerEntry) {
    setAddOpen(false);
    reloadServers();
    setServerError("");
    if (!entry.verified) {
      setServerNote(
        `${displayName(entry.url)} added. Tap Use to connect to it.`,
      );
      return;
    }
    setPreferredServer(entry.url);
    setSwitching(entry.url);
    setServerNote(`${displayName(entry.url)} added and now in use.`);
    try {
      await nav.reconnect();
    } catch (e) {
      setServerError((e as Error).message);
    } finally {
      setSwitching("");
    }
  }

  async function confirmRemove() {
    if (!removing) return;
    const target = removing;
    setRemoveError("");
    setRemoveBusy(true);
    try {
      const wasActive = canonicalServerUrl(target.url) === activeServer;
      // Throws (leaving the list untouched) if this is the last server.
      removeServer(network, target.url);
      reloadServers();
      setRemoving(null);
      setServerError("");
      setServerNote(
        wasActive
          ? `${displayName(target.url)} removed — reconnecting to another server…`
          : `${displayName(target.url)} removed.`,
      );
      if (wasActive) {
        setSwitching(target.url);
        try {
          await nav.reconnect();
        } finally {
          setSwitching("");
        }
      }
    } catch (e) {
      setRemoveError((e as Error).message);
    } finally {
      setRemoveBusy(false);
    }
  }

  function restoreDefaults() {
    restoreHiddenServers(network);
    reloadServers();
    setServerError("");
    setServerNote("Built-in servers restored.");
  }

  async function reveal() {
    setRevealError("");
    try {
      const secrets = await unlockVault(passphrase);
      setRevealed(secrets.mnemonic);
      setRevealExtras(
        [
          secrets.bip39Passphrase ? `BIP39 passphrase "${secrets.bip39Passphrase}"` : "",
          secrets.account ? `account ${secrets.account}` : "",
        ]
          .filter(Boolean)
          .join(" and "),
      );
      setPassphrase("");
    } catch (e) {
      setRevealError((e as Error).message);
    }
  }

  /**
   * Move the wallet to the other BIP44 coin type. The passphrase is required
   * because the vault is re-encrypted with the new value; a wrong one fails
   * before anything changes, and the sheet stays open with the error.
   */
  async function switchAddressSet() {
    setDeriveError("");
    setDeriveBusy(true);
    try {
      await nav.switchDerivation(nextCoinType, derivePassphrase);
      setDerivationOpen(false);
      setDerivePassphrase("");
      // The switch drops the biometric copy, which held the old settings.
      if (bioEnrolled) {
        setBioNote(
          "Biometric unlock was turned off because the address set changed. Turn it on again to keep using it.",
        );
      }
      await rereadBiometric();
    } catch (e) {
      setDeriveError((e as Error).message);
    } finally {
      setDeriveBusy(false);
    }
  }

  // Back closes an open sheet, unless its work is under way.
  useBack(!!removing, () => {
    if (!removeBusy) setRemoving(null);
    return true;
  });
  useBack(passOpen, () => {
    closePassphraseChange();
    return true;
  });
  useBack(bioEnrollOpen, () => {
    if (!bioBusy) closeBioEnroll();
    return true;
  });

  return (
    <div className="app">
      <div className="topbar">
        <h1>Settings</h1>
      </div>

      <div className="content">
        <div className="section-title">Wallet</div>
        <div className="card tight">
          <div className="row" style={{ paddingTop: 0 }}>
            <div className="grow">
              <div className="title">Network</div>
              <div className="sub">
                {network === "mainnet" ? "Radiant mainnet" : "Radiant testnet"}
              </div>
            </div>
            <span className="pill live">
              <span className="dot" /> {network}
            </span>
          </div>
          <div className="row">
            <div className="grow">
              <div className="title">Balance</div>
              <div className="sub">
                {session.scan.utxos.length} UTXO
                {session.scan.utxos.length === 1 ? "" : "s"}
              </div>
            </div>
            <div className="value money">{formatRxd(session.scan.total, 8)} RXD</div>
          </div>
          <div className="row">
            <div className="grow">
              <div className="title">Next address</div>
              <div className="sub">
                {shortId(session.scan.nextReceive.address, 12, 10)}
              </div>
            </div>
            <div className="sub">{session.scan.nextReceive.path}</div>
          </div>
          <div className="row">
            <div className="grow">
              <div className="title">Connected to</div>
              <div className="sub">{session.endpoint.replace("wss://", "")}</div>
            </div>
          </div>
        </div>

        <div className="section-title">Derivation</div>
        <div className="card tight">
          <div className="row" style={{ paddingTop: 0 }}>
            <div className="grow">
              <div className="title">Address set</div>
              <div className="sub">
                BIP44 m/44&apos;/{coinType}&apos;/{session.secrets.account ?? 0}&apos;/change/index
              </div>
            </div>
            {coinType === LEGACY_COIN_TYPE && (
              <span className="pill warn">legacy</span>
            )}
            {session.secrets.bip39Passphrase && (
              <span className="pill">BIP39 passphrase</span>
            )}
          </div>
        </div>
        <div className="btn-row" style={{ flexWrap: "wrap" }}>
          <button
            className="btn small"
            disabled={!!nav.busy}
            onClick={() => {
              setDeriveError("");
              setDerivePassphrase("");
              setDerivationOpen(true);
            }}
          >
            Switch address set…
          </button>
        </div>
        <div className="hint">
          One recovery phrase derives a completely different set of addresses
          under each coin type, and funds only appear under the one that holds
          them.
          {coinType === LEGACY_COIN_TYPE
            ? " This wallet is on the older set — switch back to m/44'/512' if it was created in Lumen."
            : " Switch to m/44'/0' if this wallet came from an older Radiant app and looks empty."}
        </div>

        <div className="section-title">ElectrumX server</div>
        <div className="card tight">
          {servers.map((server) => {
            const active = canonicalServerUrl(server.url) === activeServer;
            const busyRow = !!switching || !!nav.busy;
            return (
              <div className="row server-row" key={server.url}>
                <div className="grow">
                  <div className="server-url">{displayName(server.url)}</div>
                  <div className="server-meta">
                    {server.custom ? "added by you" : "built in"} ·{" "}
                    {server.verified ? "verified" : "unverified"}
                    {switching === server.url ? " · connecting…" : ""}
                  </div>
                </div>
                <div className="server-actions">
                  <button
                    className={`btn small ${active ? "primary" : ""}`}
                    disabled={active || busyRow}
                    onClick={() => void chooseServer(server.url)}
                  >
                    {active ? "In use" : "Use"}
                  </button>
                  <button
                    className="btn small ghost"
                    disabled={busyRow}
                    aria-label={`Remove ${displayName(server.url)}`}
                    onClick={() => {
                      setRemoveError("");
                      setRemoving(server);
                    }}
                    style={{
                      color: "var(--danger)",
                      borderColor: "var(--danger-30)",
                    }}
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
          {servers.length === 0 && (
            <div className="row">
              <div className="grow">
                <div className="title">No servers listed</div>
                <div className="sub">add one below to connect</div>
              </div>
            </div>
          )}
        </div>

        <div className="btn-row" style={{ flexWrap: "wrap" }}>
          <button
            className="btn small"
            disabled={!!switching || !!nav.busy}
            onClick={() => {
              setServerError("");
              setServerNote("");
              setAddOpen(true);
            }}
          >
            Add server
          </button>
          {hiddenCount > 0 && (
            <button className="btn small ghost" onClick={restoreDefaults}>
              Restore {hiddenCount} built-in{hiddenCount > 1 ? "s" : ""}
            </button>
          )}
        </div>

        {serverNote && <div className="notice">{serverNote}</div>}
        {serverError && <div className="error">{serverError}</div>}

        <div className="hint">
          Servers only index public chain data and never see your keys. If your
          balance looks wrong, switch servers and refresh. Removing a built-in
          server only hides it — Restore brings it back. Any server you add is
          tried only after the built-in ones unless you tap Use on it.
        </div>

        <div className="section-title">Security</div>
        <div className="stack">
          <button className="btn" onClick={nav.lock}>
            Lock wallet now
          </button>

          <div className="stack" style={{ gap: 8 }}>
            <div style={{ fontWeight: 600, fontSize: "var(--text-md)" }}>Auto-lock</div>
            <div className="btn-row" style={{ flexWrap: "wrap", gap: 8 }}>
              {AUTO_LOCK_OPTIONS.map((option) => (
                <button
                  key={option.ms}
                  className={`btn small ${
                    nav.autoLockMs === option.ms ? "primary" : ""
                  }`}
                  style={{ flex: "1 1 30%" }}
                  onClick={() => nav.setAutoLockMs(option.ms)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <div className="hint">
              {nav.autoLockMs === 0
                ? "Locks the moment the app leaves the foreground, so coming back always asks for your biometric or passphrase."
                : `Locks ${describeAutoLock(
                    nav.autoLockMs,
                  )} in the background. Coming back after that asks for your biometric or passphrase.`}
            </div>
          </div>

          <button className="btn" onClick={() => void openReveal()}>
            Show recovery phrase
          </button>
          {revealBlocked && (
            <div className="error">
              Could not block screenshots, so the recovery phrase stays hidden.
              Try again.
            </div>
          )}

          <button className="btn" onClick={() => setPassOpen(true)}>
            Change passphrase…
          </button>
          {passNote && <div className="notice">{passNote}</div>}

          <button
            className="btn"
            onClick={() => nav.setAllowScreenshots(!nav.allowScreenshots)}
          >
            {nav.allowScreenshots
              ? "Block screenshots again"
              : "Allow screenshots (QR sharing)"}
          </button>
          <div className="hint">
            {nav.allowScreenshots
              ? "Screenshots are allowed app-wide, but the recovery phrase stays blocked."
              : "Screenshots and screen recording are blocked app-wide. Turn this on only when you need to share a receive address."}
          </div>

          {bio?.platform === true && bio.available ? (
            <button
              className="btn"
              onClick={toggleBiometric}
              disabled={bioBusy}
            >
              {bioBusy
                ? "Waiting for biometric…"
                : bioEnrolled
                  ? "Disable biometric unlock"
                  : "Enable biometric unlock"}
            </button>
          ) : (
            <div className="hint">
              {bio?.reason ||
                "Biometric unlock is only available in the Android app."}
            </div>
          )}

          {bioEnrolled && (
            <div className="hint">
              Your wallet secret is encrypted by a hardware key in the Android
              Keystore that requires a strong biometric for every use. Enrolling
              a new fingerprint invalidates the key and disables biometric
              unlock. While it is enabled, sending RXD also asks for your
              biometric — or your passphrase — before anything is signed.
            </div>
          )}

          {bioNote && !bioEnrolled && <div className="notice">{bioNote}</div>}
          {bioError && <div className="error">{bioError}</div>}
        </div>

        <div className="section-title">Display</div>
        <div className="stack">
          <button
            className="btn"
            onClick={() => nav.setFiatEnabled(!nav.fiatEnabled)}
          >
            {nav.fiatEnabled ? "Hide USD value" : "Show USD value"}
          </button>
          <div className="hint">
            {nav.fiatEnabled
              ? `Price from ${nav.price?.source ?? "a public price API"}${
                  nav.price ? `: ${formatUsdPrice(nav.price.usd)} per RXD` : " — unavailable right now"
                }${nav.price?.stale ? " (cached)" : ""}. Requests go to the price provider, which sees your IP address.`
              : "Fiat values are hidden and no price requests are made."}
          </div>
        </div>

        <div className="section-title">Notifications</div>
        <div className="stack">
          {nav.push === "unavailable" ? (
            <div className="hint">This build cannot receive push notifications.</div>
          ) : (
            <>
              <button
                className="btn"
                disabled={nav.pushBusy}
                onClick={() => void nav.setPush(!pushOn)}
              >
                {pushOn ? "Turn off payment notifications" : "Turn on payment notifications"}
              </button>
              <div className="hint">
                {PUSH_STATE[nav.push]}{" "}
                {pushOn
                  ? 'The notification says only "New activity in your wallet". A missing notification does not mean no payment: open the wallet to be sure.'
                  : "Turning this on gets this phone a push address from Google and sends it to rxdexplorer.com with your wallet's addresses in hashed form. That server keeps them until you turn this off, so that it can notify you when a payment arrives."}
              </div>
            </>
          )}
        </div>

        <div className="section-title">Names</div>
        <div className="stack">
          <button
            className="btn"
            onClick={() => nav.setNameLookups(!nav.nameLookups)}
          >
            {nav.nameLookups ? "Turn off name lookups" : "Turn on name lookups"}
          </button>
          <div className="hint">
            {!nav.nameLookups
              ? "Names are not looked up. Paste an address instead."
              : nav.showMyNames
                ? "A lookup tells rxdexplorer.com and radiantcore.org which name is being looked up. It happens when you enter a name, and for each name Show my names finds."
                : "A lookup tells rxdexplorer.com and radiantcore.org which name you are about to pay. It happens only when you enter a name."}
          </div>
          <button
            className="btn"
            onClick={() => nav.setShowMyNames(!nav.showMyNames)}
          >
            {nav.showMyNames ? "Hide my names" : "Show my names"}
          </button>
          <div className="hint">
            {nav.showMyNames
              ? "After unlocking, and again as the wallet refreshes, the wallet asks rxdexplorer.com which names your used addresses and your current receive address hold, so that server sees those addresses together. Each name found is then checked with rxdexplorer.com and radiantcore.org, so both see which names your wallet holds."
              : "Nothing is asked and no name is shown. Turning this on sends your used addresses and your current receive address to rxdexplorer.com."}
            {nav.nameLookups ? "" : " Name lookups are off, so this does nothing."}
          </div>
        </div>

        <div className="section-title">Danger zone</div>
        {confirmWipe ? (
          <div className="danger-zone stack">
            <div style={{ fontSize: "var(--text-sm)" }}>
              This deletes the encrypted wallet from this device. Without your
              written recovery phrase the funds are gone forever.
            </div>
            <div className="btn-row">
              <button
                className="btn ghost"
                onClick={() => setConfirmWipe(false)}
              >
                Cancel
              </button>
              <button
                className="btn danger"
                onClick={() => void nav.deleteWallet()}
              >
                Delete forever
              </button>
            </div>
          </div>
        ) : (
          <button className="btn danger" onClick={() => setConfirmWipe(true)}>
            Delete wallet from this device
          </button>
        )}

        <div className="section-title">About</div>
        <div className="card tight">
          <div className="row" style={{ paddingTop: 0 }}>
            <div className="grow">
              <div className="title">Lumen RXD Wallet</div>
              <div className="sub">v{__APP_VERSION__} · non-custodial</div>
            </div>
          </div>
          <div className="row">
            <div className="grow">
              <div className="title">Address type</div>
              <div className="sub">P2PKH base58 (Radiant has no SegWit)</div>
            </div>
          </div>
        </div>
      </div>

      {addOpen && (
        <AddServerSheet
          network={network}
          onClose={() => setAddOpen(false)}
          onAdded={(entry) => void handleAdded(entry)}
        />
      )}

      {removing && (
        <div className="sheet-backdrop" onClick={() => setRemoving(null)}>
          <div
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="remove-server-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div id="remove-server-title" style={{ fontWeight: 700, fontSize: "var(--text-lg)" }}>Remove server?</div>
            <div className="server-url">{displayName(removing.url)}</div>
            <div className="hint">
              {removing.custom
                ? "You added this server, so removing it deletes it from the list."
                : "This is a built-in server. Removing it hides it — Restore built-in servers brings it back."}
              {canonicalServerUrl(removing.url) === activeServer
                ? " It is the server you are connected to, so the wallet will reconnect to another one."
                : ""}
            </div>
            {removeError && <div className="error">{removeError}</div>}
            <div className="btn-row">
              <button
                className="btn ghost"
                disabled={removeBusy}
                onClick={() => setRemoving(null)}
              >
                Cancel
              </button>
              <button
                className="btn danger"
                disabled={removeBusy}
                onClick={() => void confirmRemove()}
              >
                {removeBusy ? "Removing…" : "Remove"}
              </button>
            </div>
          </div>
        </div>
      )}

      {passOpen && (
        <div className="sheet-backdrop" onClick={closePassphraseChange}>
          <div
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="passphrase-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div id="passphrase-title" style={{ fontWeight: 700, fontSize: "var(--text-lg)" }}>Change passphrase</div>
            <div className="hint">
              The passphrase encrypts your recovery phrase on this device. The
              phrase and your addresses stay the same.
            </div>
            <div className="field">
              <label>Current passphrase</label>
              <input
                type="password"
                value={passCurrent}
                onChange={(e) => setPassCurrent(e.target.value)}
                autoCapitalize="none"
                autoCorrect="off"
                disabled={passBusy}
              />
            </div>
            <div className="field">
              <label>New passphrase</label>
              <input
                type="password"
                value={passNext}
                onChange={(e) => setPassNext(e.target.value)}
                placeholder="At least 12 characters"
                autoCapitalize="none"
                autoCorrect="off"
                disabled={passBusy}
              />
            </div>
            <div className="field">
              <label>Repeat new passphrase</label>
              <input
                type="password"
                value={passRepeat}
                onChange={(e) => setPassRepeat(e.target.value)}
                autoCapitalize="none"
                autoCorrect="off"
                disabled={passBusy}
              />
            </div>
            {passError && <div className="error">{passError}</div>}
            <div className="btn-row">
              <button className="btn ghost" onClick={closePassphraseChange} disabled={passBusy}>
                Cancel
              </button>
              <button
                className="btn primary"
                onClick={() => void submitPassphraseChange()}
                disabled={passBusy || !passCurrent || !passNext}
              >
                {passBusy ? "Changing…" : "Change"}
              </button>
            </div>
          </div>
        </div>
      )}

      {revealOpen && (
        <RevealSheet
          revealed={revealed}
          extras={revealExtras}
          passphrase={passphrase}
          setPassphrase={setPassphrase}
          error={revealError}
          onReveal={reveal}
          onClose={() => void closeReveal()}
        />
      )}

      {bioEnrollOpen && (
        <div className="sheet-backdrop" onClick={bioBusy ? undefined : closeBioEnroll}>
          <div
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="biometric-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div id="biometric-title" style={{ fontWeight: 700, fontSize: "var(--text-lg)" }}>
              Turn on biometric unlock
            </div>
            <div className="hint">
              A biometric will also approve payments, so your passphrase is
              needed to turn this on.
            </div>
            <div className="field">
              <label>Passphrase</label>
              <input
                type="password"
                value={bioPassphrase}
                onChange={(e) => setBioPassphrase(e.target.value)}
                autoCapitalize="none"
                autoCorrect="off"
                disabled={bioBusy}
              />
            </div>
            {bioEnrollError && <div className="error">{bioEnrollError}</div>}
            <div className="btn-row">
              <button className="btn ghost" onClick={closeBioEnroll} disabled={bioBusy}>
                Cancel
              </button>
              <button
                className="btn primary"
                onClick={() => void enableBiometric()}
                disabled={bioBusy || bioPassphrase.length === 0}
              >
                {bioBusy ? "Turning on…" : "Turn on"}
              </button>
            </div>
          </div>
        </div>
      )}

      {derivationOpen && (
        <DerivationSheet
          nextCoinType={nextCoinType}
          passphrase={derivePassphrase}
          setPassphrase={setDerivePassphrase}
          error={deriveError}
          busy={deriveBusy}
          onSwitch={() => void switchAddressSet()}
          onClose={() => {
            if (deriveBusy) return;
            setDerivationOpen(false);
            setDerivePassphrase("");
            setDeriveError("");
          }}
        />
      )}
    </div>
  );
}

function RevealSheet({
  revealed,
  extras,
  passphrase,
  setPassphrase,
  error,
  onReveal,
  onClose,
}: {
  revealed: string;
  /** What else restoring this wallet needs, if anything. */
  extras: string;
  passphrase: string;
  setPassphrase: (v: string) => void;
  error: string;
  onReveal: () => void;
  onClose: () => void;
}) {
  // An overlay must not pass taps through to this sheet (Android 9 to 11).
  useFilteredTouches();
  useBack(true, () => {
    onClose();
    return true;
  });
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reveal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div id="reveal-title" style={{ fontWeight: 700, fontSize: "var(--text-lg)" }}>
          {revealed ? "Your recovery phrase" : "Confirm passphrase"}
        </div>

        {revealed ? (
          <>
            <div className="card tight" style={{ background: "var(--bg)" }}>
              <div className="seed-grid">
                {revealed.split(" ").map((w, i) => (
                  <div className="seed-word" key={`${w}-${i}`}>
                    <i>{i + 1}</i>
                    {w}
                  </div>
                ))}
              </div>
            </div>
            {extras && (
              <div className="notice">
                Restoring this wallet also needs its {extras}.
              </div>
            )}
            <div className="notice">
              Anyone with these words can spend your RXD. Never photograph them
              or type them into a website.
            </div>
            {screenSecurityAvailable() && (
              <div className="hint">
                Screenshots and screen recording are blocked while this phrase is
                on screen.
              </div>
            )}
            <button className="btn" onClick={onClose}>
              Close
            </button>
          </>
        ) : (
          <>
            <div className="field">
              <label>Passphrase</label>
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                autoCapitalize="none"
                autoCorrect="off"
              />
            </div>
            {error && <div className="error">{error}</div>}
            <div className="btn-row">
              <button className="btn ghost" onClick={onClose}>
                Cancel
              </button>
              <button
                className="btn primary"
                onClick={onReveal}
                disabled={passphrase.length === 0}
              >
                Reveal
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Switch the wallet to the other BIP44 coin type.
 *
 * This is a re-derivation, not a transfer: nothing is signed, broadcast or
 * moved, and funds on the other address set stay exactly where they are — they
 * merely stop being visible here until the user switches back. Saying that out
 * loud is the difference between a fix and a panic.
 */
function DerivationSheet({
  nextCoinType,
  passphrase,
  setPassphrase,
  error,
  busy,
  onSwitch,
  onClose,
}: {
  nextCoinType: number;
  passphrase: string;
  setPassphrase: (v: string) => void;
  error: string;
  busy: boolean;
  onSwitch: () => void;
  onClose: () => void;
}) {
  useBack(true, () => {
    if (!busy) onClose();
    return true;
  });
  return (
    <div className="sheet-backdrop" onClick={busy ? undefined : onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="derivation-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div id="derivation-title" style={{ fontWeight: 700, fontSize: "var(--text-lg)" }}>
          Switch to m/44&apos;/{nextCoinType}&apos;?
        </div>
        <div className="hint">
          {nextCoinType === LEGACY_COIN_TYPE
            ? "Older Radiant wallets derived at m/44'/0'. Use this if the wallet was restored from one of them and the balance looks empty."
            : "m/44'/512' is the current Radiant default, used by wallets created in Lumen."}
        </div>
        <div className="hint">
          The same recovery phrase derives a different set of addresses under
          each coin type. Switching sends, moves and signs nothing — funds on the
          other address set stay exactly where they are, but they will not be
          shown until you switch back.
        </div>
        <div className="field">
          <label>Passphrase</label>
          <input
            type="password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
          />
        </div>
        {error && <div className="error">{error}</div>}
        <div className="btn-row">
          <button className="btn ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={onSwitch}
            disabled={busy || passphrase.length === 0}
          >
            {busy ? "Switching…" : "Switch"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** `wss://host:port` -> `host:port`, for display only. */
function displayName(url: string): string {
  return url.replace(/^wss:\/\//, "");
}

/** `["ElectrumX 1.3.0", "1.4"]` -> `ElectrumX 1.3.0`. */
function describeVersion(raw: unknown): string {
  if (Array.isArray(raw) && typeof raw[0] === "string") return raw[0];
  return typeof raw === "string" ? raw : "";
}

/**
 * Add a user-supplied ElectrumX endpoint.
 *
 * "Test" is not decoration: the store records `verified` from a real
 * `server.version` handshake, and only a verified server is activated
 * automatically. An untested server is still added, but left inactive, so a typo
 * cannot silently take over the wallet's connection.
 */
function AddServerSheet({
  network,
  onClose,
  onAdded,
}: {
  network: NetworkName;
  onClose: () => void;
  onAdded: (entry: ServerEntry) => void;
}) {
  const [input, setInput] = useState("");
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; detail: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const busy = testing || saving;
  useBack(true, () => {
    if (!busy) onClose();
    return true;
  });

  async function testConnection() {
    const parsed = parseServerUrl(input);
    if ("error" in parsed) {
      setTest(null);
      setError(parsed.error);
      return;
    }
    setError("");
    setTest(null);
    setTesting(true);
    const startedAt = Date.now();
    let client: ElectrumClient | undefined;
    try {
      const connection = await connect(network, parsed.url, undefined, {
        // Exactly one candidate: this tests THAT server, not the pool.
        candidates: [parsed.url],
        budgetMs: 12_000,
        connectTimeoutMs: 8_000,
        handshakeTimeoutMs: 4_000,
      });
      client = connection.client;
      // The banner comes from the handshake connect() already performed; asking
      // again would be rejected by ElectrumX as a duplicate server.version.
      const banner = describeVersion(connection.serverVersion);
      setTest({
        ok: true,
        detail: `${banner || "Handshake completed"} in ${Date.now() - startedAt} ms`,
      });
    } catch (e) {
      setTest({ ok: false, detail: (e as Error).message });
    } finally {
      try {
        client?.close();
      } catch {
        /* ignore */
      }
      setTesting(false);
    }
  }

  function save() {
    const parsed = parseServerUrl(input);
    if ("error" in parsed) {
      setError(parsed.error);
      return;
    }
    setError("");
    setSaving(true);
    try {
      onAdded(
        addCustomServer(network, parsed.url, { verified: test?.ok === true }),
      );
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={busy ? undefined : onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-server-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div id="add-server-title" style={{ fontWeight: 700, fontSize: "var(--text-lg)" }}>Add ElectrumX server</div>

        <div className="field">
          <label>Server address</label>
          <input
            className="mono"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setTest(null);
              setError("");
            }}
            placeholder="wss://electrumx.example.org:50022"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="url"
          />
          <div className="hint">
            wss:// only, on the hostname — a certificate cannot prove a bare IP.
            Typing just <span className="mono">electrumx.example.org:50022</span>{" "}
            is treated as wss://.
          </div>
        </div>

        {test?.ok && <div className="success-box">{test.detail}</div>}
        {test && !test.ok && <div className="error">{test.detail}</div>}
        {error && <div className="error">{error}</div>}

        <button
          className="btn"
          disabled={busy || input.trim().length === 0}
          onClick={() => void testConnection()}
        >
          {testing ? "Testing…" : "Test connection"}
        </button>

        <div className="btn-row">
          <button className="btn ghost" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={busy || input.trim().length === 0}
            onClick={save}
          >
            {saving ? "Adding…" : test?.ok ? "Add and use" : "Add"}
          </button>
        </div>

        <div className="hint">
          {test?.ok
            ? "The handshake passed, so this server is used straight away."
            : "Without a test the server is added but not activated — tap Use on its row to switch to it."}
        </div>
      </div>
    </div>
  );
}
