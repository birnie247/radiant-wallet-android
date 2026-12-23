/**
 * The phone's side of payment notifications: Android's permission, the channel
 * and the push address, through `@capacitor/push-notifications`.
 *
 * `getPushAddress` and `giveUpPushAddress` both reach Google, and nothing else
 * here does: never give an address up for a wallet whose switch was never on.
 * `getPushAddress` also switches on Firebase's automatic start, which is saved on
 * the phone and wins over the manifest: from then on Firebase can fetch a push
 * address by itself, at a later start too, until `giveUpPushAddress` switches it off.
 *
 * The plugin's register and unregister crash the app in a build without
 * Firebase's settings, so both functions ask for those settings first.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { beginSystemPrompt } from "./systemPrompt";

interface PushSupportApi {
  isConfigured(): Promise<{ configured: boolean }>;
  notificationsEnabled(): Promise<{ enabled: boolean }>;
}

const PushSupport = registerPlugin<PushSupportApi>("PushSupport");

const ADDRESS_TIMEOUT_MS = 15_000;

/** Whether this build has Firebase's settings. False in a browser and on any error. */
export async function pushConfigured(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    return (await PushSupport.isConfigured()).configured;
  } catch {
    return false;
  }
}

/**
 * Whether Android shows the app's notifications, on every Android version: false
 * when the app or its "Payments" channel is blocked, and in a browser. Rejects
 * when Android could not be asked: the caller must catch that and not take it for
 * "blocked", which would unregister the phone.
 */
export async function notificationsAllowed(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  return (await PushSupport.notificationsEnabled()).enabled;
}

/**
 * Ask for the permission; answers as `notificationsAllowed` does, and rejects as
 * it does. Android's prompt can hide the page for a moment: the auto-lock is told
 * it is up.
 */
export async function askForNotifications(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  const end = beginSystemPrompt();
  try {
    await PushNotifications.requestPermissions();
  } finally {
    end();
  }
  return notificationsAllowed();
}

/**
 * This phone's push address from Google, or null on any error or after 15 seconds.
 *
 * A null may leave Firebase's automatic start on. While the switch is being turned
 * on, follow it with `giveUpPushAddress`, or Firebase can still fetch an address
 * with the switch off. After a null for a switch that is already on, do not: that
 * would delete a working address.
 */
export async function getPushAddress(): Promise<string | null> {
  if (!(await pushConfigured())) return null;
  let answer: (address: string | null) => void = () => undefined;
  const answered = new Promise<string | null>((resolve) => (answer = resolve));
  const timer = setTimeout(() => answer(null), ADDRESS_TIMEOUT_MS);
  let asked = false;
  let done = false;
  const listeners = [
    PushNotifications.addListener("registration", ({ value }) => {
      if (asked) answer(value || null);
    }),
    PushNotifications.addListener("registrationError", () => {
      if (asked) answer(null);
    }),
  ];
  void (async () => {
    await Promise.all(listeners);
    // The plugin keeps events nobody listened for and hands them to the next
    // listener: perhaps an address given up since. They arrive before the answer
    // to this call, which does nothing else here, and are ignored.
    await PushNotifications.checkPermissions();
    // Too late: the caller may have given the address up since.
    if (done) return;
    asked = true;
    await PushNotifications.register();
  })().catch(() => answer(null));
  try {
    return await answered;
  } finally {
    done = true;
    clearTimeout(timer);
    for (const listener of listeners) void listener.then((l) => l.remove()).catch(() => undefined);
  }
}

/**
 * Ask Google to drop this phone's push address, and switch Firebase's automatic
 * start off. Never rejects. True when that was asked, or in a build without
 * Firebase's settings, which has nothing to give up; false when the phone could
 * not be asked: try again later.
 */
export async function giveUpPushAddress(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    // Not `pushConfigured`, which takes a failure for "no settings".
    if ((await PushSupport.isConfigured()).configured) await PushNotifications.unregister();
    return true;
  } catch {
    return false;
  }
}

/** The "Payments" channel, which the user can silence in Android's settings. Best effort. */
export async function ensureChannel(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await PushNotifications.createChannel({ id: "payments", name: "Payments", importance: 3 });
  } catch {
    /* Firebase falls back to a channel of its own */
  }
}
