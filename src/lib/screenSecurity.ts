/**
 * Reference-counted screen-recording protection.
 *
 * The native `ScreenSecurity` plugin toggles WindowManager FLAG_SECURE, which
 * blocks screenshots, keeps the window out of screen recordings / casting, and
 * blanks the app in the Recents thumbnail.
 *
 * FLAG_SECURE is global to the window, so a naive "turn it on, turn it off" from
 * two components at once would let the second caller clear the flag while the
 * first still shows a seed. Hence a holder count: the flag is only cleared when
 * the LAST holder releases it.
 *
 * Fail-safe direction: if a release is ever missed the app stays
 * screenshot-blocked, which is harmless. The dangerous direction — dropping the
 * flag while a phrase is visible — is what the counter prevents, along with:
 *   • calls to the window run one at a time, each for the count as it is when
 *     it runs, so a quick release-then-acquire cannot end with the flag off;
 *   • a release drops the flag only after a frame without the content painted,
 *     so callers hide the phrase first and release after;
 *   • an acquire that could not set the flag throws, so nothing is shown.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";

interface ScreenSecurityApi {
  setSecure(options: { enabled: boolean }): Promise<{ secure: boolean }>;
  setTouchFilter(options: { enabled: boolean }): Promise<{ filtering: boolean }>;
}

const ScreenSecurity = registerPlugin<ScreenSecurityApi>("ScreenSecurity");

let holders = 0;
/** Last state we successfully pushed to the window, to avoid bridge churn. */
let applied: boolean | null = null;
/** The calls to the window, one at a time. */
let queue: Promise<void> = Promise.resolve();

/** True only where the plugin exists (the Android app). */
export function screenSecurityAvailable(): boolean {
  return Capacitor.isNativePlatform();
}

/** Bring the window in line with the holder count as it is when this runs. */
function sync(): Promise<void> {
  const step = queue.then(async () => {
    const wanted = holders > 0;
    if (applied === wanted) return;
    try {
      await ScreenSecurity.setSecure({ enabled: wanted });
      applied = wanted;
    } catch (e) {
      // Unknown now: the next call tries again rather than trusting a cache.
      applied = null;
      throw e;
    }
  });
  queue = step.catch(() => undefined);
  return step;
}

/** Two frames: the one painted after the caller hid its content, and the next. */
function afterPaint(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

/**
 * Mark that a sensitive surface is visible. Pair every call, including one that
 * throws, with exactly one {@link releaseSecureScreen}. Throws when the window
 * could not be protected: show nothing sensitive then.
 */
export async function acquireSecureScreen(): Promise<void> {
  holders++;
  if (!screenSecurityAvailable()) return;
  try {
    await sync();
  } catch {
    throw new Error("Could not block screenshots on this device");
  }
}

/**
 * Release one hold; the window is only unprotected once none remain, and only
 * after the content is off screen. Hide it before calling this.
 */
export async function releaseSecureScreen(): Promise<void> {
  holders = Math.max(0, holders - 1);
  if (!screenSecurityAvailable()) return;
  if (holders === 0) await afterPaint();
  // A failure leaves the window protected, which is the safe way to fail.
  await sync().catch(() => undefined);
}

/**
 * Drop touches that reach the app through another app's window on top of it
 * (tapjacking). Android 12 and later block those touches themselves; this is for
 * 9 to 11. Only while a payment or a recovery phrase is on screen: app-wide, a
 * screen-dimmer overlay would swallow every tap. Best effort.
 */
export async function filterTouches(enabled: boolean): Promise<void> {
  if (!screenSecurityAvailable()) return;
  try {
    await ScreenSecurity.setTouchFilter({ enabled });
  } catch {
    /* the window still works, only without the filter */
  }
}

/** Diagnostic helper: how many surfaces currently hold the protection. */
export function secureScreenHolders(): number {
  return holders;
}
