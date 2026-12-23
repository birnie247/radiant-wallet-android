import { useState } from "react";
import { changePassphrase, unlockVault } from "../../lib/vault";
import { AUTO_LOCK_OPTIONS, describeAutoLock } from "../../lib/autoLock";
import {
  disableBiometricUnlock,
  enableBiometricUnlock,
  type BiometricStatus,
} from "../../lib/biometric";
import { useFilteredTouches, useSecureScreen } from "../../lib/useSecureScreen";
import { useBack } from "../../lib/back";
import { useSheetFocus } from "../../lib/useSheetFocus";
import { screenSecurityAvailable } from "../../lib/screenSecurity";
import type { Nav } from "../../types";

/** Settings, Security: locking, the passphrase, the recovery phrase, biometrics and deleting the wallet. */
export default function SecurityPage({
  nav,
  bio,
  bioNote,
  rereadBiometric,
}: {
  nav: Nav;
  bio: BiometricStatus | null;
  /** Why biometric unlock turned itself off, after a coin-type switch. */
  bioNote: string;
  rereadBiometric: () => Promise<void>;
}) {
  const [confirmWipe, setConfirmWipe] = useState(false);
  /** Screenshots could not be blocked, so the phrase was not shown. */
  const [revealBlocked, setRevealBlocked] = useState(false);
  const [revealOpen, setRevealOpen] = useState(false);
  /** The passphrase-change sheet. */
  const [passOpen, setPassOpen] = useState(false);
  const [passCurrent, setPassCurrent] = useState("");
  const [passNext, setPassNext] = useState("");
  const [passRepeat, setPassRepeat] = useState("");
  const [passError, setPassError] = useState("");
  const [passBusy, setPassBusy] = useState(false);
  const [passNote, setPassNote] = useState("");
  const [bioBusy, setBioBusy] = useState(false);
  const [bioError, setBioError] = useState("");
  /** The passphrase sheet that turning biometric unlock on goes through. */
  const [bioEnrollOpen, setBioEnrollOpen] = useState(false);
  const [bioPassphrase, setBioPassphrase] = useState("");
  const [bioEnrollError, setBioEnrollError] = useState("");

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

  const bioEnrolled = bio?.enrolled === true;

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

  const passSheet = useSheetFocus(passOpen);
  const bioSheet = useSheetFocus(bioEnrollOpen);
  // Back closes an open sheet, unless its work is under way.
  useBack(passOpen, () => {
    closePassphraseChange();
    return true;
  });
  useBack(bioEnrollOpen, () => {
    if (!bioBusy) closeBioEnroll();
    return true;
  });

  return (
    <>
      <div className="content">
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
      </div>

      {passOpen && (
        <div className="sheet-backdrop" onClick={closePassphraseChange}>
          <div
            ref={passSheet}
            className="sheet"
            tabIndex={-1}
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

      {revealOpen && <RevealSheet onClose={() => void closeReveal()} />}

      {bioEnrollOpen && (
        <div className="sheet-backdrop" onClick={bioBusy ? undefined : closeBioEnroll}>
          <div
            ref={bioSheet}
            className="sheet"
            tabIndex={-1}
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
    </>
  );
}

/**
 * Holds the passphrase and the phrase itself: a sheet that was closed takes both
 * with it, also when its unlock ends only afterwards.
 */
function RevealSheet({ onClose }: { onClose: () => void }) {
  const [passphrase, setPassphrase] = useState("");
  const [revealed, setRevealed] = useState("");
  const [revealError, setRevealError] = useState("");
  const [busy, setBusy] = useState(false);
  /** Shown with the phrase when the wallet also needs them to be restored. */
  const [revealExtras, setRevealExtras] = useState("");

  // An overlay must not pass taps through to this sheet (Android 9 to 11).
  useFilteredTouches();
  const sheet = useSheetFocus(true);
  useBack(true, () => {
    onClose();
    return true;
  });

  async function reveal() {
    setRevealError("");
    setBusy(true);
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
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        ref={sheet}
        className="sheet"
        tabIndex={-1}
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
            {revealExtras && (
              <div className="notice">
                Restoring this wallet also needs its {revealExtras}.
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
                disabled={busy}
              />
            </div>
            {revealError && <div className="error">{revealError}</div>}
            <div className="btn-row">
              <button className="btn ghost" onClick={onClose}>
                Cancel
              </button>
              <button
                className="btn primary"
                onClick={() => void reveal()}
                disabled={busy || passphrase.length === 0}
              >
                {busy ? "Revealing…" : "Reveal"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
