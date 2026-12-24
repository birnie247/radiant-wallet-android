import { useEffect, useRef } from "react";
import { App as AndroidApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { isBiometricPromptOpen, lastBiometricApproval } from "./biometric";
import {
  SYSTEM_PROMPT_MAX_MS,
  isSystemPromptOpen,
  lastSystemPromptEnd,
  systemPromptRemainingMs,
} from "./systemPrompt";

/**
 * Lock the wallet when the app leaves the foreground.
 *
 * Android pauses the activity as soon as the user leaves, and the App plugin
 * passes that on: a pause that lasts PAUSE_SETTLE_MS counts as leaving, unless a
 * prompt we opened is what paused it. The WebView's own signal, a
 * `visibilitychange` to "hidden", comes only when the activity is stopped, about
 * a second later. It stays, and so do two more sources, because a lock that
 * silently fails is a security failure, not a cosmetic one:
 *
 *   • `pagehide` / `pageshow` cover the paths that skip `visibilitychange`
 *     (bfcache restores, navigations).
 *   • a heartbeat: a WebView that is not being rendered stops running timers, so
 *     a large gap between ticks means we were not on screen even if no event
 *     arrived. The floor keeps a slow key derivation from looking like a trip
 *     to the background.
 *
 * The Unlock screen needs the pause too: the page still reports visible then, but
 * a biometric prompt must not go up (isAppPaused, onAppResume). So does Send: a
 * notice shown during a pause may not have been seen.
 *
 * `onLock` must be idempotent — it can be reached from several of these paths.
 */
export interface AutoLockOptions {
  /** Locking only means something with a wallet open. */
  enabled: boolean;
  /** Background time allowed before locking. 0 = lock as soon as the app hides. */
  thresholdMs: number;
  /** Called when the wallet has to lock. */
  onLock: () => void;
}

const HEARTBEAT_MS = 1_000;
const HEARTBEAT_FLOOR_MS = 10_000;

/**
 * How long a pause lasts before it counts as leaving. Not 0: Android pauses and
 * resumes the activity within a few milliseconds when an intent is delivered to
 * it while it is in front (a tap on one of the app's own notifications, say),
 * and that is not leaving.
 */
const PAUSE_SETTLE_MS = 300;

/**
 * A system prompt can momentarily toggle window visibility. Being "away" for
 * less than this is not a background trip, and must never cancel the payment
 * the user just authenticated.
 */
const PROMPT_GRACE_MS = 2_000;

let paused = false;
const resumeListeners = new Set<() => void>();

/** True from Android's pause until its resume. Always false on the web. */
export function isAppPaused(): boolean {
  return paused;
}

/** Call `listener` at each resume, once isAppPaused() is false. Returns the remover. */
export function onAppResume(listener: () => void): () => void {
  resumeListeners.add(listener);
  return () => void resumeListeners.delete(listener);
}

export function useAutoLock({
  enabled,
  thresholdMs,
  onLock,
}: AutoLockOptions): void {
  // Latest props via refs, so the listeners are installed exactly once and can
  // never run against a stale threshold or a stale `lock` closure.
  const onLockRef = useRef(onLock);
  onLockRef.current = onLock;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const thresholdRef = useRef(thresholdMs);
  thresholdRef.current = thresholdMs;

  useEffect(() => {
    /** When the app went to the background; 0 when it did not. */
    let hiddenAt = 0;
    /** A lock fell due while a prompt we opened (biometric or camera permission) owned the screen. */
    let deferred = false;
    /** Runs the lock-or-defer decision again when the system prompt's hold runs out. */
    let promptTimer = 0;
    /** Counts a pause as leaving once it has lasted PAUSE_SETTLE_MS. */
    let pauseTimer = 0;

    const lockNow = () => {
      hiddenAt = 0;
      deferred = false;
      window.clearTimeout(promptTimer);
      promptTimer = 0;
      if (!enabledRef.current) return;
      onLockRef.current();
    };

    /**
     * Lock, unless a prompt we opened is on screen. Wiping the session with a
     * biometric prompt open would discard the CryptoObject the user is approving
     * and drop the action they authenticated on the floor; the camera permission
     * prompt would lock the wallet the first time the user scans. A system prompt
     * holds the lock off until it is SYSTEM_PROMPT_MAX_MS old at most: if the app
     * is still hidden then, it locks. One timer, re-armed for the prompt's time
     * left whenever this defers for it.
     */
    const lockOrDefer = () => {
      if (!enabledRef.current) return;
      const systemPrompt = isSystemPromptOpen();
      if (isBiometricPromptOpen() || systemPrompt) {
        deferred = true;
        if (systemPrompt) {
          window.clearTimeout(promptTimer);
          promptTimer = window.setTimeout(() => {
            promptTimer = 0;
            if (deferred && hiddenAt) lockOrDefer();
          }, systemPromptRemainingMs());
        }
        return;
      }
      lockNow();
    };

    const goHidden = () => {
      hiddenAt = Date.now();
      // threshold 0: lock on the way out, so the wallet is never sitting
      // unlocked behind the app switcher or in the Recents snapshot.
      if (thresholdRef.current <= 0) lockOrDefer();
    };

    const comeBack = () => {
      const leftAt = hiddenAt;
      const away = leftAt ? Date.now() - leftAt : 0;
      hiddenAt = 0;
      if (deferred) {
        // Still mid-prompt, or too brief to count as leaving: keep the lock
        // pending and decide on the next real trip.
        if (isBiometricPromptOpen() || isSystemPromptOpen() || away < PROMPT_GRACE_MS) return;
        // Passed the prompt while hidden: the prompt hid the app, and locking
        // now would drop the payment the user just approved. A camera answer
        // after its limit does not count (see systemPrompt.ts), nor does one
        // the clock now puts in the future, nor a return over the limit after leaving.
        const promptEnd = lastSystemPromptEnd();
        const promptPassed = promptEnd >= leftAt && Date.now() >= promptEnd && away < SYSTEM_PROMPT_MAX_MS;
        if (leftAt && (lastBiometricApproval() >= leftAt || promptPassed)) {
          deferred = false;
          window.clearTimeout(promptTimer);
          promptTimer = 0;
          return;
        }
        lockNow();
        return;
      }
      if (away > 0 && away >= thresholdRef.current) lockOrDefer();
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") goHidden();
      else comeBack();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", goHidden);
    window.addEventListener("pageshow", comeBack);

    const onPause = () => {
      paused = true;
      const pausedAt = Date.now();
      window.clearTimeout(pauseTimer);
      pauseTimer = window.setTimeout(() => {
        // Already hidden: a late timer must not make the time away look shorter.
        if (hiddenAt) return;
        // A prompt we opened pauses the app without hiding it. Reading it is not
        // time away; a real trip from behind it still arrives as "hidden".
        if (thresholdRef.current > 0 && (isBiometricPromptOpen() || isSystemPromptOpen())) return;
        // Passed the biometric prompt since the pause: the pause was the prompt, and
        // locking now would drop the payment the user just approved. Leaving after
        // that is a new pause, or arrives as "hidden".
        if (lastBiometricApproval() >= pausedAt) return;
        goHidden();
      }, PAUSE_SETTLE_MS);
    };
    const onResume = () => {
      paused = false;
      window.clearTimeout(pauseTimer);
      comeBack();
      for (const listener of resumeListeners) listener();
    };
    const appListeners = Capacitor.isNativePlatform()
      ? [AndroidApp.addListener("pause", onPause), AndroidApp.addListener("resume", onResume)]
      : [];
    // A failure leaves the lock to the other signals; it must not look like a failed start.
    for (const listener of appListeners) listener.catch(() => undefined);

    let last = Date.now();
    const ticker = window.setInterval(() => {
      const now = Date.now();
      const gap = now - last;
      last = now;
      if (gap < Math.max(HEARTBEAT_FLOOR_MS, thresholdRef.current)) return;
      lockOrDefer();
    }, HEARTBEAT_MS);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", goHidden);
      window.removeEventListener("pageshow", comeBack);
      window.clearInterval(ticker);
      window.clearTimeout(promptTimer);
      window.clearTimeout(pauseTimer);
      paused = false;
      for (const listener of appListeners) void listener.then((l) => l.remove()).catch(() => undefined);
    };
  }, []);
}
