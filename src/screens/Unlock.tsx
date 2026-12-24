import { useEffect, useRef, useState } from "react";
import {
  biometricStatus,
  cancelBiometricPrompt,
  isBiometricCancellation,
  shouldAutoPromptBiometric,
  type BiometricStatus,
} from "../lib/biometric";
import { isAppPaused, onAppResume } from "../lib/useAutoLock";
import BrandMark from "../components/BrandMark";

export default function Unlock({
  notice,
  onUnlock,
  onBiometricUnlock,
  onDelete,
}: {
  /** Why setup could not open the wallet it saved, if that is how we got here. */
  notice?: string;
  onUnlock: (passphrase: string) => Promise<void>;
  onBiometricUnlock: () => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [passphrase, setPassphrase] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [bio, setBio] = useState<BiometricStatus | null>(null);
  const autoPrompted = useRef(false);
  /** Mirrors `working` for listeners that must not re-run on every render. */
  const promptOpen = useRef(false);
  /**
   * An unlock is running. A ref, not `working`: two Enter presses arrive before
   * a re-render, and each opened a session whose connection outlived the lock.
   */
  const unlocking = useRef(false);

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

  const biometricReady = bio?.platform === true && bio.available && bio.enrolled;

  async function submit() {
    if (unlocking.current) return;
    unlocking.current = true;
    setError("");
    setWorking(true);
    try {
      await onUnlock(passphrase);
    } catch (e) {
      setError((e as Error).message);
      setPassphrase("");
      setWorking(false);
    } finally {
      unlocking.current = false;
    }
  }

  async function unlockWithFace() {
    if (unlocking.current) return;
    unlocking.current = true;
    setError("");
    setWorking(true);
    promptOpen.current = true;
    try {
      await onBiometricUnlock();
    } catch (e) {
      // Cancelling the system prompt is normal; stay on this screen quietly.
      const message = (e as Error).message || "Biometric unlock failed";
      setError(isBiometricCancellation(message) ? "" : message);
    } finally {
      promptOpen.current = false;
      unlocking.current = false;
      // A prompt that never reports back must not leave the passphrase button
      // disabled — the user has to keep a way into their own wallet.
      setWorking(false);
    }
  }

  // Offer the prompt automatically — but only while the app is really on screen.
  //
  // Backgrounding the app auto-locks the wallet, so this screen mounts while the
  // app is paused or already hidden. Prompting then presented nothing (a system prompt needs
  // a resumed activity) and nothing retried it on return, which left the button
  // stuck on "Waiting for biometric…" until the passphrase was used instead.
  // So: attempt now if visible and not paused (the page still reports visible for
  // about a second after the pause), otherwise wait for the app to come back; look
  // again just before the prompt goes up, in case the app was left since; and drop
  // a prompt that is still open when the app goes away again, so returning can
  // raise a fresh one.
  useEffect(() => {
    if (!biometricReady) return;
    let unmounted = false;

    const attempt = () => {
      if (document.visibilityState !== "visible") {
        if (promptOpen.current) {
          void cancelBiometricPrompt();
          autoPrompted.current = false;
        }
        return;
      }
      // An open prompt stays: it can pause the app itself.
      if (isAppPaused()) return;
      const go = shouldAutoPromptBiometric({
        ready: biometricReady,
        alreadyPrompted: autoPrompted.current,
        promptOpen: promptOpen.current,
        visibility: document.visibilityState,
      });
      if (!go) return;
      autoPrompted.current = true;
      // Let the activity finish resuming before attaching a system prompt to it.
      window.setTimeout(() => {
        if (unmounted) return;
        if (isAppPaused() || document.visibilityState !== "visible") autoPrompted.current = false;
        else void unlockWithFace();
      }, 300);
    };

    attempt();
    document.addEventListener("visibilitychange", attempt);
    window.addEventListener("pageshow", attempt);
    window.addEventListener("focus", attempt);
    const stopResume = onAppResume(attempt);
    return () => {
      unmounted = true;
      stopResume();
      document.removeEventListener("visibilitychange", attempt);
      window.removeEventListener("pageshow", attempt);
      window.removeEventListener("focus", attempt);
    };
  }, [biometricReady]);

  // Drop a prompt that is still open if this screen goes away mid-prompt.
  useEffect(() => {
    return () => {
      void cancelBiometricPrompt();
    };
  }, []);

  return (
    <div className="app">
      <div
        className="splash"
        style={{ justifyContent: "flex-start", paddingTop: 48 }}
      >
        <BrandMark />
        <div>
          <div style={{ fontWeight: 700, fontSize: "var(--text-xl)" }}>Welcome back</div>
          <div style={{ color: "var(--text-faint)", fontSize: "var(--text-sm)" }}>
            {biometricReady
              ? "Unlock with your biometric, or your passphrase"
              : bio?.available === true && bio.reason
                ? bio.reason
                : "Enter your passphrase to unlock"}
          </div>
        </div>
      </div>

      <div className="content" style={{ justifyContent: "flex-end", gap: 14 }}>
        {notice && <div className="notice">{notice}</div>}
        {biometricReady && (
          <>
            <button
              className="btn primary"
              disabled={working}
              onClick={unlockWithFace}
            >
              {working ? "Waiting for biometric…" : "Unlock with biometrics"}
            </button>
            <div className="hint center">or use your passphrase</div>
          </>
        )}

        <div className="field">
          <label>Passphrase</label>
          <input
            type="password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="Your wallet passphrase"
            autoCapitalize="none"
            autoCorrect="off"
            onKeyDown={(e) => {
              if (e.key === "Enter" && passphrase.length > 0) void submit();
            }}
          />
        </div>
        {error && <div className="error">{error}</div>}
        <button
          className={biometricReady ? "btn" : "btn primary"}
          disabled={working || passphrase.length === 0}
          onClick={submit}
        >
          {working ? "Unlocking…" : "Unlock"}
        </button>

        <hr className="hr" />

        {confirmWipe ? (
          <div className="danger-zone stack">
            <div style={{ fontSize: "var(--text-sm)" }}>
              This permanently deletes the wallet from this device. You can only
              get your funds back with your written recovery phrase.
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
                onClick={() => void onDelete()}
              >
                Delete wallet
              </button>
            </div>
          </div>
        ) : (
          <button
            className="btn ghost small"
            onClick={() => setConfirmWipe(true)}
          >
            Forgot passphrase?
          </button>
        )}
      </div>
    </div>
  );
}
